// Spending tab: money spent on ads and other costs, next to the fees received.
(function () {
  "use strict";
  const { $, $$, esc, money, icon } = SE;
  const store = SE.store;
  const root = $("#spending");
  const view = { by: "month", month: SE.thisMonth() };

  const box = (k, v, bad) => `<div class="stat"><span>${k}</span><b${bad ? ' class="neg"' : ""}>${v}</b></div>`;
  const facts = (title, list, total) => `<h3>${title}</h3><dl class="facts">${list.map(([k, n]) => `<dt>${esc(k)}</dt><dd>${money(n)}</dd>`).join("")}${total || ""}</dl>`;
  const trash = x => `<button type="button" class="icon-btn" data-delete="${esc(x.id)}" aria-label="Delete ${esc(x.kind)}, ${money(x.amount)}">${icon("trash")}</button>`;
  const what = x => x.kind === "Ads" ? "Ads: " + x.place : x.kind;

  function entries(c) {
    if (!c.list.length) return `<div class="empty"><h3>No spending in ${SE.fmtMonth(view.month, true)}</h3><p>Add what you spent on ads, rent or anything else.</p><button type="button" class="btn btn-gold" data-add>Add spending</button></div>`;
    const perSeat = c.ads && c.seats ? `<dt>New admissions</dt><dd>${c.seats}</dd><dt>Ads cost per admission</dt><dd>${money(c.ads / c.seats)}</dd>` : "";
    const side = `${c.places.length ? facts("Ads", c.places, perSeat) : ""}${c.kinds.length ? facts("Other spending", c.kinds) : ""}`;
    const rows = c.list.map(x => SE.phone.matches
      ? `<div class="prow"><div><button type="button" class="name-btn" data-edit="${esc(x.id)}">${esc(what(x))}</button><small>${SE.fmtDate(x.date)}${x.details ? " • " + esc(x.details) : ""}</small></div><div class="prow-end"><b>${money(x.amount)}</b>${trash(x)}</div></div>`
      : `<tr><td class="nowrap">${SE.fmtDate(x.date)}</td><td><button type="button" class="name-btn" data-edit="${esc(x.id)}">${esc(what(x))}</button></td><td class="wrap">${esc(x.details) || "–"}</td><td class="num"><b>${money(x.amount)}</b></td><td class="acts">${trash(x)}</td></tr>`).join("");
    return `<div class="collect"><div class="spend-side">${side}</div><div>${SE.phone.matches ? rows : `<div class="scroll"><table class="table"><thead><tr><th>Date</th><th>Spent on</th><th>Details</th><th class="num">Amount</th><th><span class="vh">Actions</span></th></tr></thead><tbody>${rows}</tbody></table></div>`}<p class="hint spend-tip">${SE.phone.matches ? "Tap" : "Click"} an entry to change it.</p></div></div>`;
  }

  function months() {
    const year = view.month.slice(0, 4);
    const rows = Array.from({ length: 12 }, (_, i) => SE.month(year, i)).map(m => ({ m, c: store.cash(m) })).filter(x => x.c.spent || x.c.fees);
    if (!rows.length) return `<div class="empty"><h3>Nothing recorded in ${year}</h3><p>Fees received and money spent appear here month by month.</p></div>`;
    const name = m => `<button type="button" class="name-btn" data-month="${m}">${SE.fmtMonth(m, true)}</button>`;
    const left = c => `<b${c.left < 0 ? ' class="neg"' : ""}>${money(c.left)}</b>`;
    if (SE.phone.matches) return `<div class="pcards">${rows.map(({ m, c }) => `<article class="pcard">${name(m)}<dl class="facts"><dt>Fees received</dt><dd>${money(c.fees)}</dd><dt>Ads</dt><dd>${money(c.ads)}</dd><dt>Other spending</dt><dd>${money(c.other)}</dd><dt>Left</dt><dd>${left(c)}</dd></dl></article>`).join("")}</div>`;
    return `<div class="scroll"><table class="table"><thead><tr><th>Month</th><th class="num">Fees received</th><th class="num">Ads</th><th class="num">Other spending</th><th class="num">Total spent</th><th class="num">Left</th></tr></thead><tbody>${rows.map(({ m, c }) => `<tr><td>${name(m)}</td><td class="num">${money(c.fees)}</td><td class="num">${money(c.ads)}</td><td class="num">${money(c.other)}</td><td class="num">${money(c.spent)}</td><td class="num">${left(c)}</td></tr>`).join("")}</tbody></table></div>`;
  }

  function draw() {
    const month = view.by === "month", period = month ? view.month : view.month.slice(0, 4), c = store.cash(period);
    const last = Math.max(Number(localStorage.getItem("se.lastExport")) || 0, Number(localStorage.getItem("se.lastSpendExport")) || 0);
    root.innerHTML = `<div class="dash-head"><h1>Spending</h1><div><button type="button" class="btn btn-sm" data-export ${SE.db.expenses.length ? "" : "disabled"}>${icon("dl")}Export Excel</button><button type="button" class="btn btn-sm" data-import>${icon("ul")}Import Excel</button><button type="button" class="btn btn-sm btn-gold" data-add>${icon("plus")}Add spending</button><input type="file" id="spFile" accept=".xlsx" hidden></div></div>${SE.db.expenses.length ? SE.backupLine(last) : ""}
      <section class="stats" aria-label="Summary">${box("Fees received", money(c.fees))}${box("Spent on ads", money(c.ads))}${box("Total spent", money(c.spent))}${box("Left after spending", money(c.left), c.left < 0)}</section>
      <section class="panel"><div class="panel-bar"><div class="tabs" role="tablist">${[["month", "Month"], ["year", "Full year"]].map(([k, t]) => `<button type="button" role="tab" data-by="${k}" aria-selected="${view.by === k}">${t}</button>`).join("")}</div>
      <div class="yearnav"><button type="button" class="nav-btn" data-y="-1" aria-label="Previous ${view.by}">${icon("left")}</button><span aria-live="polite">${month ? SE.fmtMonth(period) : period}</span><button type="button" class="nav-btn" data-y="1" aria-label="Next ${view.by}">${icon("chev")}</button></div></div>${month ? entries(c) : months()}</section>`;
  }

  // Adds an entry, or changes the one given.
  function form(x) {
    const old = x || { date: SE.today(), kind: "Ads", place: SE.AD_PLACES[0], details: "", amount: "" };
    // Names that came from an Excel file stay in the lists.
    const options = (list, key, cur) => [...new Set(list.concat(SE.db.expenses.map(e => e[key]).filter(Boolean)))].map(v => `<option ${v === cur ? "selected" : ""}>${esc(v)}</option>`).join("");
    const pick = (id, label, opts) => `<div class="field" id="${id}Box"><label for="${id}">${label}</label><div class="control select"><select class="input" id="${id}">${opts}</select>${icon("down", "caret")}</div></div>`;
    const dlg = SE.dialog(x ? "Change spending" : "Add spending", `<form class="grid2 spend-form" novalidate>
      <div class="field half"><label for="spAmt">Amount (₹)</label><input class="input" id="spAmt" inputmode="decimal" value="${esc(old.amount)}" autofocus></div>
      <div class="field half"><label for="spDate">Date</label><input class="input" id="spDate" type="date" value="${esc(old.date)}"></div>
      ${pick("spKind", "Spent on", options(SE.SPEND_ON, "kind", old.kind))}${pick("spPlace", "Where the ad ran", options(SE.AD_PLACES, "place", old.place))}
      <div class="field span2"><label for="spText">Details <span class="opt">(Optional)</span></label><input class="input" id="spText" maxlength="200" value="${esc(old.details)}" placeholder="e.g. Admission ad for Class 10"></div>
      <p class="error span2" role="alert"></p>
      <div class="dlg-foot span2"><button type="button" class="btn btn-sm" data-close>Cancel</button><button class="btn btn-sm btn-gold">Save</button></div></form>`);
    const kind = $("#spKind"), place = () => { $("#spPlaceBox").hidden = kind.value !== "Ads"; };
    kind.onchange = place;
    place();
    $("#spAmt").focus();
    $("form", dlg).onsubmit = e => {
      e.preventDefault();
      const amount = SE.paise(SE.num($("#spAmt").value)), date = $("#spDate").value;
      const err = !(amount > 0) ? "Enter the amount spent." : !SE.isDate(date) ? "Choose the date." : "";
      $(".error", dlg).textContent = err;
      if (err) return;
      try { store.saveExpense({ id: x && x.id, date, kind: kind.value, place: kind.value === "Ads" ? $("#spPlace").value : "", details: $("#spText").value, amount }); }
      catch (z) { $(".error", dlg).textContent = "This could not be saved. The browser storage may be full."; return; }
      dlg.close();
      show(date);
      SE.toast(`${money(amount)} saved`);
    };
  }

  function show(date) { view.by = "month"; view.month = date.slice(0, 7); draw(); }

  root.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    const x = b.dataset;
    if ("add" in x) form();
    else if ("export" in x) SE.excel.save(b, "spending");
    else if ("import" in x) $("#spFile").click();
    else if (x.by) { view.by = x.by; draw(); $(`[data-by="${x.by}"]`, root).focus(); }
    else if (x.y) { view.month = SE.addMonths(view.month, +x.y * (view.by === "year" ? 12 : 1)); draw(); $(`[data-y="${x.y}"]`, root).focus(); }
    else if (x.month) show(x.month);
    else if (x.edit) form(store.expense(x.edit));
    else if (x.delete) {
      const old = store.expense(x.delete);
      SE.confirm("Delete this entry?", `${what(old)}, ${money(old.amount)} on ${SE.fmtDate(old.date)} will be removed. This cannot be undone.`, "Delete entry", () => {
        try { store.deleteExpense(old.id); } catch (z) { return SE.toast("The entry could not be deleted.", true); }
        draw(); SE.toast("Entry deleted");
      });
    }
  });
  root.addEventListener("change", e => {
    if (e.target.id === "spFile" && e.target.files[0]) { SE.excel.open(e.target.files[0]); e.target.value = ""; }
  });
  SE.phone.addEventListener("change", () => { if (document.body.dataset.view === "spending") draw(); });

  SE.spending = { draw, show };
})();
