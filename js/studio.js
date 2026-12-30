// The invoice form with live preview.
(function () {
  "use strict";
  const { $, $$, esc, inr, icon } = SE;
  const store = SE.store;
  const form = $("#invForm");
  const f = form.elements;

  // Text boxes live in the form itself; everything else about the open bill lives here.
  let d; // { id, studentId, rows, payMode, noTouched, dueTouched, payments, dirty }
  let picker = null; // { row, year }

  const type = () => f.type.value;
  const token = () => (d.id ? store.invoice(d.id).tokenPercent : SE.db.settings.tokenPercent);
  // In an admission the fee box holds the token money, and r.full remembers the full monthly fee behind it.
  function setFee(r, full) {
    if (type() !== "admission") { r.fee = full; delete r.full; return r; }
    r.full = full;
    r.fee = full === "" ? "" : store.tokenOf({ tokenPercent: token() }, { fee: full });
    return r;
  }
  const typedFee = r => Math.max(0, Math.round(SE.num(r.fee)) || 0);
  const fullFee = r => r.full ? r.full : type() === "admission" ? Math.round(typedFee(r) * 100 / token()) : typedFee(r);
  const row = (o) => Object.assign({ subject: "", fee: SE.db.settings.defaultFee || "", months: [SE.thisMonth()] }, o);
  const newRow = o => { const r = row(o); return setFee(r, r.fee); };
  const options = (list, first, keep) => {
    const all = keep && !list.includes(keep) ? list.concat(keep) : list;
    return `<option value="">${first}</option>` + all.map(x => `<option>${esc(x)}</option>`).join("");
  };

  function fillSelects(keep) {
    keep = keep || {};
    const put = (el, html, val) => { el.innerHTML = html; el.value = val || ""; };
    put(f.class, options(SE.CLASSES, "Select class", keep.class), keep.class);
    put(f.board, options(SE.BOARDS, "No specific board", keep.board), keep.board);
    put(f.branch, options(SE.db.settings.branches, "Select branch", keep.branch), keep.branch);
  }

  // ---- The bill as currently typed ----
  function build() {
    const discount = SE.num(f.discount.value), paid = SE.num(f.paid.value);
    return {
      id: d.id, no: f.no.value.trim(), type: type(), studentId: d.studentId,
      student: { name: f.name.value.trim(), class: f.class.value, board: f.board.value, guardian: f.guardian.value.trim(), phone: f.phone.value.trim(), email: f.email.value.trim() },
      branch: f.branch.value, date: f.date.value, due: f.due.value,
      items: d.rows.map(r => ({ subject: r.subject, fee: fullFee(r), months: r.months.slice().sort() })),
      discount: discount >= 0 && discount <= 100 ? discount : 0,
      tokenPercent: token(),
      payments: paid > 0 ? [{ date: f.date.value, amount: Math.round(paid) }] : []
    };
  }

  // ---- Live refresh: amounts, summary box, preview ----
  function refresh() {
    let inv = build();
    if (d.payMode !== "manual" && d.payMode !== "part") {
      const t = store.totals(inv);
      const v = d.payMode === "full" ? t.net : d.payMode === "token" ? t.token : 0;
      f.paid.value = v || "";
      inv = build();
    }
    const t = store.totals(inv), st = store.status(inv);

    $$(".row", form).forEach((el, i) => { $(".amount", el).textContent = (typedFee(d.rows[i]) * d.rows[i].months.length).toLocaleString("en-IN"); });
    $$("[data-pay]", form).forEach(b => {
      const k = b.dataset.pay, part = d.payMode === "part" || (t.paid > 0 && t.paid < t.net);
      b.setAttribute("aria-pressed", String(t.net > 0 && (k === "part" ? part : k === "none" ? !t.paid && !part : t.paid === (k === "full" ? t.net : t.token))));
    });
    $("#chipPart").hidden = inv.type === "admission";
    $("#chipToken").hidden = inv.type !== "admission";
    $("#chipToken").textContent = `Token paid${t.net ? " (" + inr(t.token) + ")" : ""}`;
    $('[data-pay="full"]').textContent = inv.type === "admission" && t.net ? `Full fee (${inr(t.net)})` : "Full amount";
    $("#feeHead").textContent = feeLabel() + " (₹)";

    unpaidBox();
    const split = inv.type === "monthly" && t.net && t.paid <= t.net ? store.byMonth(inv) : [];
    $("#splitBox").hidden = !split.length || (split.length < 2 && !(t.paid && t.balance));
    $("#splitBox").innerHTML = $("#splitBox").hidden ? "" : SE.monthSplit(split);

    let why;
    if (!t.net) why = "Add a subject and fee to see the total.";
    else if (inv.type === "admission") {
      why = t.seat ? `The bill will say <b>Paid</b> and <b>“Your seat has been confirmed”</b>.${t.balance ? ` The remaining ${inr(t.balance)} of the full ${inr(t.net)} fee is not printed on the bill. It is kept on your Dashboard.` : ""}`
        : `${inr(t.token - t.paid)} more token money is needed to confirm the seat. Full fee: ${inr(t.net)}.`;
    } else if (!t.balance) why = `The full ${inr(t.net)} has been paid, so this will be a <b>${st.title}</b>.`;
    else if (st.key === "overdue") why = `${inr(t.balance)} is unpaid and the due date has passed, so this will be a <b>${st.title}</b>.`;
    else if (t.paid) why = `${inr(t.paid)} of ${inr(t.net)} is paid. ${inr(t.balance)} is still due.`;
    else why = `Nothing is paid yet, so this will be a <b>${st.title}</b> for ${inr(t.net)}.`;
    $("#docbox").innerHTML = `<div class="docbox-top"><span>This will be ${/^[AEIOU]/.test(st.title) ? "an" : "a"}</span><b>${st.title}</b><span class="tag ${st.tone}">${st.badge}</span></div><p>${why}</p><small>Chosen automatically from the amount paid and the due date.</small>`;

    const kind = /Receipt/.test(st.title) ? "Receipt" : /Reminder/.test(st.title) ? "Reminder" : "Invoice";
    $("#btnGenText").textContent = (d.id ? "Update " : "Generate ") + kind;
    const part = inv.type === "monthly" && t.paid && t.balance;
    $("#sumAmt").textContent = inr(inv.type === "admission" ? t.token : part ? t.balance : t.net);
    $("#sumText").textContent = part ? `due of ${inr(t.net)}` : st.badge;
    if (document.body.dataset.view === "studio") $("#crumb").textContent = d.id ? inv.no : "New Invoice";
    $("#btnAddRow").disabled = d.rows.length >= SE.MAX_ROWS;
    studentHint();
    $("#receipt").innerHTML = SE.renderReceipt(inv);
    fit();
  }

  let zoomed = false; // phones: actual size with sideways scrolling, instead of fitting the screen
  function fit() {
    const sheet = $("#sheet"), rc = $("#receipt"), w = sheet.clientWidth;
    if (!w) return;
    const k = zoomed ? 1 : w / 794;
    rc.style.transform = `scale(${k})`;
    sheet.style.height = rc.offsetHeight * k + "px";
  }
  function zoom(on) {
    zoomed = on;
    $("#sheet").classList.toggle("zoomed", on);
    $("#sheet").scrollLeft = 0;
    $("#btnZoom").setAttribute("aria-pressed", String(on));
    $("#btnZoom").textContent = on ? "Fit to screen" : "Zoom in";
    fit();
  }
  $("#btnZoom").onclick = () => zoom(!zoomed);

  function studentHint() {
    const el = $("#studentHint"), s = d.studentId && store.student(d.studentId);
    el.hidden = !s;
    if (!s) return;
    const due = store.duesOf(s);
    const parts = [];
    if (due.balance) parts.push(`${inr(due.balance)} balance on earlier bills`);
    if (due.months.length) parts.push(`not billed for ${SE.fmtMonths(due.months)}`);
    const open = type() === "monthly" && !d.id && due.months.length && due.months.some(m => !d.rows.some(r => r.months.includes(m)));
    el.innerHTML = `<b>Existing student.</b> ${parts.length ? "Pending: " + parts.join(", ") + "." : "No pending dues."}${open ? ` <button type="button" class="link-btn" data-pending>Select all pending months</button>` : ""}`;
  }

  // ---- Fee rows and month picker ----
  function covered(subject) {
    const id = d.studentId;
    if (!id) return new Map();
    const out = new Map();
    for (const c of store.coverage(id, d.id).values()) if (c.subject === subject) out.set(c.month, c);
    return out;
  }

  // ---- "How many months not paid?" sets the months of every subject at once ----
  const MOST = 24;
  const count = () => Math.max(...d.rows.map(r => r.months.length));
  // Months up to today that this student has not been billed for, or null for a subject new to them.
  function pendingOf(subject) {
    const cov = covered(subject), first = [...cov.keys()].sort()[0];
    if (!first) return null;
    const now = SE.thisMonth(), until = store.student(d.studentId).stopped[subject], end = until && until < now ? until : now, out = [];
    for (let m = first; m <= end; m = SE.addMonths(m, 1)) if (!cov.has(m)) out.push(m);
    return out;
  }
  // One more month: the month before the earliest one chosen, or a pending month of an existing student.
  function addOne(r, ahead) {
    const has = r.months, known = pendingOf(r.subject), cov = covered(r.subject);
    let m;
    if (ahead) { m = has.length ? SE.addMonths(has[has.length - 1], 1) : SE.thisMonth(); while (cov.has(m)) m = SE.addMonths(m, 1); }
    else if (!known) m = has.length ? SE.addMonths(has[0], -1) : SE.thisMonth();
    else {
      const free = known.filter(x => !has.includes(x));
      m = free.filter(x => x < has[0]).pop() || free[0];
    }
    if (m) r.months = has.concat(m).sort();
    return !!m;
  }
  function setCount(n) {
    n = Math.min(MOST, Math.max(1, n));
    // Fewer months: coming months go first, from every subject together, then the oldest ones.
    while (count() > n) {
      const last = d.rows.map(r => r.months[r.months.length - 1] || "").sort().pop();
      if (last > SE.thisMonth()) d.rows.forEach(r => { r.months = r.months.filter(m => m !== last); });
      else d.rows.forEach(r => { r.months = r.months.slice(-n); });
    }
    while (count() < n) {
      const moved = d.rows.filter(r => addOne(r)).length;
      if (!moved) d.rows.forEach(r => addOne(r, true)); // nothing older is pending, so take the coming months
    }
    touched(); picker = null; drawRows(); refresh();
  }
  function unpaidBox() {
    const box = $("#unpaidBox"), n = count(), sel = $("#unpaidNo");
    box.hidden = type() === "admission";
    sel.innerHTML = Array.from({ length: Math.max(MOST, n) }, (_, i) => `<option value="${i + 1}">${i + 1} month${i ? "s" : ""}</option>`).join("");
    sel.value = n || "";
    $("#unpaidLess").disabled = n < 2;
    $("#unpaidMore").disabled = n >= MOST;
    const all = d.rows.map(r => SE.fmtMonths(r.months) || "no month"), same = all.every(x => x === all[0]);
    $("#unpaidText").textContent = same ? (n ? all[0] : "Choose the months") : d.rows.map((r, i) => `${r.subject || "Subject " + (i + 1)}: ${all[i]}`).join(" • ");
  }
  // Handled before the form's own input listener, which would redraw this list first.
  $("#unpaidNo").addEventListener("input", e => { e.stopPropagation(); setCount(+e.target.value); });
  $("#unpaidLess").onclick = () => setCount(count() - 1);
  $("#unpaidMore").onclick = () => setCount(count() + 1);
  $("#studentHint").addEventListener("click", e => {
    if (!e.target.closest("[data-pending]")) return;
    const add = store.subjectsOf(store.student(d.studentId)).map(x => row({ subject: x.subject, fee: x.fee, months: pendingOf(x.subject) || [] })).filter(r => r.months.length);
    d.rows = add.concat(d.rows.filter(r => r.subject && !add.some(a => a.subject === r.subject))).slice(0, SE.MAX_ROWS);
    touched(); picker = null; drawRows(); refresh();
  });

  function pickerHtml(i) {
    const r = d.rows[i], cov = covered(r.subject);
    const cells = Array.from({ length: 12 }, (_, m) => {
      const key = SE.month(picker.year, m), c = cov.get(key), on = r.months.includes(key);
      if (c && !on) {
        const paid = store.isPaid(c);
        return `<button type="button" disabled class="${paid ? "is-paid" : "is-billed"}" title="On ${esc(c.inv.no)}">${SE.monShort(m)}<small>${paid ? "Paid" : "Billed"}</small></button>`;
      }
      return `<button type="button" data-month="${key}" aria-pressed="${on}">${SE.monShort(m)}</button>`;
    }).join("");
    return `<div class="picker" role="group" aria-label="Choose months">
      <div class="picker-head"><button type="button" class="nav-btn" data-year="-1" aria-label="Previous year">${icon("left")}</button><span>${picker.year}</span><button type="button" class="nav-btn" data-year="1" aria-label="Next year">${icon("chev")}</button></div>
      <div class="picker-grid">${cells}</div>
      <div class="picker-foot">${d.rows.length > 1 ? `<button type="button" class="link-btn" data-all>Use for all subjects</button>` : "<span></span>"}<button type="button" class="link-btn" data-done>Done</button></div></div>`;
  }
  const monthLabel = ms => !ms.length ? "Select" : ms.length < 3 || SE.fmtMonths(ms).length < 16 ? SE.fmtMonths(ms) : ms.length + " months";

  const feeLabel = () => type() === "admission" ? "Token Money" : "Monthly Fee";

  function drawRows() {
    $("#rows").innerHTML = d.rows.map((r, i) => `<div class="row" data-i="${i}">
      <div><span class="row-label">Subject / Course</span><div class="control select"><select class="input" data-k="subject" aria-label="Subject, row ${i + 1}">${options(SE.SUBJECTS, "Select subject")}</select>${icon("down", "caret")}</div></div>
      <div><span class="row-label">${feeLabel()} (₹)</span><div class="control"><input class="input num" data-k="fee" inputmode="numeric" aria-label="${feeLabel()}, row ${i + 1}" value="${esc(r.fee)}"></div></div>
      <div><span class="row-label">Month</span><div class="control select"><button type="button" class="input month-btn" data-months aria-expanded="${!!picker && picker.row === i}" aria-label="Months, row ${i + 1}: ${esc(SE.fmtMonths(r.months)) || "none"}" title="${esc(SE.fmtMonths(r.months))}">${esc(monthLabel(r.months))}</button>${icon("down", "caret")}</div></div>
      <div class="amount-cell"><span class="row-label">Amount (₹)</span><output class="amount"></output></div>
      <button type="button" class="icon-btn" data-del aria-label="Remove row ${i + 1}" ${d.rows.length < 2 ? "disabled" : ""}>${icon("trash")}</button>
      ${picker && picker.row === i ? pickerHtml(i) : ""}</div>`).join("");
    $$(".row", form).forEach((el, i) => { $("select", el).value = d.rows[i].subject; });
  }
  function openPicker(i) {
    picker = i == null ? null : { row: i, year: +((d.rows[i].months[0] || SE.thisMonth()).slice(0, 4)) };
    drawRows(); refresh();
  }

  $("#rows").addEventListener("input", e => {
    const el = e.target.closest("[data-k]");
    if (!el) return;
    const r = d.rows[+el.closest(".row").dataset.i];
    r[el.dataset.k] = el.value;
    if (el.dataset.k === "fee") delete r.full;
    if (el.dataset.k === "subject") {
      // Reuse this student's usual fee, and swap months already billed for the next open one.
      const s = d.studentId && store.student(d.studentId);
      const known = s && store.subjectsOf(s).find(x => x.subject === el.value);
      if (known) setFee(r, known.fee);
      const cov = covered(el.value);
      r.months = r.months.filter(m => !cov.has(m));
      if (el.value && !r.months.length) {
        let next = SE.thisMonth();
        while (cov.has(next)) next = SE.addMonths(next, 1);
        r.months = [next];
      }
      const i = el.closest(".row").dataset.i;
      drawRows();
      $(`.row[data-i="${i}"] select`).focus();
    }
  });
  $("#rows").addEventListener("click", e => {
    const box = e.target.closest(".row"), b = e.target.closest("button");
    if (!box || !b) return;
    const i = +box.dataset.i, r = d.rows[i];
    const focus = sel => { const el = $(`.row[data-i="${i}"] ${sel}`); if (el) el.focus(); };
    if (b.hasAttribute("data-months")) {
      openPicker(picker && picker.row === i ? null : i);
      focus("[data-months]");
    } else if (b.hasAttribute("data-del")) {
      d.rows.splice(i, 1); picker = null; touched(); drawRows(); refresh();
      $("#btnAddRow").focus();
    } else if (b.dataset.year) {
      picker.year += +b.dataset.year; drawRows(); refresh(); focus(`[data-year="${b.dataset.year}"]`);
    } else if (b.dataset.month) {
      const m = b.dataset.month;
      r.months = r.months.includes(m) ? r.months.filter(x => x !== m) : r.months.concat(m).sort();
      touched(); drawRows(); refresh(); focus(`[data-month="${m}"]`);
    } else if (b.hasAttribute("data-all")) {
      for (const o of d.rows) { const cov = covered(o.subject); o.months = r.months.filter(m => !cov.has(m)); }
      touched(); openPicker(null); focus("[data-months]");
    } else if (b.hasAttribute("data-done")) {
      openPicker(null); focus("[data-months]");
    }
  });
  document.addEventListener("click", e => {
    if (picker && e.target.isConnected && !e.target.closest(".picker, [data-months]")) openPickerLater();
  });
  // Closing redraws the rows, so let the click that closed it finish first.
  const openPickerLater = () => setTimeout(() => {
    if (!picker) return;
    picker = null;
    $$(".picker", form).forEach(p => p.remove());
    $$("[data-months]", form).forEach(b => b.setAttribute("aria-expanded", "false"));
  });
  form.addEventListener("keydown", e => {
    if (e.key === "Escape" && picker) { const i = picker.row; openPicker(null); $(`.row[data-i="${i}"] [data-months]`).focus(); }
  });
  $("#btnAddRow").onclick = () => {
    const last = d.rows[d.rows.length - 1];
    d.rows.push(newRow({ months: last ? last.months.slice() : [SE.thisMonth()] }));
    touched(); picker = null; drawRows(); refresh();
    $(`.row[data-i="${d.rows.length - 1}"] select`).focus();
  };

  // ---- Student suggestions ----
  const list = $("#suggest");
  let active = -1;
  function suggest() {
    const q = f.name.value.trim().toLowerCase();
    const hits = q ? SE.db.students.filter(s => s.name.toLowerCase().includes(q)).slice(0, 6) : [];
    active = -1;
    list.innerHTML = hits.map((s, i) => `<li role="option" id="sg${i}" data-id="${esc(s.id)}" aria-selected="false">${esc(s.name)}<small>${esc([s.class, s.branch, s.phone].filter(Boolean).join(" • "))}</small></li>`).join("");
    showList(hits.length > 0);
  }
  function showList(on) {
    list.hidden = !on;
    f.name.setAttribute("aria-expanded", String(on));
    if (!on) f.name.removeAttribute("aria-activedescendant");
  }
  f.name.addEventListener("input", () => { if (!d.id) d.studentId = ""; suggest(); });
  f.name.addEventListener("keydown", e => {
    const items = $$("li", list);
    if (list.hidden || !items.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      items.forEach((li, i) => li.setAttribute("aria-selected", String(i === active)));
      f.name.setAttribute("aria-activedescendant", "sg" + active);
    } else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(items[active].dataset.id); }
    else if (e.key === "Escape") showList(false);
  });
  list.addEventListener("mousedown", e => {
    const li = e.target.closest("li");
    e.preventDefault();
    if (li) pick(li.dataset.id);
  });
  f.name.addEventListener("blur", () => { showList(false); linkTyped(); });
  f.phone.addEventListener("change", linkTyped);
  // A name typed in full counts as picking that student, without overwriting what was typed.
  function linkTyped() {
    if (d.id || !f.name.value.trim()) return;
    const s = store.findStudent(f.name.value, f.phone.value.trim());
    d.studentId = s ? s.id : "";
    if (picker) drawRows();
    refresh();
  }

  function pick(id, month) {
    const s = store.student(id);
    showList(false);
    f.name.value = s.name; f.guardian.value = s.guardian; f.phone.value = s.phone; f.email.value = s.email;
    fillSelects(s);
    touched();
    if (d.id) { refresh(); return; }
    d.studentId = id;
    if (type() === "monthly") {
      // Offer each current subject for its next month that has not been billed.
      const cov = store.coverage(id), rows = [];
      for (const sub of store.subjectsOf(s)) {
        let m = month || sub.since;
        if (!month) while (cov.has(sub.subject + "|" + m)) m = SE.addMonths(m, 1);
        if (m < sub.since || (sub.until && m > sub.until) || cov.has(sub.subject + "|" + m)) continue;
        rows.push(row({ subject: sub.subject, fee: sub.fee, months: [m] }));
      }
      d.rows = rows.length ? rows.slice(0, SE.MAX_ROWS) : [row({})];
    }
    picker = null; drawRows(); refresh();
  }

  // ---- Other fields ----
  const touched = () => { d.dirty = true; clearErrors(); };
  form.addEventListener("input", e => {
    d.dirty = true;
    const n = e.target.name;
    if (n === "no") d.noTouched = true;
    if (n === "due") d.dueTouched = true;
    if (n === "paid") d.payMode = "manual";
    if (n === "date" && SE.isDate(f.date.value)) {
      if (!d.dueTouched) f.due.value = SE.addDays(f.date.value, SE.db.settings.dueDays);
      if (!d.noTouched) f.no.value = store.nextNo(f.date.value.slice(0, 4));
    }
    if (n === "type") {
      // Switching type keeps the full fee and shows the matching figure.
      const adm = type() === "admission";
      d.rows.forEach(r => setFee(r, (adm ? typedFee(r) : r.full || Math.round(typedFee(r) * 100 / token())) || ""));
      picker = null; drawRows();
      if (adm) d.payMode = "token";
      else if (d.payMode === "token") { d.payMode = "manual"; f.paid.value = ""; }
    }
    const box = e.target.closest(".field, .row");
    if (box) unmark(box);
    $("#formError").textContent = "";
    refresh();
  });
  form.addEventListener("click", e => {
    const b = e.target.closest("[data-pay]");
    if (!b) return;
    d.payMode = b.dataset.pay;
    if (d.payMode === "part") {
      // Keep an amount that is already partial; otherwise ask for it.
      const t = store.totals(build());
      if (!t.paid || t.paid >= t.net) f.paid.value = "";
      f.paid.focus();
    }
    unmark($('[data-field="paid"]'));
    d.dirty = true;
    refresh();
  });

  // ---- Checks ----
  function unmark(box) {
    box.classList.remove("bad");
    $$(".error", box).forEach(x => x.remove());
    $$("[aria-invalid]", box).forEach(x => x.removeAttribute("aria-invalid"));
    $$(".input.bad", box).forEach(x => x.classList.remove("bad"));
  }
  function clearErrors() { $$(".field, .row", form).forEach(unmark); $("#formError").textContent = ""; }
  function mark(box, input, msg) {
    if ($(".error", box)) return;
    if (box.classList.contains("field")) box.classList.add("bad"); else input.classList.add("bad");
    input.setAttribute("aria-invalid", "true");
    box.insertAdjacentHTML("beforeend", `<p class="error">${esc(msg)}</p>`);
  }
  function validate() {
    clearErrors();
    linkTyped();
    const bad = (name, msg) => mark($(`[data-field="${name}"]`), f[name], msg);
    const inv = build(), t = store.totals(inv);
    if (!inv.student.name) bad("name", "Enter the student's name.");
    if (!inv.student.class) bad("class", "Select a class.");
    if (inv.student.phone && !/^(\+?91|0)?[6-9]\d{9}$/.test(inv.student.phone.replace(/[\s-]/g, ""))) bad("phone", "Enter a 10-digit mobile number.");
    if (inv.student.email && !/^\S+@\S+\.\S+$/.test(inv.student.email)) bad("email", "Check the email address.");
    if (!inv.no) bad("no", "Enter an invoice number.");
    else if (SE.db.invoices.some(v => v.id !== d.id && v.no.toLowerCase() === inv.no.toLowerCase())) bad("no", "This invoice number is already used.");
    if (!SE.isDate(inv.date)) bad("date", "Choose the invoice date.");
    if (!SE.isDate(inv.due)) bad("due", "Choose the due date.");
    else if (inv.due < inv.date) bad("due", "Due date is before the invoice date.");
    if (!inv.branch) bad("branch", "Select a branch.");

    const seen = new Set();
    $$(".row", form).forEach((el, i) => {
      const r = inv.items[i], fee = SE.num(d.rows[i].fee), months = $("[data-months]", el);
      if (!r.subject) return mark(el, $("select", el), "Select a subject.");
      if (!(fee >= 1)) return mark(el, $("[data-k=fee]", el), `Enter the ${feeLabel().toLowerCase()}.`);
      if (!r.months.length) return mark(el, months, "Select at least one month.");
      const cov = covered(r.subject);
      const billed = r.months.find(m => cov.has(m));
      if (billed) return mark(el, months, `${r.subject} for ${SE.fmtMonth(billed)} is already on ${cov.get(billed).inv.no}. Open or collect that bill from the Dashboard.`);
      const twice = r.months.find(m => seen.has(r.subject + m));
      if (twice) return mark(el, months, `${r.subject} for ${SE.fmtMonth(twice)} is listed twice.`);
      r.months.forEach(m => seen.add(r.subject + m));
    });

    const disc = f.discount.value.trim() ? SE.num(f.discount.value) : 0, paid = f.paid.value.trim() ? SE.num(f.paid.value) : 0;
    if (!(disc >= 0 && disc <= 100)) bad("discount", "Enter a discount from 0 to 100.");
    if (!(paid >= 0)) bad("paid", "Enter the amount in rupees.");
    else if (d.payMode === "part" && !paid) bad("paid", "Enter the amount received.");
    else if (t.gross && Math.round(paid) > t.net) bad("paid", `This is more than the total of ${inr(t.net)}.`);

    const first = $("[aria-invalid]", form);
    if (!first) return inv;
    $("#formError").textContent = "Please fix the marked boxes above.";
    first.focus();
    return null;
  }

  // Saves the bill (only if something changed) and returns the saved copy.
  function save() {
    const saved = d.id && store.invoice(d.id);
    if (saved && !d.dirty) return saved;
    const inv = validate();
    if (!inv) return null;
    inv.payments = store.mergePayments(d.payments, store.totals(inv).paid, inv.date);
    try {
      const rec = store.saveInvoice(inv);
      show(rec);
      return rec;
    } catch (e) {
      SE.toast(e.name === "QuotaExceededError" ? "This device's storage is full. Export to Excel from the Dashboard." : e.message, true);
      return null;
    }
  }

  form.addEventListener("submit", e => {
    e.preventDefault();
    const was = d.id, changed = d.dirty, rec = save();
    if (!rec) return;
    SE.toast(`${store.status(rec).title} ${rec.no} ${was ? "updated" : "saved"}`);
    if (SE.phone.matches) location.hash = "#/bill";
    // An unpaid monthly bill is meant for the parent, so offer the message straight away.
    if (changed && rec.type === "monthly" && store.totals(rec).balance) SE.share.bill(rec);
  });
  const acts = {
    wa: rec => SE.share.bill(rec),
    print: rec => SE.printReceipt(rec),
    async pdf(rec, b) {
      b.disabled = true; $("span", b).textContent = "Preparing…";
      try { await SE.downloadPdf(rec); SE.toast("PDF downloaded"); }
      catch (err) { console.error(err); SE.toast("The PDF could not be made. Use Print and choose Save as PDF.", true); }
      b.disabled = false; $("span", b).textContent = "PDF";
    }
  };
  $$("[data-do]").forEach(b => {
    b.onclick = () => {
      const rec = save();
      if (rec) return acts[b.dataset.do](rec, b);
      // The boxes to fix are on the form, which phones hide while the bill is shown.
      if (location.hash === "#/bill" && SE.phone.matches) { location.hash = "#/new"; SE.toast("Fill in the marked boxes first", true); }
    };
  });
  window.addEventListener("beforeprint", () => {
    if (document.body.dataset.view === "studio") SE.preparePrint(build());
  });
  window.addEventListener("beforeunload", e => { if (d.dirty && f.name.value.trim()) e.preventDefault(); });

  // ---- Opening bills ----
  function lastIssued() {
    const all = SE.db.invoices, last = all.reduce((a, b) => (!a || b.createdAt >= a.createdAt ? b : a), null);
    $("#lastIssued").textContent = last ? `Last issued: ${last.no} • ${all.length} invoice${all.length === 1 ? "" : "s"} generated on this device` : "No invoices generated on this device yet";
  }
  function fresh() {
    const s = SE.db.settings, today = SE.today();
    form.reset(); clearErrors(); showList(false); picker = null;
    d = { id: "", studentId: "", rows: [row({})], payMode: "manual", payments: [], dirty: false };
    fillSelects();
    f.no.value = store.nextNo(today.slice(0, 4));
    f.date.value = today;
    f.due.value = SE.addDays(today, s.dueDays);
    $("#tokenNote").textContent = `${s.tokenPercent}% token confirms the seat`;
    lastIssued(); drawRows(); refresh();
  }
  function show(inv) {
    zoom(false); clearErrors(); picker = null;
    d = { id: inv.id, studentId: inv.studentId, rows: inv.items.map(r => ({ subject: r.subject, fee: r.fee, months: r.months.slice() })), payMode: "manual", payments: inv.payments, noTouched: true, dueTouched: true, dirty: false };
    f.type.value = inv.type;
    d.rows.forEach(r => setFee(r, r.fee));
    f.name.value = inv.student.name; f.guardian.value = inv.student.guardian; f.phone.value = inv.student.phone; f.email.value = inv.student.email;
    fillSelects({ class: inv.student.class, board: inv.student.board, branch: inv.branch });
    f.no.value = inv.no; f.date.value = inv.date; f.due.value = inv.due;
    f.discount.value = inv.discount || ""; f.paid.value = store.totals(inv).paid || "";
    $("#tokenNote").textContent = `${inv.tokenPercent}% token confirms the seat`;
    lastIssued(); drawRows(); refresh();
  }

  new ResizeObserver(fit).observe($("#sheet"));
  document.fonts.ready.then(fit);

  SE.studio = {
    fresh, show, fit,
    // Data changed elsewhere (settings, payments, another tab): redraw without losing what is typed.
    sync() {
      if (d.id && !store.invoice(d.id)) return fresh();
      if (d.id && !d.dirty) return show(store.invoice(d.id));
      if (!d.id && !d.dirty) return fresh();
      if (d.studentId && !store.student(d.studentId)) d.studentId = "";
      if (!d.id && !d.noTouched && SE.isDate(f.date.value)) f.no.value = store.nextNo(f.date.value.slice(0, 4));
      fillSelects({ class: f.class.value, board: f.board.value, branch: f.branch.value });
      lastIssued(); refresh();
    },
    // Stays marked as changed, so that opening the page does not reset the filled-in form.
    forStudent(id, month) { fresh(); pick(id, month); }
  };
  fresh();
})();
