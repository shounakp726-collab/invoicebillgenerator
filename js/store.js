// Data (localStorage) and every fee calculation. No page code in here.
(function () {
  "use strict";
  const KEY = "se.invoiceStudio.v1";
  const SPEND = "se.spending.v1"; // kept apart, so an older open copy of the app cannot wipe it

  const DEFAULTS = {
    phone: "8240559563",
    signatory: "Sougata Pal",
    branches: ["Birati", "Belgharia", "Barrackpore", "Tobin Road", "Online"],
    prefix: "SSE",
    startNo: 1,
    defaultFee: 1000,
    dueDays: 6,
    tokenPercent: 50,
    logo: ""
  };

  const text = (v, max) => String(v == null ? "" : v).trim().slice(0, max || 120);
  const whole = v => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };
  const clamp = (v, lo, hi, dflt) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };

  // ---- Clean-up: everything read from storage or an Excel file passes through these ----
  function cleanSettings(s) {
    s = Object.assign({}, DEFAULTS, s);
    const branches = (Array.isArray(s.branches) ? s.branches : []).map(b => text(b, 40)).filter(Boolean);
    return {
      phone: text(s.phone, 40), signatory: text(s.signatory, 40),
      branches: branches.length ? [...new Set(branches)] : DEFAULTS.branches,
      prefix: text(s.prefix, 12) || DEFAULTS.prefix,
      startNo: Math.max(1, whole(s.startNo)), defaultFee: whole(s.defaultFee),
      dueDays: Math.round(clamp(s.dueDays, 0, 90, 6)),
      tokenPercent: clamp(s.tokenPercent, 1, 100, 50),
      logo: /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s.logo) ? s.logo : ""
    };
  }
  function cleanStudent(s) {
    const stopped = {};
    for (const [k, v] of Object.entries(s.stopped || {})) if (SE.SUBJECTS.includes(k) && SE.isMonth(v)) stopped[k] = v;
    return { id: text(s.id, 40), name: text(s.name, 80), class: text(s.class, 20), board: text(s.board, 40), guardian: text(s.guardian, 80), phone: text(s.phone, 20), email: text(s.email, 120), branch: text(s.branch, 40), stopped };
  }
  function cleanInvoice(v) {
    return {
      id: text(v.id, 40), no: text(v.no, 40), type: v.type === "admission" ? "admission" : "monthly",
      studentId: text(v.studentId, 40), student: cleanStudent(v.student || {}),
      branch: text(v.branch, 40), date: v.date, due: v.due,
      items: (v.items || []).map(r => ({ subject: r.subject, fee: whole(r.fee), months: [...new Set(r.months || [])].filter(SE.isMonth).sort() }))
        .filter(r => SE.SUBJECTS.includes(r.subject) && r.months.length),
      discount: clamp(v.discount, 0, 100, 0),
      tokenPercent: clamp(v.tokenPercent, 1, 100, 50),
      payments: (v.payments || []).filter(p => SE.isDate(p.date) && Number.isFinite(Number(p.amount))).map(p => ({ date: p.date, amount: Math.round(Number(p.amount)) })),
      createdAt: Number(v.createdAt) || Date.now()
    };
  }
  function cleanDb(d) {
    if (!d || typeof d !== "object" || !Array.isArray(d.invoices) || !Array.isArray(d.students)) throw new Error("Saved data is not readable");
    const invoices = d.invoices.map(cleanInvoice);
    const students = d.students.map(cleanStudent);
    const ids = new Set(students.map(s => s.id));
    if (invoices.some(v => !v.id || !v.no || !SE.isDate(v.date) || !SE.isDate(v.due) || !ids.has(v.studentId))) throw new Error("Some invoices are damaged");
    return { settings: cleanSettings(d.settings), students, invoices };
  }

  const oneOf = (list, v) => list.find(x => norm(x) === norm(v)) || v;
  function cleanExpense(x) {
    let place = oneOf(SE.AD_PLACES, text(x.place, 40)), kind = oneOf(SE.SPEND_ON, text(x.kind, 40)) || (place ? "Ads" : "Other");
    if (/^(ads?|adverts?|advertis(ing|ements?)|marketing)$/i.test(kind)) kind = "Ads";
    if (/^(facebook|fb|instagram|insta|meta)( ads?)?$/i.test(place)) place = SE.AD_PLACES[0];
    return { id: text(x.id, 40), date: x.date, kind, place: kind === "Ads" ? place || "Other" : "", details: text(x.details, 200), amount: SE.paise(x.amount), createdAt: Number(x.createdAt) || Date.now() };
  }
  const cleanExpenses = list => list.map(cleanExpense).filter(x => x.id && SE.isDate(x.date) && x.amount > 0);

  function load() {
    const raw = localStorage.getItem(KEY);
    return raw ? cleanDb(JSON.parse(raw)) : { settings: cleanSettings({}), students: [], invoices: [] };
  }
  function reload() {
    try { SE.db = load(); SE.dbError = false; }
    catch (e) {
      // Keep the unreadable copy so nothing is lost when new data is saved.
      localStorage.setItem(KEY + ".damaged", localStorage.getItem(KEY));
      SE.db = { settings: cleanSettings({}), students: [], invoices: [] };
      SE.dbError = true;
    }
    const spent = localStorage.getItem(SPEND);
    try { SE.db.expenses = cleanExpenses(JSON.parse(spent || "[]")); }
    catch (e) { localStorage.setItem(SPEND + ".damaged", spent); SE.db.expenses = []; SE.dbError = true; }
  }
  // Runs a change against the latest saved data; if saving fails the change is undone.
  function commit(change) {
    reload();
    const before = JSON.stringify(SE.db), saved = localStorage.getItem(KEY);
    try {
      const out = change(SE.db);
      localStorage.setItem(KEY, JSON.stringify(Object.assign({}, SE.db, { expenses: undefined })));
      localStorage.setItem(SPEND, JSON.stringify(SE.db.expenses));
      return out;
    } catch (e) {
      if (saved === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, saved);
      SE.db = JSON.parse(before);
      throw e;
    }
  }

  // ---- Invoice maths ----
  // An admission stores each subject's full monthly fee; its bill shows only the token part.
  const tokenOf = (inv, r) => Math.round(r.fee * inv.tokenPercent / 100);
  function totals(inv) {
    const gross = inv.items.reduce((s, r) => s + r.fee * r.months.length, 0);
    const discount = Math.round(gross * (inv.discount || 0) / 100);
    const net = gross - discount;
    const paid = inv.payments.reduce((s, p) => s + p.amount, 0);
    // Token money is worked out per subject, so the bill's rows always add up to it.
    const tokenGross = inv.items.reduce((s, r) => s + tokenOf(inv, r) * r.months.length, 0);
    const tokenDiscount = Math.round(tokenGross * (inv.discount || 0) / 100);
    const token = tokenGross - tokenDiscount;
    return { gross, discount, net, paid, balance: Math.max(0, net - paid), tokenGross, tokenDiscount, token, seat: inv.type === "admission" && net > 0 && paid >= token };
  }

  // Keeps earlier payments when a saved bill is changed: more paid = a new payment today, less = a correction.
  function mergePayments(old, paid, date) {
    const list = old.map(p => Object.assign({}, p));
    let diff = paid - list.reduce((s, p) => s + p.amount, 0);
    if (diff > 0) {
      const day = list.length ? SE.today() : date, last = list[list.length - 1];
      if (last && last.date === day) last.amount += diff; else list.push({ date: day, amount: diff });
    }
    while (diff < 0 && list.length) {
      const last = list[list.length - 1], cut = Math.min(last.amount, -diff);
      last.amount -= cut; diff += cut;
      if (!last.amount) list.pop();
    }
    return list;
  }

  // What this bill is, decided from the amount paid and the due date.
  function status(inv) {
    const t = totals(inv);
    const late = SE.today() > inv.due;
    const full = t.net > 0 && t.balance === 0;
    if (inv.type === "admission") {
      if (full) return { key: "paid", title: "Admission Receipt", badge: "Fully paid", tone: "good" };
      if (t.seat) return { key: late ? "overdue" : "part", title: "Admission Receipt", badge: "Seat confirmed", tone: "good" };
      return { key: late ? "overdue" : t.paid ? "part" : "unpaid", title: "Admission Invoice", badge: "Token pending", tone: "warn" };
    }
    if (full) return { key: "paid", title: "Fee Receipt", badge: "Fully paid", tone: "good" };
    if (late && t.net) return { key: "overdue", title: t.paid ? "Part Payment Receipt" : "Fee Reminder", badge: "Overdue", tone: "bad" };
    if (t.paid) return { key: "part", title: "Part Payment Receipt", badge: "Partly paid", tone: "warn" };
    return { key: "unpaid", title: "Fee Invoice", badge: "Payment due", tone: "warn" };
  }

  // Spreads what was paid over the months on a bill, oldest month first.
  // Returns one entry per subject and month: { subject, month, net, paid }.
  function allocate(inv) {
    const t = totals(inv);
    const months = [...new Set(inv.items.flatMap(r => r.months))].sort();
    const out = [];
    let left = t.paid;
    for (const month of months) {
      const rows = inv.items.filter(r => r.months.includes(month));
      const net = rows.reduce((s, r) => s + r.fee, 0) * (t.gross ? t.net / t.gross : 0);
      const paid = Math.min(left, net);
      left = Math.max(0, left - net);
      const share = net > 0 ? paid / net : 1;
      for (const r of rows) {
        const n = r.fee * (t.gross ? t.net / t.gross : 0);
        out.push({ subject: r.subject, month, net: n, paid: n * share });
      }
    }
    return out;
  }
  const isPaid = c => c.net - c.paid < 0.5;

  // One bill month by month, in whole rupees that add up to the bill: { month, net, paid, due, state }
  function byMonth(inv) {
    const t = totals(inv), sums = new Map();
    for (const c of allocate(inv)) sums.set(c.month, (sums.get(c.month) || 0) + c.net);
    let run = 0, before = 0;
    return [...sums].map(([month, n]) => {
      run += n;
      const upto = Math.round(run), net = upto - before;
      const paid = Math.min(net, Math.max(0, t.paid - before));
      before = upto;
      return { month, net, paid, due: net - paid, state: net === paid ? "paid" : paid ? "part" : "due" };
    });
  }

  function rowState(inv, row) {
    const cells = allocate(inv).filter(c => c.subject === row.subject && row.months.includes(c.month));
    if (!totals(inv).net) return "";
    if (cells.every(isPaid)) return "paid";
    return cells.some(c => c.paid >= 0.5) ? "part" : "due";
  }

  // ---- Student ledger ----
  const invoicesOf = id => SE.db.invoices.filter(v => v.studentId === id);

  // Every billed subject-month of a student: "English|2026-12" -> { inv, net, paid, ... }
  function coverage(id, exceptInvoice) {
    const map = new Map();
    for (const inv of invoicesOf(id)) {
      if (inv.id === exceptInvoice) continue;
      for (const c of allocate(inv)) map.set(c.subject + "|" + c.month, Object.assign({ inv }, c));
    }
    return map;
  }

  // Subjects a student takes: first billed month, latest fee, and last month if they left.
  function subjectsOf(student) {
    const map = new Map();
    for (const inv of invoicesOf(student.id)) for (const r of inv.items) {
      const first = r.months[0], last = r.months[r.months.length - 1];
      const s = map.get(r.subject);
      if (!s) map.set(r.subject, { subject: r.subject, since: first, last, fee: r.fee });
      else {
        if (first < s.since) s.since = first;
        if (last >= s.last) { s.last = last; s.fee = r.fee; }
      }
    }
    return [...map.values()].map(s => Object.assign(s, { until: student.stopped[s.subject] || "" }));
  }

  // One student in one month. state: none | upcoming | due | part | paid
  function monthOf(student, month, subs, cov) {
    subs = subs || subjectsOf(student);
    cov = cov || coverage(student.id);
    const billed = [...cov.values()].filter(c => c.month === month);
    const missing = subs.filter(s => s.since <= month && (!s.until || month <= s.until) && !cov.has(s.subject + "|" + month));
    const paid = billed.reduce((s, c) => s + c.paid, 0);
    const owed = billed.reduce((s, c) => s + (isPaid(c) ? 0 : c.net - c.paid), 0);
    const unbilled = missing.reduce((s, m) => s + m.fee, 0);
    const future = month > SE.thisMonth();
    let state = "none";
    if (billed.length || missing.length) {
      if (owed < 0.5 && !missing.length) state = "paid";
      else if (!billed.length && future) state = "upcoming";
      else if (paid >= 0.5 || (billed.length && owed < 0.5)) state = "part";
      else state = "due";
    }
    return { state, paid: Math.round(paid), owed: Math.round(owed), unbilled, missing, invoices: [...new Set(billed.map(c => c.inv))], open: billed.find(c => !isPaid(c)) };
  }

  // Everything a student owes today: open balances plus past months never billed.
  function duesOf(student) {
    const balance = invoicesOf(student.id).reduce((s, v) => s + totals(v).balance, 0);
    const subs = subjectsOf(student), cov = coverage(student.id), now = SE.thisMonth();
    let unbilled = 0;
    const months = [];
    for (const s of subs) {
      const end = s.until && s.until < now ? s.until : now;
      for (let m = s.since; m <= end; m = SE.addMonths(m, 1)) {
        if (!cov.has(s.subject + "|" + m)) { unbilled += s.fee; months.push(m); }
      }
    }
    return { balance, unbilled, total: balance + unbilled, months: [...new Set(months)].sort() };
  }

  // The same dues split by month: unpaid bills plus past months never billed.
  function duesByMonth(student) {
    const map = new Map(), add = (m, n) => map.set(m, (map.get(m) || 0) + n);
    for (const c of coverage(student.id).values()) if (!isPaid(c)) add(c.month, c.net - c.paid);
    const cov = coverage(student.id), now = SE.thisMonth();
    for (const s of subjectsOf(student)) {
      const end = s.until && s.until < now ? s.until : now;
      for (let m = s.since; m <= end; m = SE.addMonths(m, 1)) if (!cov.has(s.subject + "|" + m)) add(m, s.fee);
    }
    const list = [...map].sort().map(([month, n]) => ({ month, amount: Math.round(n) }));
    // Discounts can leave a rupee of rounding; keep the list equal to the total shown elsewhere.
    const diff = duesOf(student).total - list.reduce((s, x) => s + x.amount, 0);
    if (list.length) list[list.length - 1].amount += diff;
    return list;
  }

  // ---- Numbers, saving, payments ----
  function nextNo(year) {
    const { prefix, startNo } = SE.db.settings;
    const head = `${prefix}/${year}/`;
    const used = SE.db.invoices.filter(v => v.no.startsWith(head)).map(v => Number(v.no.slice(head.length))).filter(Number.isInteger);
    return head + String(Math.max(startNo, ...used.map(n => n + 1))).padStart(4, "0");
  }

  const norm = s => s.trim().toLowerCase().replace(/\s+/g, " ");
  const digits = s => s.replace(/\D/g, "").slice(-10);
  // Same name, and the phone numbers do not contradict each other.
  function findStudent(name, phone) {
    const same = SE.db.students.filter(s => norm(s.name) === norm(name));
    return same.find(s => phone && digits(s.phone) === digits(phone)) || same.find(s => !phone || !s.phone) || null;
  }

  function saveInvoice(inv) {
    return commit(db => {
      if (db.invoices.some(v => v.id !== inv.id && norm(v.no) === norm(inv.no))) throw new Error(`Invoice number ${inv.no} is already used.`);
      const details = cleanStudent(Object.assign({}, inv.student, { branch: inv.branch }));
      let student = db.students.find(s => s.id === inv.studentId) || findStudent(details.name, details.phone);
      if (!student) { student = Object.assign(details, { id: SE.uid(), stopped: {} }); db.students.push(student); }
      else {
        // An empty box on this bill should not wipe a detail saved earlier.
        for (const k of ["name", "class", "board", "guardian", "phone", "email", "branch"]) if (details[k]) student[k] = details[k];
      }
      const old = db.invoices.findIndex(v => v.id === inv.id);
      const rec = cleanInvoice(Object.assign({}, inv, { id: inv.id || SE.uid(), studentId: student.id, createdAt: old < 0 ? Date.now() : db.invoices[old].createdAt }));
      for (const r of rec.items) if (student.stopped[r.subject] && student.stopped[r.subject] < r.months[r.months.length - 1]) delete student.stopped[r.subject];
      if (old < 0) db.invoices.push(rec); else db.invoices[old] = rec;
      prune(db);
      return rec;
    });
  }
  const prune = db => { db.students = db.students.filter(s => db.invoices.some(v => v.studentId === s.id)); };

  // ---- Spending ----
  // Money in and out for a month ("2026-12") or a year ("2026").
  function cash(period) {
    const inside = d => d.startsWith(period), sum = list => SE.paise(list.reduce((s, x) => s + x.amount, 0));
    const list = SE.db.expenses.filter(x => inside(x.date)).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    const group = (rows, key) => [...new Set(rows.map(x => x[key]))].map(k => [k, sum(rows.filter(x => x[key] === k))]).sort((a, b) => b[1] - a[1]);
    const adRows = list.filter(x => x.kind === "Ads"), rest = list.filter(x => x.kind !== "Ads");
    const fees = sum(SE.db.invoices.flatMap(v => v.payments).filter(p => inside(p.date))), ads = sum(adRows), other = sum(rest);
    return {
      list, fees, ads, other, spent: SE.paise(ads + other), left: SE.paise(fees - ads - other), places: group(adRows, "place"), kinds: group(rest, "kind"),
      seats: SE.db.invoices.filter(v => inside(v.date) && totals(v).seat).length
    };
  }
  const saveExpense = x => commit(db => {
    const old = db.expenses.findIndex(e => e.id === x.id);
    const rec = cleanExpense(Object.assign({}, x, { id: x.id || SE.uid(), createdAt: old < 0 ? Date.now() : db.expenses[old].createdAt }));
    if (old < 0) db.expenses.push(rec); else db.expenses[old] = rec;
    return rec;
  });

  SE.store = {
    KEY, SPEND, cleanExpense, cash, saveExpense, reload, commit, cleanInvoice, mergePayments, tokenOf, totals, status, allocate, byMonth, rowState, coverage, isPaid, invoicesOf, subjectsOf, monthOf, duesOf, duesByMonth, nextNo, findStudent, saveInvoice,
    student: id => SE.db.students.find(s => s.id === id) || null,
    invoice: id => SE.db.invoices.find(v => v.id === id) || null,
    addPayment: (id, amount, date) => commit(db => { db.invoices.find(v => v.id === id).payments.push({ date, amount }); }),
    deleteInvoice: id => commit(db => { db.invoices = db.invoices.filter(v => v.id !== id); prune(db); }),
    setStopped: (id, stopped) => commit(db => { db.students.find(s => s.id === id).stopped = stopped; }),
    saveSettings: patch => commit(db => { db.settings = cleanSettings(Object.assign({}, db.settings, patch)); }),
    expense: id => SE.db.expenses.find(x => x.id === id) || null,
    deleteExpense: id => commit(db => { db.expenses = db.expenses.filter(x => x.id !== id); }),
    replaceAll: data => { const d = Object.assign(cleanDb(data), { expenses: cleanExpenses(data.expenses) }); commit(db => Object.assign(db, d)); }
  };
  reload();
})();
