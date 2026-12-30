// Ready-made WhatsApp messages (wa.me links) for bills and unpaid months.
(function () {
  "use strict";
  const { $, esc, inr } = SE;
  const store = SE.store;

  const mobile = p => { const n = String(p || "").replace(/\D/g, "").slice(-10); return /^[6-9]\d{9}$/.test(n) ? n : ""; };
  const link = (phone, text) => `https://wa.me/${mobile(phone) ? "91" + mobile(phone) : ""}?text=${encodeURIComponent(text)}`;

  const hello = s => `Dear ${s.guardian || "Parent"},`;
  function sign() {
    const s = SE.db.settings, n = mobile(s.phone);
    return ["", "Thank you,", s.signatory, "*Sougata Sir's Edutorial*", n ? `WhatsApp: https://wa.me/91${n}` : s.phone ? `Contact: ${s.phone}` : ""].filter((x, i) => !i || x).join("\n");
  }
  const who = s => `*${s.name}*${s.class ? ` (${s.class})` : ""}`;
  const subjects = inv => [...new Set(inv.items.map(r => r.subject))].join(", ");

  function billText(inv) {
    const t = store.totals(inv), st = store.status(inv), s = inv.student;
    const months = SE.fmtMonths(inv.items.flatMap(r => r.months)), lines = [hello(s), ""];
    if (inv.type === "admission") {
      if (t.seat) lines.push(`We have received ${inr(t.paid)} ${t.balance ? "as token money " : ""}for ${who(s)}.`, "✅ *Your seat has been confirmed.*", "", `Subjects: ${subjects(inv)}`, `Receipt No: ${inv.no}`, `Date: ${SE.fmtDate(inv.date)}`);
      else lines.push(`Please pay ${inr(t.token - t.paid)} token money by ${SE.fmtDate(inv.due)} to confirm the seat of ${who(s)}.`, "", `Subjects: ${subjects(inv)}`, `Invoice No: ${inv.no}`);
    } else if (!t.balance) {
      lines.push(`We have received the tuition fee for ${who(s)}.`, "", `Month: ${months}`, `Subjects: ${subjects(inv)}`, `Amount paid: *${inr(t.paid)}*`, `Receipt No: ${inv.no}`, `Date: ${SE.fmtDate(inv.date)}`);
    } else {
      const split = store.byMonth(inv);
      lines.push(`The tuition fee for ${who(s)} is ${split.length < 2 && t.paid ? "partly paid" : "unpaid"} for *${SE.fmtMonths(split.filter(x => x.due).map(x => x.month))}*.`, "");
      if (split.length > 1) lines.push(...split.map(x => `• ${SE.fmtMonth(x.month, true)}: ${!x.due ? "Paid" : x.paid ? `${inr(x.paid)} paid, ${inr(x.due)} due` : `${inr(x.due)} due`}`), "");
      lines.push(`Subjects: ${subjects(inv)}`);
      if (t.paid) lines.push(`Paid: ${inr(t.paid)} of ${inr(t.net)}`);
      lines.push(`Amount due: *${inr(t.balance)}*`, `${st.key === "overdue" ? "Was due on" : "Due date"}: ${SE.fmtDate(inv.due)}`, `Invoice No: ${inv.no}`, "", st.key === "overdue" ? "Kindly pay at the earliest." : "Kindly pay by the due date.");
    }
    return lines.concat(sign()).join("\n");
  }

  function dueText(student) {
    const list = store.duesByMonth(student), total = list.reduce((s, x) => s + x.amount, 0);
    return [hello(student), "", `This is a gentle reminder that the tuition fee for ${who(student)} is unpaid for:`, "", ...list.map(x => `• ${SE.fmtMonth(x.month, true)}: ${inr(x.amount)}`), "", `Total due: *${inr(total)}*`, "", "Kindly pay at the earliest. Please ignore this message if you have already paid."].concat(sign()).join("\n");
  }

  // Shows the message first, so it can be read and changed before WhatsApp opens. Nothing is sent from here.
  function open(title, phone, text, inv) {
    const known = mobile(phone);
    const files = inv && navigator.canShare && navigator.canShare({ files: [new File(["x"], "x.pdf", { type: "application/pdf" })] });
    const dlg = SE.dialog(title, `<div class="field"><label for="wPhone">Parent's WhatsApp number</label><input class="input" id="wPhone" type="tel" inputmode="tel" placeholder="10-digit number" value="${esc(known || phone || "")}"><p class="hint" id="wHint"></p></div>
      <div class="field"><label for="wText">Message</label><textarea class="input" id="wText" rows="11">${esc(text)}</textarea></div>
      <div class="dlg-foot">${inv ? `<button type="button" class="btn btn-sm" id="wPdf">${SE.icon("dl")}<span>${files ? "Share PDF" : "Download PDF"}</span></button>` : ""}<a class="btn btn-sm btn-wa" id="wGo" target="_blank" rel="noopener">${SE.icon("wa")}Open WhatsApp</a></div>`);
    const sync = () => {
      const p = $("#wPhone").value;
      $("#wGo").href = link(p, $("#wText").value);
      $("#wHint").textContent = mobile(p) ? "" : p.trim() ? "This is not a 10-digit mobile number. WhatsApp will ask you to pick a contact." : "No number saved. WhatsApp will ask you to pick a contact.";
    };
    dlg.oninput = sync;
    sync();
    if (!inv) return;
    const b = $("#wPdf"), label = $("span", b);
    if (!files) {
      b.onclick = async () => {
        b.disabled = true;
        try { await SE.downloadPdf(inv); SE.toast("PDF downloaded. Attach it in the WhatsApp chat."); } catch (e) { SE.toast("The PDF could not be made.", true); }
        b.disabled = false;
      };
      return;
    }
    // Phones allow sharing only straight after a tap, so the PDF is made ready beforehand.
    b.disabled = true; label.textContent = "Preparing PDF…";
    SE.makePdf(inv).then(({ pdf, name }) => {
      const file = new File([pdf.output("blob")], name, { type: "application/pdf" });
      b.disabled = false; label.textContent = "Share PDF";
      b.onclick = () => navigator.share({ files: [file], title: name }).catch(e => { if (e.name !== "AbortError") SE.toast("The PDF could not be shared.", true); });
    }, () => { label.textContent = "PDF not available"; });
  }

  SE.share = {
    bill(inv) { open(store.totals(inv).balance && inv.type !== "admission" ? "Send unpaid fee message" : "Send on WhatsApp", inv.student.phone || (store.student(inv.studentId) || {}).phone, billText(inv), inv); },
    remind(id) { const s = store.student(id); open(`Remind ${s.name}`, s.phone, dueText(s)); },
    billText, dueText, link
  };
})();
