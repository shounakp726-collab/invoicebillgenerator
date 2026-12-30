// Excel export and import. The file is a working copy: edit it, import it, and the app is updated.
(function () {
  "use strict";
  const { esc, inr } = SE;
  const store = SE.store;
  const norm = v => String(v == null ? "" : v).trim().toLowerCase().replace(/\s+/g, " ");
  const TYPES = { admission: "Admission", monthly: "Monthly fees" };

  // The Excel library is large, so it is loaded only when first needed.
  let loading;
  const library = () => loading || (loading = new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = "vendor/exceljs.min.js";
    s.onload = () => ok(window.ExcelJS);
    s.onerror = () => { loading = null; fail(new Error("The Excel library could not be loaded.")); };
    document.head.append(s);
  }));

  // ---------------- Export ----------------
  const toDate = s => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const monthsText = ms => ms.map(m => SE.fmtMonth(m)).join(", ");

  function sheet(wb, name, cols, rows) {
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = cols.map(c => ({ header: c.h, key: c.k, width: c.w, style: { numFmt: c.f || "General", alignment: { vertical: "top", wrapText: !!c.wrap } } }));
    rows.forEach(r => ws.addRow(r));
    ws.getRow(1).height = 24;
    cols.forEach((c, i) => {
      const cell = ws.getRow(1).getCell(i + 1);
      cell.numFmt = "General";
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.alignment = { vertical: "middle" };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: c.auto ? "FF8A6A45" : "FF2B1810" } };
      if (c.auto) for (let r = 2; r <= rows.length + 1; r++) ws.getRow(r).getCell(i + 1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF9EEDC" } };
      if (c.list) ws.dataValidations.add(`${ws.getColumn(i + 1).letter}2:${ws.getColumn(i + 1).letter}2000`, { type: "list", allowBlank: true, formulae: [`"${c.list.join(",")}"`] });
    });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
    return ws;
  }

  function notes(wb, lines) {
    const help = wb.addWorksheet("How to edit");
    help.getColumn(1).width = 110;
    lines.forEach((t, i) => { const c = help.addRow([t]).getCell(1); c.alignment = { wrapText: true }; if (!i) c.font = { bold: true, size: 14 }; });
  }

  // The Spending sheet, and a month-by-month summary that follows any edit made in it.
  function spendingSheets(wb) {
    const money = "#,##0.00", all = SE.db.expenses.slice().sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
    sheet(wb, "Spending", [
      { h: "Date", k: "date", w: 14, f: "dd-mm-yyyy" }, { h: "Spent On", k: "kind", w: 25, list: SE.SPEND_ON }, { h: "Ad Place", k: "place", w: 25, list: SE.AD_PLACES },
      { h: "Details", k: "details", w: 46, f: "@", wrap: 1 }, { h: "Amount", k: "amount", w: 14, f: money }, { h: "Entry ID", k: "id", w: 18, f: "@" }
    ], all.map(x => Object.assign({}, x, { date: toDate(x.date) })));

    const months = [...new Set(all.map(x => x.date).concat(SE.db.invoices.flatMap(v => v.payments.map(p => p.date))).map(d => d.slice(0, 7)))].sort();
    if (!months.length) return;
    const rows = months.map((m, i) => {
      const c = store.cash(m), r = i + 2, inMonth = `Spending!A:A,">="&A${r},Spending!A:A,"<"&EDATE(A${r},1)`;
      return {
        month: toDate(m + "-01"), fees: c.fees,
        ads: { formula: `SUMIFS(Spending!E:E,Spending!B:B,"Ads",${inMonth})`, result: c.ads },
        other: { formula: `SUMIFS(Spending!E:E,${inMonth})-C${r}`, result: c.other },
        spent: { formula: `C${r}+D${r}`, result: c.spent }, left: { formula: `B${r}-E${r}`, result: c.left }
      };
    });
    const total = { month: "Total" }, all12 = store.cash(""), end = rows.length + 1;
    ["fees", "ads", "other", "spent", "left"].forEach((k, i) => { const col = "BCDEF"[i]; total[k] = { formula: `SUM(${col}2:${col}${end})`, result: all12[k] }; });
    const ws = sheet(wb, "Monthly Summary", [
      { h: "Month", k: "month", w: 14, f: "mmm yyyy", auto: 1 }, { h: "Fees Received", k: "fees", w: 16, f: money, auto: 1 }, { h: "Ads", k: "ads", w: 14, f: money, auto: 1 },
      { h: "Other Spending", k: "other", w: 17, f: money, auto: 1 }, { h: "Total Spent", k: "spent", w: 14, f: money, auto: 1 }, { h: "Left", k: "left", w: 14, f: money, auto: 1 }
    ], rows.concat(total));
    ws.getRow(end + 1).eachCell(c => { c.font = { bold: true }; });
  }

  async function build(only) {
    const ExcelJS = await library();
    const wb = new ExcelJS.Workbook();
    if (only === "spending") {
      spendingSheets(wb);
      notes(wb, ["How to edit this file and import it back",
        "1. Add, change or correct rows in the Spending sheet. Date and Amount are always needed.",
        "2. For a new row, leave Entry ID empty. Keep the Entry ID of old rows, so they are updated and not added again.",
        "3. Ad Place is only for rows where Spent On is Ads.",
        "4. Monthly Summary is calculated from the Spending sheet. Do not type in it.",
        "5. Save as .xlsx, then press Import Excel on the Spending page.",
        "6. Deleting a row here does not delete it in the app. Delete it on the Spending page."]);
      return wb;
    }
    const all = SE.db.invoices.slice().sort((a, b) => a.createdAt - b.createdAt);
    const money = "#,##0", date = "dd-mm-yyyy", text = "@";

    sheet(wb, "Invoices", [
      { h: "Invoice No", k: "no", w: 17, f: text }, { h: "Type", k: "type", w: 14, list: Object.values(TYPES) },
      { h: "Invoice Date", k: "date", w: 14, f: date }, { h: "Due Date", k: "due", w: 14, f: date },
      { h: "Student Name", k: "name", w: 26, f: text }, { h: "Class", k: "class", w: 11 }, { h: "Board", k: "board", w: 17 },
      { h: "Guardian", k: "guardian", w: 22, f: text }, { h: "Phone", k: "phone", w: 15, f: text }, { h: "Email", k: "email", w: 26, f: text }, { h: "Branch", k: "branch", w: 15 },
      { h: "Discount %", k: "discount", w: 12 }, { h: "Token %", k: "token", w: 10 },
      { h: "Total", k: "total", w: 12, f: money, auto: 1 }, { h: "Paid", k: "paid", w: 12, f: money, auto: 1 }, { h: "Balance", k: "balance", w: 12, f: money, auto: 1 }, { h: "Status", k: "status", w: 13, auto: 1 },
      { h: "Student ID", k: "sid", w: 18, f: text }
    ], all.map((v, i) => {
      const t = store.totals(v), r = i + 2;
      return {
        no: v.no, type: TYPES[v.type], date: toDate(v.date), due: toDate(v.due),
        name: v.student.name, class: v.student.class, board: v.student.board, guardian: v.student.guardian, phone: v.student.phone, email: v.student.email, branch: v.branch,
        discount: v.discount, token: v.tokenPercent,
        // Live formulas, so the totals follow any edit made in the other two sheets.
        total: { formula: `SUMIF('Fee Items'!A:A,A${r},'Fee Items'!E:E)-ROUND(SUMIF('Fee Items'!A:A,A${r},'Fee Items'!E:E)*L${r}/100,0)`, result: t.net },
        paid: { formula: `SUMIF(Payments!A:A,A${r},Payments!C:C)`, result: t.paid },
        balance: { formula: `MAX(0,N${r}-O${r})`, result: t.balance },
        status: { formula: `IF(P${r}=0,"Paid",IF(O${r}>0,"Part paid","Due"))`, result: !t.balance ? "Paid" : t.paid ? "Part paid" : "Due" },
        sid: v.studentId
      };
    }));

    const items = all.flatMap(v => v.items.map(r => ({ no: v.no, subject: r.subject, fee: r.fee, months: monthsText(r.months), n: r.months.length })));
    sheet(wb, "Fee Items", [
      { h: "Invoice No", k: "no", w: 17, f: text }, { h: "Subject", k: "subject", w: 22, list: SE.SUBJECTS }, { h: "Monthly Fee", k: "fee", w: 14, f: money },
      { h: "Months", k: "months", w: 46, f: text, wrap: 1 }, { h: "Amount", k: "amount", w: 13, f: money, auto: 1 }
    ], items.map((x, i) => Object.assign(x, { amount: { formula: `C${i + 2}*(LEN(D${i + 2})-LEN(SUBSTITUTE(D${i + 2},",",""))+1)`, result: x.fee * x.n } })));

    sheet(wb, "Payments", [
      { h: "Invoice No", k: "no", w: 17, f: text }, { h: "Date", k: "date", w: 14, f: date }, { h: "Amount", k: "amount", w: 13, f: money }
    ], all.flatMap(v => v.payments.map(p => ({ no: v.no, date: toDate(p.date), amount: p.amount }))));

    sheet(wb, "Students", [
      { h: "Student ID", k: "id", w: 18, f: text }, { h: "Student Name", k: "name", w: 26, f: text, auto: 1 }, { h: "Class", k: "class", w: 11, auto: 1 }, { h: "Branch", k: "branch", w: 15, auto: 1 },
      { h: "Phone", k: "phone", w: 15, f: text, auto: 1 }, { h: "Pending Dues", k: "due", w: 14, f: money, auto: 1 }, { h: "Subjects Left", k: "left", w: 44, f: text, wrap: 1 }
    ], SE.db.students.map(s => ({ id: s.id, name: s.name, class: s.class, branch: s.branch, phone: s.phone, due: store.duesOf(s).total, left: Object.entries(s.stopped).map(([k, m]) => `${k}: ${SE.fmtMonth(m)}`).join("; ") })));

    spendingSheets(wb);
    notes(wb, ["How to edit this file and import it back",
      "1. Dark brown columns can be edited. Light brown columns are calculated, or shown only for information.",
      "2. To record a payment, add a row in the Payments sheet: invoice number, date, amount.",
      "3. To add an invoice, add a row in Invoices and at least one row with the same number in Fee Items. Leave Student ID empty for a new student.",
      "4. Write months like: Oct 2026, Nov 2026, Dec 2026. For admissions, Monthly Fee here is the full fee, not the token money.",
      "5. Subjects Left stops a subject being counted as due, for example: English: Nov 2026",
      "6. Save as .xlsx, then press Import Excel on the Dashboard. The same invoice number is updated and a new number is added.",
      "7. Deleting a row here does not delete it in the app. Delete it there.",
      "8. To add spending, add a row in the Spending sheet and leave Entry ID empty."]);
    return wb;
  }

  async function save(btn, only) {
    btn.disabled = true;
    try {
      const buf = await (await build(only)).xlsx.writeBuffer();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      a.download = `edutorial-${only || "fees"}-${SE.today()}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      localStorage.setItem(only ? "se.lastSpendExport" : "se.lastExport", Date.now());
      SE.redraw();
      SE.toast("Excel file exported");
    } catch (e) { console.error(e); SE.toast("The Excel file could not be made.", true); }
    btn.disabled = false;
  }

  // ---------------- Import ----------------
  // Excel hands back numbers, dates, links, formulas or styled text; reduce each to a plain value.
  function plain(v) {
    if (v == null) return "";
    if (v instanceof Date || typeof v !== "object") return v;
    if (v.richText) return v.richText.map(t => t.text).join("");
    if ("formula" in v || "sharedFormula" in v) return plain(v.result);
    if ("text" in v) return plain(v.text);
    return "";
  }
  const str = v => v instanceof Date ? isoOf(v) : String(v == null ? "" : v).trim();
  const isoOf = d => Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
  function readDate(v) {
    if (v instanceof Date) return isoOf(v);
    const s = str(v);
    let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
    if (m) m = [0, m[1], m[2], m[3]];
    else { m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s); if (m) m = [0, m[3], m[2], m[1]]; }
    const out = m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : "";
    return SE.isDate(out) ? out : "";
  }
  function readMonth(s) {
    s = s.trim();
    if (SE.isMonth(s)) return s;
    const m = /^([a-z]{3})[a-z]*[\s-]+(\d{4}|\d{2})$/i.exec(s);
    const i = m ? Array.from({ length: 12 }, (_, k) => SE.monShort(k).toLowerCase()).indexOf(m[1].toLowerCase()) : -1;
    return i < 0 ? "" : SE.month(m[2].length === 2 ? "20" + m[2] : m[2], i);
  }
  const readMonths = v => v instanceof Date ? [isoOf(v).slice(0, 7)] : str(v).split(/[,;]/).filter(x => x.trim()).map(readMonth);

  // Rows as objects keyed by lower-case heading, so columns may be moved around.
  function rowsOf(wb, name) {
    return rowsIn(wb.worksheets.find(w => norm(w.name) === norm(name)));
  }
  function rowsIn(ws) {
    if (!ws) return null;
    const heads = [];
    ws.getRow(1).eachCell((c, i) => { heads[i] = norm(plain(c.value)); });
    const out = [];
    ws.eachRow((row, n) => {
      if (n === 1) return;
      const o = { _row: n, _typed: {} };
      let any = false;
      heads.forEach((h, i) => {
        const raw = row.getCell(i).value;
        o[h] = plain(raw);
        o._typed[h] = raw != null && !(typeof raw === "object" && ("formula" in raw || "sharedFormula" in raw));
        if (o._typed[h] && str(o[h])) any = true;
      });
      if (any) out.push(o);
    });
    return out;
  }

  // The Spending sheet, or the first sheet of someone's own list if it has Date and Amount columns.
  function spendingRows(wb) {
    const named = rowsOf(wb, "Spending");
    if (named || rowsOf(wb, "Invoices") || rowsOf(wb, "Fee Items")) return named;
    const heads = [];
    if (wb.worksheets[0]) wb.worksheets[0].getRow(1).eachCell(c => heads.push(norm(plain(c.value))));
    return heads.includes("date") && heads.includes("amount") ? rowsIn(wb.worksheets[0]) : null;
  }

  function planSpending(rows, db, bad) {
    const out = { added: 0, changed: 0, same: 0, latest: "" }, taken = new Set(), ids = new Set();
    const key = x => JSON.stringify([x.date, x.kind, x.place, x.details, x.amount]);
    const id = r => str(r["entry id"]);
    // Rows with an ID first, so a new row that looks the same as an old one is still added.
    for (const r of rows.filter(id).concat(rows.filter(x => !id(x)))) {
      const date = readDate(r.date), amount = SE.paise(SE.num(r.amount));
      if (!date) bad("Spending", r, "Date is not valid. Use day-month-year.");
      if (!(amount > 0)) bad("Spending", r, "Amount must be more than 0.");
      if (id(r) && ids.has(id(r))) bad("Spending", r, "this Entry ID is used twice. Leave it empty for a new row.");
      ids.add(id(r));
      if (!date || !(amount > 0)) continue;
      const rec = store.cleanExpense({ id: id(r) || SE.uid(), date, amount, kind: str(r["spent on"]), place: str(r["ad place"]), details: str(r.details), createdAt: Date.now() + out.added });
      const old = id(r) ? db.expenses.find(x => x.id === id(r)) : db.expenses.find(x => !taken.has(x.id) && key(x) === key(rec));
      taken.add(old ? old.id : rec.id);
      if (old && key(old) === key(rec)) { out.same++; continue; }
      if (old) { out.changed++; Object.assign(old, rec, { id: old.id, createdAt: old.createdAt }); }
      else { out.added++; db.expenses.push(rec); }
      if (date > out.latest) out.latest = date;
    }
    return out;
  }

  // Works out the result of an import without saving anything.
  function plan(wb) {
    const errors = [], bad = (sheetName, r, msg) => errors.push(`${sheetName}, row ${r._row}: ${msg}`);
    const inv = rowsOf(wb, "Invoices"), items = rowsOf(wb, "Fee Items"), pays = rowsOf(wb, "Payments") || [], studs = rowsOf(wb, "Students") || [], spent = spendingRows(wb);
    if (inv ? !items : items || !spent) return { errors: ["This file does not have the right sheets. Use a file made with Export Excel, or a list with Date and Amount columns."] };

    const db = JSON.parse(JSON.stringify(SE.db));
    const spending = planSpending(spent || [], db, bad);
    if (!inv) return { errors, added: 0, changed: 0, same: 0, spending, db };
    const byNo = new Map(db.invoices.map(v => [norm(v.no), v]));
    const inFile = new Map();
    for (const r of inv) {
      const key = norm(r["invoice no"]);
      if (!key) bad("Invoices", r, "Invoice No is empty.");
      else if (inFile.has(key)) bad("Invoices", r, `${str(r["invoice no"])} is listed twice.`);
      else inFile.set(key, { r, items: [], pays: [] });
    }
    for (const r of items) {
      const home = inFile.get(norm(r["invoice no"])), subject = SE.SUBJECTS.find(s => norm(s) === norm(r.subject)), fee = SE.num(r["monthly fee"]), months = readMonths(r.months);
      if (!home) { bad("Fee Items", r, `invoice ${str(r["invoice no"]) || "(empty)"} is not in the Invoices sheet.`); continue; }
      if (!subject) bad("Fee Items", r, `“${str(r.subject)}” is not one of the subjects.`);
      if (!(fee >= 1)) bad("Fee Items", r, "Monthly Fee is not a valid amount.");
      if (!months.length || months.includes("")) bad("Fee Items", r, "Months should look like: Oct 2026, Nov 2026");
      home.items.push({ subject, fee, months });
    }
    for (const r of pays) {
      const home = inFile.get(norm(r["invoice no"])), date = readDate(r.date), amount = SE.num(r.amount);
      if (!home) { bad("Payments", r, `invoice ${str(r["invoice no"]) || "(empty)"} is not in the Invoices sheet.`); continue; }
      if (!date) bad("Payments", r, "Date is not valid. Use day-month-year.");
      if (str(r.amount) === "" || !Number.isFinite(amount)) bad("Payments", r, "Amount is not a number.");
      home.pays.push({ date, amount });
    }

    let added = 0, changed = 0, same = 0, order = 0;
    const stamp = Date.now() - inFile.size;
    const phone = s => String(s).replace(/\D/g, "").slice(-10);
    const essence = v => JSON.stringify(Object.assign({}, v, { id: 0, createdAt: 0, student: Object.assign({}, v.student, { id: "", branch: "", stopped: {} }) }));

    for (const [key, { r, items: its, pays: ps }] of inFile) {
      const old = byNo.get(key), no = str(r["invoice no"]), t = norm(r.type);
      const date = readDate(r["invoice date"]), due = readDate(r["due date"]), name = str(r["student name"]);
      const disc = str(r["discount %"]) === "" ? 0 : SE.num(r["discount %"]), token = str(r["token %"]) === "" ? SE.db.settings.tokenPercent : SE.num(r["token %"]);
      const before = errors.length;
      if (t && !t.startsWith("admission") && !t.startsWith("month")) bad("Invoices", r, "Type must be Admission or Monthly fees.");
      if (!date) bad("Invoices", r, "Invoice Date is not valid. Use day-month-year.");
      if (!due) bad("Invoices", r, "Due Date is not valid. Use day-month-year.");
      if (date && due && due < date) bad("Invoices", r, "Due Date is before the Invoice Date.");
      if (!name) bad("Invoices", r, "Student Name is empty.");
      if (!(disc >= 0 && disc <= 100)) bad("Invoices", r, "Discount % must be from 0 to 100.");
      if (!(token >= 1 && token <= 100)) bad("Invoices", r, "Token % must be from 1 to 100.");
      if (!its.length) bad("Invoices", r, `${no} has no rows in the Fee Items sheet.`);
      if (errors.length > before || its.some(x => !x.subject || x.months.includes(""))) continue;

      const who = { name, class: str(r.class), board: str(r.board), guardian: str(r.guardian), phone: str(r.phone), email: str(r.email) };
      const sid = str(r["student id"]);
      let student = db.students.find(s => sid && s.id === sid);
      if (!student && !sid) {
        const alike = db.students.filter(s => norm(s.name) === norm(name));
        student = alike.find(s => who.phone && phone(s.phone) === phone(who.phone)) || alike.find(s => !who.phone || !s.phone);
      }
      if (!student) { student = Object.assign({ id: sid || SE.uid(), branch: "", stopped: {} }, who); db.students.push(student); }

      const rec = store.cleanInvoice({
        id: old ? old.id : SE.uid(), no, type: t.startsWith("admission") ? "admission" : "monthly", studentId: student.id, student: who, branch: str(r.branch),
        date, due, items: its, discount: disc, tokenPercent: token, payments: ps, createdAt: old ? old.createdAt : stamp + order++
      });
      // A number typed over the Paid formula counts too.
      const typed = r._typed.paid && str(r.paid) !== "" ? SE.num(r.paid) : null;
      if (typed !== null && !(typed >= 0)) { bad("Invoices", r, "Paid is not a valid amount."); continue; }
      if (typed !== null) rec.payments = store.mergePayments(rec.payments, Math.round(typed), date);
      const sum = store.totals(rec);
      if (sum.paid > sum.net) bad("Invoices", r, `${no} has ${inr(sum.paid)} paid, more than its total of ${inr(sum.net)}.`);
      if (sum.paid < 0) bad("Invoices", r, `${no} has payments below zero.`);

      // Carry over to the student's own record: everything from a new bill, only the edited boxes from an old one.
      for (const k of Object.keys(who)) if (rec.student[k] && (!old || rec.student[k] !== old.student[k])) student[k] = rec.student[k];
      if (rec.branch && (!old || rec.branch !== old.branch)) student.branch = rec.branch;

      if (!old) { added++; db.invoices.push(rec); }
      else if (essence(old) === essence(rec)) same++;
      else { changed++; db.invoices[db.invoices.indexOf(old)] = rec; }
    }

    let leftChanged = false;
    for (const r of studs) {
      const s = db.students.find(x => x.id === str(r["student id"]));
      if (!s || !("subjects left" in r)) continue;
      const stopped = {};
      for (const part of str(r["subjects left"]).split(";").filter(x => x.trim())) {
        const [a, b] = part.split(":"), subject = SE.SUBJECTS.find(x => norm(x) === norm(a)), m = readMonth(b || "");
        if (!subject || !m) bad("Students", r, "Subjects Left should look like: English: Nov 2026"); else stopped[subject] = m;
      }
      const key = o => JSON.stringify(Object.entries(o).sort());
      if (key(stopped) !== key(s.stopped)) { s.stopped = stopped; leftChanged = true; }
    }
    db.students = db.students.filter(s => db.invoices.some(v => v.studentId === s.id));

    // The same subject and month must not be billed twice for one student.
    const seen = new Map();
    for (const v of db.invoices) for (const it of v.items) for (const m of it.months) {
      const k = [v.studentId, it.subject, m].join("|");
      if (seen.has(k)) errors.push(`${v.student.name}: ${it.subject} for ${SE.fmtMonth(m)} is billed twice (${seen.get(k)} and ${v.no}).`);
      else seen.set(k, v.no);
    }
    return { errors, invoices: true, added, changed, same, leftChanged, spending, kept: SE.db.invoices.length - changed - same, db };
  }

  function apply(p) {
    try { store.replaceAll(p.db); } catch (e) { return SE.toast("The import could not be saved: " + e.message, true); }
    SE.dbError = false;
    SE.studio.sync();
    const s = p.spending, spent = s.added + s.changed;
    // Go to the month that was just imported, so the entries are on screen.
    if (spent && document.body.dataset.view === "spending") SE.spending.show(s.latest); else SE.redraw();
    SE.toast("Excel imported: " + [p.added || p.changed || !spent ? `invoices ${p.added} added, ${p.changed} updated` : "", spent ? `spending ${s.added} added, ${s.changed} updated` : ""].filter(Boolean).join("; "));
  }

  async function open(file) {
    let p;
    try {
      const ExcelJS = await library(), wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      p = plan(wb);
    } catch (e) { console.error(e); return SE.toast("That file could not be read. Choose an .xlsx file made with Export Excel.", true); }
    if (p.errors.length) {
      SE.dialog("Nothing was imported", `<p>Fix ${p.errors.length === 1 ? "this" : "these"} in the Excel file and import it again.</p><ul>${p.errors.slice(0, 10).map(e => `<li>${esc(e)}</li>`).join("")}</ul>${p.errors.length > 10 ? `<p class="hint">And ${p.errors.length - 10} more.</p>` : ""}<div class="dlg-foot"><button type="button" class="btn btn-sm" data-close>Close</button></div>`);
      return;
    }
    const s = p.spending;
    if (!p.added && !p.changed && !p.leftChanged && !s.added && !s.changed) return SE.toast("Everything in this file is already up to date");
    if (!p.changed && !p.leftChanged && !s.changed) return apply(p);
    // Existing records will be overwritten, so show the numbers first.
    const dlg = SE.dialog("Update from Excel?", `<dl class="facts" style="margin:0">${p.invoices ? `<dt>New invoices</dt><dd>${p.added}</dd><dt>Invoices to update</dt><dd>${p.changed}</dd><dt>Invoices with no change</dt><dd>${p.same}</dd><dt>Invoices not in the file (kept)</dt><dd>${p.kept}</dd>` : ""}${s.added || s.changed || !p.invoices ? `<dt>New spending entries</dt><dd>${s.added}</dd><dt>Spending entries to update</dt><dd>${s.changed}</dd>` : ""}</dl>${p.leftChanged ? "<p>Subjects marked as left will also be updated.</p>" : ""}<p class="hint">Whatever is updated will take its details from the Excel file.</p><div class="dlg-foot"><button type="button" class="btn btn-sm" data-close>Cancel</button><button type="button" class="btn btn-sm btn-gold" data-yes>Update now</button></div>`);
    dlg.querySelector("[data-yes]").onclick = () => { dlg.close(); apply(p); };
  }

  SE.excel = { build, plan, save, open };
})();
