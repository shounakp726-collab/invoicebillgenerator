// Dashboard: month-wise fee register and the list of invoices.
(function () {
  "use strict";
  const { $, $$, esc, inr, icon } = SE;
  const store = SE.store;
  const root = $("#dashboard");
  const view = { tab: "register", year: +SE.thisMonth().slice(0, 4), month: SE.thisMonth(), q: "", branch: "", only: "" };

  const LABEL = { paid: "Paid", part: "Part", due: "Due", upcoming: "Pay", none: "–" };

  function stats() {
    const now = SE.thisMonth();
    const collected = SE.db.invoices.reduce((s, v) => s + v.payments.reduce((a, p) => a + (p.date.slice(0, 7) === now ? p.amount : 0), 0), 0);
    const dues = SE.db.students.reduce((s, x) => s + store.duesOf(x).total, 0);
    const seats = SE.db.invoices.filter(v => store.totals(v).seat).length;
    const box = (k, v) => `<div class="stat"><span>${k}</span><b>${v}</b></div>`;
    return `<section class="stats" aria-label="Summary">${box("Collected in " + SE.fmtMonth(now), inr(collected))}${box("Pending dues", inr(dues))}${box("Students", SE.db.students.length)}${box("Seats confirmed", seats)}</section>`;
  }

  const matches = (q, ...parts) => !q || parts.join(" ").toLowerCase().includes(q);

  function register() {
    const q = view.q.trim().toLowerCase(), now = SE.thisMonth();
    const months = Array.from({ length: 12 }, (_, i) => SE.month(view.year, i));
    const sums = months.map(() => 0);
    const rows = SE.db.students
      .filter(s => (!view.branch || s.branch === view.branch) && matches(q, s.name, s.phone, s.class))
      .map(s => ({ s, due: store.duesOf(s) }))
      .filter(x => view.only !== "dues" || x.due.total)
      .sort((a, b) => a.s.name.localeCompare(b.s.name))
      .map(({ s, due }) => {
        const subs = store.subjectsOf(s), cov = store.coverage(s.id);
        const phone = SE.phone.matches;
        const cells = months.map((m, i) => {
          const c = store.monthOf(s, m, subs, cov);
          sums[i] += c.paid;
          if (c.state === "none") return phone ? `<span class="cell none">${SE.monShort(i)}<small>–</small></span>` : `<td class="m">–</td>`;
          const info = [c.paid ? inr(c.paid) + " paid" : "", c.owed + c.unbilled ? inr(c.owed + c.unbilled) + " to pay" : ""].filter(Boolean).join(", ");
          const cell = `<button type="button" class="cell ${c.state}" data-cell="${esc(s.id)}|${m}" title="${info}" aria-label="${esc(s.name)}, ${SE.fmtMonth(m)}: ${LABEL[c.state]}, ${info}">${phone ? `${SE.monShort(i)}<small>${LABEL[c.state]}</small>` : LABEL[c.state]}</button>`;
          return phone ? cell : `<td class="m">${cell}</td>`;
        }).join("");
        const remind = due.total ? `<button type="button" class="link-btn wa" data-remind="${esc(s.id)}" aria-label="Remind ${esc(s.name)} on WhatsApp">${icon("wa", "sm")}Remind</button>` : "";
        if (phone) return `<article class="pcard"><div class="pcard-top"><div><button type="button" class="name-btn" data-student="${esc(s.id)}">${esc(s.name)}</button><small>${esc([s.class, s.branch].filter(Boolean).join(" • "))}</small></div><div class="pcard-amt">${due.total ? `<b>${inr(due.total)}</b><small>pending</small>` : `<span class="tag good">No dues</span>`}</div></div><div class="pgrid">${cells}</div>${remind}</article>`;
        return `<tr><td><button type="button" class="name-btn" data-student="${esc(s.id)}">${esc(s.name)}</button><small>${esc([s.class, s.branch].filter(Boolean).join(" • "))}</small></td>${cells}<td class="num">${due.total ? `<b>${inr(due.total)}</b>${remind}` : "–"}</td></tr>`;
      });
    if (!rows.length) return none("No students match", "Try another name, or clear the filters.");
    const tip = `<p class="hint" style="margin-top:14px">${SE.phone.matches ? "Tap" : "Click"} a month to collect its fee or open its bill. “Pay” means the month can be paid in advance.</p>`;
    if (SE.phone.matches) return `<div class="pcards">${rows.join("")}</div>${tip}`;
    return `<div class="scroll"><table class="table register"><thead><tr><th>Student</th>${months.map((m, i) => `<th class="m ${m === now ? "now" : ""}">${SE.monShort(i)}</th>`).join("")}<th class="num">Pending</th></tr></thead><tbody>${rows.join("")}</tbody><tfoot><tr><td>Fees received</td>${sums.map(n => `<td class="m">${n ? inr(n) : ""}</td>`).join("")}<td></td></tr></tfoot></table></div>${tip}`;
  }

  function invoices() {
    const q = view.q.trim().toLowerCase();
    const rows = SE.db.invoices
      .filter(v => (!view.branch || v.branch === view.branch) && matches(q, v.no, v.student.name, v.student.phone))
      .map(v => ({ v, t: store.totals(v), st: store.status(v) }))
      .filter(x => view.only !== "dues" || x.t.balance)
      .sort((a, b) => b.v.date.localeCompare(a.v.date) || b.v.createdAt - a.v.createdAt)
      .map(({ v, t, st }) => SE.phone.matches ? `<article class="pcard"><div class="pcard-top"><div><button type="button" class="name-btn" data-open="${esc(v.id)}">${esc(v.student.name)}</button><small>${esc(v.no)} • ${SE.fmtDate(v.date)}</small><small>${v.type === "admission" ? "Admission" : "Monthly fees"}, ${esc(SE.fmtMonths(v.items.flatMap(r => r.months)))}</small></div><div class="pcard-amt"><b>${inr(t.net)}</b><span class="tag ${st.tone}">${st.badge}</span>${t.balance ? `<small>${inr(t.balance)} left</small>` : ""}</div></div>
        <div class="pcard-acts">${t.balance ? `<button type="button" class="link-btn" data-collect="${esc(v.id)}">Collect</button>` : ""}<button type="button" class="link-btn wa" data-send="${esc(v.id)}">${icon("wa", "sm")}WhatsApp</button><button type="button" class="icon-btn" data-delete="${esc(v.id)}" aria-label="Delete ${esc(v.no)}">${icon("trash")}</button></div></article>` : `<tr>
        <td><button type="button" class="name-btn" data-open="${esc(v.id)}">${esc(v.no)}</button><small>${SE.fmtDate(v.date)}</small></td>
        <td>${esc(v.student.name)}<small>${esc([v.student.class, v.branch].filter(Boolean).join(" • "))}</small></td>
        <td>${v.type === "admission" ? "Admission" : "Monthly fees"}<small>${esc(SE.fmtMonths(v.items.flatMap(r => r.months)))}</small></td>
        <td class="num">${inr(t.net)}</td><td class="num">${inr(t.paid)}</td><td class="num">${t.balance ? `<b>${inr(t.balance)}</b>` : "–"}</td>
        <td><span class="tag ${st.tone}">${st.badge}</span></td>
        <td class="acts">${t.balance ? `<button type="button" class="link-btn" data-collect="${esc(v.id)}">Collect</button>` : ""}<button type="button" class="link-btn wa" data-send="${esc(v.id)}" aria-label="Send ${esc(v.no)} on WhatsApp">${icon("wa", "sm")}Send</button><button type="button" class="icon-btn" style="display:inline-grid;vertical-align:middle" data-delete="${esc(v.id)}" aria-label="Delete ${esc(v.no)}">${icon("trash")}</button></td></tr>`);
    if (!rows.length) return none("No invoices match", "Try another name or number, or clear the filters.");
    if (SE.phone.matches) return `<div class="pcards">${rows.join("")}</div>`;
    return `<div class="scroll"><table class="table"><thead><tr><th>Invoice</th><th>Student</th><th>For</th><th class="num">Total</th><th class="num">Paid</th><th class="num">Balance</th><th>Status</th><th><span class="vh">Actions</span></th></tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
  }

  // Money actually received in one month, by the date it was paid.
  function collections() {
    const q = view.q.trim().toLowerCase(), byBranch = new Map();
    const list = SE.db.invoices
      .filter(v => (!view.branch || v.branch === view.branch) && matches(q, v.no, v.student.name, v.student.phone))
      .flatMap(v => v.payments.filter(p => p.date.slice(0, 7) === view.month).map(p => ({ v, p })))
      .sort((a, b) => b.p.date.localeCompare(a.p.date) || b.v.createdAt - a.v.createdAt);
    if (!list.length) return none(`Nothing received in ${SE.fmtMonth(view.month, true)}`, "Payments appear here on the date they were received.");
    for (const { v, p } of list) byBranch.set(v.branch || "No branch", (byBranch.get(v.branch || "No branch") || 0) + p.amount);
    const total = list.reduce((s, x) => s + x.p.amount, 0);
    const sums = [...byBranch].sort((a, b) => b[1] - a[1]).map(([k, n]) => `<dt>${esc(k)}</dt><dd>${inr(n)}</dd>`).join("");
    const kind = v => v.type === "admission" ? "Admission" : "Monthly fees";
    const rows = list.map(({ v, p }) => SE.phone.matches
      ? `<div class="prow"><div><button type="button" class="name-btn" data-open="${esc(v.id)}">${esc(v.student.name)}</button><small>${SE.fmtDate(p.date)} • ${kind(v)}</small></div><b>${inr(p.amount)}</b></div>`
      : `<tr><td>${SE.fmtDate(p.date)}</td><td>${esc(v.student.name)}<small>${esc(v.student.class)}</small></td><td><button type="button" class="name-btn" data-open="${esc(v.id)}">${esc(v.no)}</button></td><td>${kind(v)}</td><td>${esc(v.branch)}</td><td class="num"><b>${inr(p.amount)}</b></td></tr>`).join("");
    return `<div class="collect"><dl class="facts"><dt>Total received</dt><dd class="big">${inr(total)}</dd>${sums}</dl><div>${SE.phone.matches ? rows : `<div class="scroll"><table class="table"><thead><tr><th>Date</th><th>Student</th><th>Invoice</th><th>For</th><th>Branch</th><th class="num">Amount</th></tr></thead><tbody>${rows}</tbody></table></div>`}</div></div>`;
  }

  // A quiet line that turns into a warning when the last Excel copy is old.
  function backupLine() {
    if (!SE.db.invoices.length) return "";
    const last = Number(localStorage.getItem("se.lastExport")) || 0, days = Math.floor((Date.now() - last) / 864e5);
    if (!last) return `<p class="backup warn">No Excel copy yet. Export one to keep your records safe.</p>`;
    return `<p class="backup ${days > 7 ? "warn" : ""}">Last Excel export: ${days < 1 ? "today" : days === 1 ? "yesterday" : days + " days ago"}.${days > 7 ? " Export a new copy to stay safe." : ""}</p>`;
  }

  const none = (h, p, btn) => `<div class="empty"><h3>${h}</h3><p>${p}</p>${btn || ""}</div>`;

  function body() {
    if (!SE.db.invoices.length) return none("No fees recorded yet", "Generate the first invoice and the student will appear here, month by month.", `<a class="btn btn-gold" href="#/new">New Invoice</a>`);
    return { register, invoices, collections }[view.tab]();
  }

  function draw() {
    const opt = (v, t, cur) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(t)}</option>`;
    const branches = [...new Set(SE.db.settings.branches.concat(SE.db.invoices.map(v => v.branch)))];
    root.innerHTML = `<div class="dash-head"><h1>Dashboard</h1><div><button type="button" class="btn btn-sm" data-export ${SE.db.invoices.length ? "" : "disabled"}>${icon("dl")}Export Excel</button><button type="button" class="btn btn-sm" data-import>${icon("ul")}Import Excel</button><input type="file" id="xlFile" accept=".xlsx" hidden></div></div>${backupLine()}${stats()}<section class="panel">
      <div class="panel-bar">
        <div class="tabs" role="tablist">${[["register", "Monthly fees"], ["invoices", "Invoices"], ["collections", "Received"]].map(([k, t]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${view.tab === k}">${t}</button>`).join("")}</div>
        ${view.tab === "invoices" ? "" : `<div class="yearnav"><button type="button" class="nav-btn" data-y="-1" aria-label="Previous">${icon("left")}</button><span>${view.tab === "register" ? view.year : SE.fmtMonth(view.month)}</span><button type="button" class="nav-btn" data-y="1" aria-label="Next">${icon("chev")}</button></div>`}
        <div class="control search">${icon("search")}<input class="input" id="dQ" type="search" placeholder="Search" aria-label="Search by name or number" value="${esc(view.q)}"></div>
        <div class="control select"><select class="input" id="dBranch" aria-label="Branch">${opt("", "All branches", view.branch)}${branches.map(b => opt(b, b, view.branch)).join("")}</select>${icon("down", "caret")}</div>
        ${view.tab === "collections" ? "" : `<div class="control select"><select class="input" id="dOnly" aria-label="Dues">${opt("", "All fees", view.only)}${opt("dues", "With dues", view.only)}</select>${icon("down", "caret")}</div>`}
      </div><div id="dBody">${body()}</div></section>`;
  }

  // ---- Dialogs ----
  function collect(id) {
    const v = store.invoice(id), t = store.totals(v);
    const history = v.payments.map(p => `<dt>Paid ${SE.fmtDate(p.date)}</dt><dd>${inr(p.amount)}</dd>`).join("");
    // Unpaid months, each with the amount that clears everything up to it.
    let run = 0;
    const pay = store.byMonth(v).filter(x => x.due).map(x => ({ month: x.month, sum: run += x.due }));
    const dlg = SE.dialog("Collect payment", `<dl class="facts" style="margin:0"><dt>${esc(v.no)}</dt><dd>${esc(v.student.name)}</dd><dt>Total</dt><dd>${inr(t.net)}</dd>${history}<dt>Balance</dt><dd>${inr(t.balance)}</dd></dl>
      <form class="grid2" novalidate><div class="field span2"><label for="cFor">Paying for</label><div class="control select"><select class="input" id="cFor">${pay.map((x, i) => `<option value="${x.sum}">${pay.length > 1 ? `${i + 1} month${i ? "s" : ""}: ` : ""}${SE.fmtMonths(pay.slice(0, i + 1).map(y => y.month))} (${inr(x.sum)})</option>`).join("")}<option value="">Part payment (type the amount)</option></select>${icon("down", "caret")}</div></div><div class="field"><label for="cAmt">Amount received (₹)</label><input class="input" id="cAmt" inputmode="numeric" value="${t.balance}"></div><div class="field"><label for="cDate">Date received</label><input class="input" id="cDate" type="date" value="${SE.today()}"></div><div class="span2" id="cSplit" aria-live="polite"></div><p class="error span2" role="alert"></p><div class="dlg-foot span2"><button type="button" class="btn btn-sm" data-close>Cancel</button><button class="btn btn-sm btn-gold">Save and open receipt</button></div></form>`);
    const amount = $("#cAmt"), paying = $("#cFor");
    const after = () => {
      const n = Math.round(SE.num(amount.value)), ok = n >= 1 && n <= t.balance;
      $("#cSplit").innerHTML = ok ? `<p class="hint">After this payment</p>${SE.monthSplit(store.byMonth(Object.assign({}, v, { payments: v.payments.concat({ date: v.date, amount: n }) })))}` : "";
      return n;
    };
    paying.oninput = () => { amount.value = paying.value; $(".error", dlg).textContent = ""; after(); if (!paying.value) amount.focus(); };
    amount.oninput = () => { const n = after(); paying.value = pay.some(x => x.sum === n) ? String(n) : ""; };
    paying.value = String(t.balance);
    after();
    $("form", dlg).onsubmit = e => {
      e.preventDefault();
      const amt = Math.round(SE.num($("#cAmt").value)), date = $("#cDate").value;
      const err = !(amt >= 1) ? "Enter the amount received." : amt > t.balance ? `The balance is only ${inr(t.balance)}.` : !SE.isDate(date) ? "Choose the date." : "";
      $(".error", dlg).textContent = err;
      if (err) return;
      try { store.addPayment(id, amt, date); } catch (x) { return SE.toast("The payment could not be saved.", true); }
      dlg.close();
      SE.toast(`${inr(amt)} received on ${v.no}`);
      SE.openInvoice(id);
    };
  }

  function student(id) {
    const s = store.student(id), due = store.duesOf(s), subs = store.subjectsOf(s), now = SE.thisMonth();
    const kv = (k, v) => v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : "";
    const rows = subs.map((x, i) => {
      // "Left after" can be any month from the last one billed up to this month.
      const opts = [];
      for (let m = x.last; m <= now || m === x.last; m = SE.addMonths(m, 1)) opts.push(m);
      if (x.until && !opts.includes(x.until)) opts.push(x.until);
      return `<div class="field"><label for="st${i}">${esc(x.subject)} <span class="opt">${inr(x.fee)} a month</span></label><div class="control select"><select class="input" style="padding-left:14px" id="st${i}" data-sub="${esc(x.subject)}"><option value="">Attending</option>${opts.map(m => `<option value="${m}" ${m === x.until ? "selected" : ""}>Left after ${SE.fmtMonth(m)}</option>`).join("")}</select>${icon("down", "caret")}</div></div>`;
    }).join("");
    const bills = store.invoicesOf(id).slice().sort((a, b) => b.createdAt - a.createdAt).map(v => `<dt><button type="button" class="name-btn" data-go="${esc(v.id)}">${esc(v.no)}</button></dt><dd>${inr(store.totals(v).paid)} of ${inr(store.totals(v).net)}</dd>`).join("");
    const dlg = SE.dialog(s.name, `<dl class="facts" style="margin:0">${kv("Class", s.class)}${kv("Board", s.board)}${kv("Branch", s.branch)}${kv("Guardian", s.guardian)}${kv("Phone", s.phone)}${kv("Email", s.email)}<dt>Pending dues</dt><dd>${inr(due.total)}</dd></dl>
      <h3>Subjects</h3><div class="grid2">${rows}</div><p class="hint">Mark a subject as left to stop counting its fee as due.</p>
      <h3>Bills</h3><dl class="facts" style="margin:0">${bills}</dl>
      <div class="dlg-foot">${due.total ? `<button type="button" class="btn btn-sm btn-wa" data-rem>${icon("wa")}Remind</button>` : ""}<button type="button" class="btn btn-sm" data-save>Save subjects</button><button type="button" class="btn btn-sm btn-gold" data-bill>New bill</button></div>`);
    $("[data-save]", dlg).onclick = () => {
      const stopped = {};
      $$("[data-sub]", dlg).forEach(el => { if (el.value) stopped[el.dataset.sub] = el.value; });
      try { store.setStopped(id, stopped); } catch (x) { return SE.toast("The change could not be saved.", true); }
      dlg.close(); draw(); SE.toast("Subjects saved");
    };
    if (due.total) $("[data-rem]", dlg).onclick = () => SE.share.remind(id);
    $("[data-bill]", dlg).onclick = () => { dlg.close(); SE.newFor(id); };
    $$("[data-go]", dlg).forEach(b => { b.onclick = () => { dlg.close(); SE.openInvoice(b.dataset.go); }; });
  }

  // ---- Events ----
  root.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    const x = b.dataset;
    if ("export" in x) SE.excel.save(b);
    else if ("import" in x) $("#xlFile").click();
    else if (x.tab) { view.tab = x.tab; draw(); $(`[data-tab="${x.tab}"]`, root).focus(); }
    else if (x.remind) SE.share.remind(x.remind);
    else if (x.send) SE.share.bill(store.invoice(x.send));
    else if (x.y) { if (view.tab === "register") view.year += +x.y; else view.month = SE.addMonths(view.month, +x.y); draw(); $(`[data-y="${x.y}"]`, root).focus(); }
    else if (x.open) SE.openInvoice(x.open);
    else if (x.collect) collect(x.collect);
    else if (x.student) student(x.student);
    else if (x.cell) {
      const [id, m] = x.cell.split("|"), c = store.monthOf(store.student(id), m);
      if (c.open) collect(c.open.inv.id);
      else if (c.missing.length) SE.newFor(id, m);
      else SE.openInvoice(c.invoices[0].id);
    } else if (x.delete) {
      const v = store.invoice(x.delete);
      SE.confirm("Delete invoice?", `${v.no} for ${v.student.name} and its payments of ${inr(store.totals(v).paid)} will be removed from this device. This cannot be undone.`, "Delete invoice", () => {
        store.deleteInvoice(v.id); SE.studio.sync(); draw(); SE.toast(`${v.no} deleted`);
      });
    }
  });
  root.addEventListener("change", e => {
    if (e.target.id === "xlFile" && e.target.files[0]) { SE.excel.open(e.target.files[0]); e.target.value = ""; }
  });
  root.addEventListener("input", e => {
    if (e.target.id === "xlFile") return;
    if (e.target.id === "dQ") view.q = e.target.value;
    else if (e.target.id === "dBranch") view.branch = e.target.value;
    else if (e.target.id === "dOnly") view.only = e.target.value;
    $("#dBody").innerHTML = body();
  });

  SE.phone.addEventListener("change", () => { if (document.body.dataset.view === "dashboard") draw(); });

  SE.dashboard = { draw };
})();
