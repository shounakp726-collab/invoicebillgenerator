// Draws the A4 receipt, and turns it into a PDF or a print-out.
(function () {
  "use strict";
  const { esc, inr } = SE;

  function seatBanner(inv, t) {
    if (inv.type !== "admission" || !t.net) return "";
    if (t.seat) {
      const rest = t.balance ? `Token money of ${inr(t.paid)} has been received.` : `The full amount of ${inr(t.net)} has been received.`;
      return `<div class="rc-seat"><svg viewBox="0 0 38 38" width="38" height="38"><circle cx="19" cy="19" r="19" fill="#1b7a38"/><path d="M11 19.500l5.500 5.500L27.500 13.500" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg><div><h2>Your seat has been confirmed</h2><p>${rest}</p></div></div>`;
    }
    return `<div class="rc-seat wait"><div><h2>Seat not confirmed yet</h2><p>Pay ${t.paid ? "another " : ""}${inr(t.token - t.paid)} to complete the ${inv.tokenPercent}% token money (${inr(t.token)}) and confirm the seat.</p></div></div>`;
  }

  // A confirmed admission is a token money receipt: paid, seat confirmed, nothing about the remaining fee.
  const paidCard = t => `<section class="rc-box"><p class="rc-label">Payment status</p><span class="rc-status good">Paid</span>
            <p class="rc-sub">${t.balance ? "Token money paid" : "Amount paid"}</p><p class="rc-due zero">${inr(t.paid)}</p>
            <p class="rc-seatline">Seat Confirmed</p></section>`;
  const dueCard = (inv, t, st, due) => `<section class="rc-box"><p class="rc-label">Payment status</p><span class="rc-status ${st.tone}">${st.badge}</span>
            <p class="rc-sub">Paid amount</p><p class="rc-paid">${inr(t.paid)}</p>
            <p class="rc-sub">Due amount</p><p class="rc-due ${due ? "" : "zero"}">${inr(due)}</p>
            <p class="rc-line ${t.net && !due ? "ok" : ""}">${statusLine(inv, t, st)}</p></section>`;

  const line = (k, v) => `<div><span>${k}</span><b>${v}</b></div>`;
  function totalsBox(inv, t) {
    const off = v => v ? line(`Discount (${inv.discount}%)`, "– " + inr(v)) : "";
    if (inv.type !== "admission") return line("Sub Total", inr(t.gross)) + off(t.discount) + line("Amount Paid", (t.paid ? "– " : "") + inr(t.paid)) + line("Total Due", inr(t.balance));
    const top = line("Token Money", inr(t.tokenGross)) + off(t.tokenDiscount);
    if (t.seat) return top + (t.paid > t.token ? line("Further Payment", inr(t.paid - t.token)) : "") + line("Total Paid", inr(t.paid));
    return top + line("Amount Paid", (t.paid ? "– " : "") + inr(t.paid)) + line("Token Due", inr(t.token - t.paid));
  }

  function note(inv, t, st) {
    const months = inv.items.flatMap(r => r.months);
    if (!months.length || !t.net) return "";
    const m = SE.fmtMonths(months, true), due = SE.fmtDate(inv.due);
    if (inv.type === "admission") {
      if (!t.balance) return `Admission fee received in full for ${m}.`;
      if (t.seat) return `Token money received for admission from ${SE.fmtMonth(months.slice().sort()[0], true)}.`;
      return `Kindly pay ${inr(t.token - t.paid)} token money by ${due} to confirm the seat.`;
    }
    if (st.key === "paid") return `Payment received for ${m}.`;
    const left = SE.fmtMonths(SE.store.byMonth(inv).filter(x => x.due).map(x => x.month), true);
    if (st.key === "overdue" && t.paid) return `${inr(t.paid)} received. The balance of ${inr(t.balance)} for ${left} was due on ${due}.`;
    if (st.key === "overdue") return `${inr(t.balance)} for ${m} was due on ${due}. Kindly pay at the earliest.`;
    if (st.key === "part") return `${inr(t.paid)} received. Kindly pay the balance of ${inr(t.balance)} for ${left} by ${due}.`;
    return `Kindly pay ${inr(t.balance)} for ${m} by ${due}.`;
  }

  // Month-wise boxes on a monthly bill that covers several months and is not fully paid.
  function monthBoxes(inv, t) {
    const list = inv.type === "monthly" && t.balance ? SE.store.byMonth(inv) : [];
    if (list.length < 2) return "";
    const chip = { paid: ["Paid", ""], part: ["Part paid", "warn"], due: ["Due", "bad"] };
    return `<div class="rc-months"><p class="rc-label">Month-wise payment</p><div>${list.map(x => `<section><b>${SE.fmtMonth(x.month)}</b><span class="rc-chip ${chip[x.state][1]}">${chip[x.state][0]}</span><p>${x.due ? inr(x.due) + " due" : inr(x.net) + " paid"}</p>${x.state === "part" ? `<small>${inr(x.paid)} paid</small>` : ""}</section>`).join("")}</div></div>`;
  }

  const statusLine = (inv, t, st) =>
    !t.net ? "Add a fee to see the amount"
      : !t.balance ? "Payment received successfully"
        : st.key === "overdue" ? `Was due on ${SE.fmtDate(inv.due)}`
          : `Payable by ${SE.fmtDate(inv.due)}`;

  SE.renderReceipt = inv => {
    const s = SE.db.settings, t = SE.store.totals(inv), st = SE.store.status(inv);
    const chip = { paid: ["Paid", ""], part: ["Part paid", "warn"], due: ["Due", "bad"] };
    const kv = (k, v) => v ? `<div class="rc-kv"><span>${k}</span><b>${esc(v)}</b></div>` : "";
    const adm = inv.type === "admission";
    const rows = inv.items.map((r, i) => {
      const c = chip[t.seat ? "paid" : SE.store.rowState(inv, r)], fee = adm ? SE.store.tokenOf(inv, r) : r.fee;
      return `<tr><td class="c">${i + 1}</td><td><b>${esc(r.subject) || "–"}</b></td><td>${esc(SE.fmtMonths(r.months)) || "–"}${c ? `<span class="rc-chip ${c[1]}">${c[0]}</span>` : ""}</td><td class="r">${inr(fee)}</td><td class="r">${inr(fee * r.months.length)}</td></tr>`;
    }).join("");
    const places = s.branches.filter(b => b.toLowerCase() !== "online");

    return `<article class="rc ${inv.items.length > 5 ? "dense" : ""}">
      <header class="rc-head">
        <div class="rc-title"><h1>${st.title}</h1><p class="rc-kicker">Personal guidance • Board-focused preparation</p></div>
        <div class="rc-brand"><div>
          <p class="rc-pre">Sougata Sir's</p><p class="rc-name">Edutorial</p>
          <p class="rc-tag">Building Stronger Concepts. Creating Better Results.</p>
          <p class="rc-branches">${places.map(esc).join("&nbsp; • &nbsp;")}</p>
          ${s.phone ? `<p class="rc-contact">Contact / WhatsApp: ${esc(s.phone)}</p>` : ""}
        </div><img src="${s.logo || SE.LOGO}" alt=""></div>
      </header>
      <div class="rc-body">
        <div class="rc-cards">
          <section class="rc-box"><p class="rc-label">Billed to</p><p class="rc-student">${esc(inv.student.name) || "Student name"}</p>
            ${kv("Class", inv.student.class)}${kv("Board", inv.student.board)}${kv("Guardian", inv.student.guardian)}${kv("Phone", inv.student.phone)}${kv("Email", inv.student.email)}</section>
          <section class="rc-box"><p class="rc-label" style="margin-bottom:8px">Invoice details</p>
            ${kv("Invoice No.", inv.no)}${kv("Invoice Date", SE.fmtDate(inv.date))}${t.seat ? "" : kv("Due Date", SE.fmtDate(inv.due))}${kv("Branch", inv.branch)}${adm ? kv("Type", "New admission") : ""}</section>
          ${t.seat ? paidCard(t) : dueCard(inv, t, st, adm ? t.token - t.paid : t.balance)}
        </div>
        ${seatBanner(inv, t)}
        <table class="rc-table"><thead><tr><th class="c">S.No</th><th>Subject</th><th>Month</th><th class="r">${adm ? "Token money" : "Monthly fee"}</th><th class="r">Amount</th></tr></thead><tbody>${rows}</tbody></table>
        ${monthBoxes(inv, t)}
        <div class="rc-lower">
          <div class="rc-words"><div class="rc-quote"><p class="rc-label">${t.seat ? "Amount paid in words" : adm ? "Token money in words" : "Invoice total in words"}</p><p>${SE.words(t.seat ? t.paid : adm ? t.token : t.net)}</p></div><p class="rc-note">${esc(note(inv, t, st))}</p></div>
          <div class="rc-totals">
            ${totalsBox(inv, t)}
          </div>
        </div>
        <footer class="rc-foot">
          <div class="rc-thanks"><h2>Thank you!</h2><p>Thank you for being a part of Sougata Sir's Edutorial.${s.phone ? ` For any queries regarding this ${/Receipt/.test(st.title) ? "receipt" : "invoice"}, call ${esc(s.phone)}.` : ""}</p></div>
          <div class="rc-sign"><p class="sig">${esc(s.signatory)}</p><p><b>${esc(s.signatory)}</b>, Founder / Authorised Signatory</p><p>Sougata Sir's Edutorial</p></div>
        </footer>
      </div>
      <div class="rc-bar"><i></i></div>
    </article>`;
  };

  const ready = root => Promise.all([document.fonts.ready, ...SE.$$("img", root).map(i => i.decode().catch(() => {}))]);

  SE.makePdf = async inv => {
    const host = document.createElement("div");
    host.style.cssText = "position:absolute;left:-9999px;top:0;width:794px";
    host.innerHTML = SE.renderReceipt(inv);
    document.body.append(host);
    try {
      await ready(host);
      const canvas = await html2canvas(host.firstElementChild, { scale: 3, backgroundColor: "#ffffff", logging: false, windowWidth: 1400 });
      const pdf = new jspdf.jsPDF({ unit: "mm", format: "a4", compress: true });
      const h = canvas.height / canvas.width * 210, k = Math.min(1, 297 / h); // always one page
      pdf.addImage(canvas.toDataURL("image/jpeg", .93), "JPEG", (210 - 210 * k) / 2, 0, 210 * k, h * k);
      pdf.setProperties({ title: `${SE.store.status(inv).title} ${inv.no}` });
      return { pdf, name: `${inv.no} ${inv.student.name}`.replace(/[^\p{L}\p{N} _-]+/gu, "-") + ".pdf" };
    } finally { host.remove(); }
  };

  SE.downloadPdf = async inv => { const { pdf, name } = await SE.makePdf(inv); pdf.save(name); };

  // Fills the print area; a bill longer than one page is shrunk to fit it.
  SE.preparePrint = inv => {
    const root = SE.$("#printRoot");
    root.innerHTML = SE.renderReceipt(inv);
    root.style.cssText = "display:block;position:absolute;left:-9999px;top:0;width:794px";
    const page = root.firstElementChild, h = page.offsetHeight;
    root.style.cssText = "";
    if (h > 1125) page.style.zoom = 1120 / h;
    return root;
  };
  SE.printReceipt = async inv => {
    await ready(SE.preparePrint(inv));
    window.print();
  };
})();
