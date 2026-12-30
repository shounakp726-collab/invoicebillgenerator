// Shared constants and helpers: money, dates, months, words, dialogs, toasts.
window.SE = window.SE || {};
(function () {
  "use strict";

  SE.SUBJECTS = ["Social Science", "English", "English Literature", "English Grammar", "History", "Geography", "Computer"];
  SE.CLASSES = Array.from({ length: 12 }, (_, i) => "Class " + (i + 1));
  SE.BOARDS = ["CBSE", "ICSE / ISC", "WBBSE / WBCHSE", "Other"];
  SE.SPEND_ON = ["Ads", "Rent", "Salary", "Books and printing", "Electricity and internet", "Travel", "Other"];
  SE.AD_PLACES = ["Facebook / Instagram", "Google", "YouTube", "WhatsApp", "Posters and banners", "Pamphlets", "Newspaper", "Other"];
  SE.MAX_ROWS = 8; // what still fits on one A4 page

  SE.phone = matchMedia("(max-width: 760px)");

  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const pad = n => String(n).padStart(2, "0");

  SE.$ = (sel, root) => (root || document).querySelector(sel);
  SE.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  SE.esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  SE.icon = (name, cls) => `<svg class="i ${cls || ""}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  SE.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  // ---- Money (whole rupees) ----
  SE.inr = n => "₹" + Math.round(n || 0).toLocaleString("en-IN");
  // Spending keeps paise, because ad bills often have them.
  SE.paise = n => Math.round((Number(n) || 0) * 100) / 100;
  SE.money = n => {
    const x = SE.paise(n), d = Number.isInteger(x) ? 0 : 2;
    return (x < 0 ? "−₹" : "₹") + Math.abs(x).toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });
  };
  SE.num = v => {
    const n = Number(String(v == null ? "" : v).replace(/[,\s₹]/g, ""));
    return Number.isFinite(n) ? n : NaN;
  };

  const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  function words(n) {
    if (n < 20) return ONES[n];
    if (n < 100) return (TENS[Math.floor(n / 10)] + " " + ONES[n % 10]).trim();
    if (n < 1000) return (ONES[Math.floor(n / 100)] + " Hundred " + words(n % 100)).trim();
    for (const [size, name] of [[1e7, "Crore"], [1e5, "Lakh"], [1e3, "Thousand"]]) {
      if (n >= size) return (words(Math.floor(n / size)) + " " + name + " " + words(n % size)).trim();
    }
    return "";
  }
  SE.words = n => {
    n = Math.round(n || 0);
    return (n ? words(n) : "Zero") + (n === 1 ? " Rupee Only" : " Rupees Only");
  };

  // ---- Dates: ISO "YYYY-MM-DD" strings, months "YYYY-MM"; both sort and compare as text ----
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  SE.today = () => iso(new Date());
  SE.thisMonth = () => SE.today().slice(0, 7);
  SE.addDays = (s, n) => {
    const [y, m, d] = s.split("-").map(Number);
    return iso(new Date(y, m - 1, d + n));
  };
  SE.isDate = s => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return false;
    return SE.addDays(s, 0) === s;
  };
  SE.isMonth = s => /^\d{4}-(0[1-9]|1[0-2])$/.test(s || "");
  SE.fmtDate = s => SE.isDate(s) ? `${s.slice(8)} ${MON[+s.slice(5, 7) - 1]} ${s.slice(0, 4)}` : "–";
  SE.month = (y, i) => `${y}-${pad(i + 1)}`;
  SE.addMonths = (m, n) => {
    const t = +m.slice(0, 4) * 12 + (+m.slice(5) - 1) + n;
    return SE.month(Math.floor(t / 12), t % 12);
  };
  SE.monShort = i => MON[i];
  SE.fmtMonth = (m, long) => `${(long ? MONTH : MON)[+m.slice(5) - 1]} ${m.slice(0, 4)}`;

  // ["2026-10","2026-11","2026-12"] -> "Oct – Dec 2026"; gaps are listed separately.
  // Which months are paid, part paid and still due. Used on the form and when collecting.
  SE.monthSplit = list => `<ul class="split">${list.map(x => `<li><span>${SE.fmtMonth(x.month)}</span><span class="tag ${{ paid: "good", part: "warn", due: "bad" }[x.state]}">${{ paid: "Paid", part: "Part paid", due: "Not paid" }[x.state]}</span><b>${x.due ? SE.inr(x.due) + " due" : SE.inr(x.net)}</b></li>`).join("")}</ul>`;
  SE.fmtMonths = (list, long) => {
    const ms = [...new Set(list)].sort();
    const runs = [];
    for (const m of ms) {
      const last = runs[runs.length - 1];
      if (last && SE.addMonths(last[1], 1) === m) last[1] = m;
      else runs.push([m, m]);
    }
    return runs.map(([a, b]) => {
      if (a === b) return SE.fmtMonth(a, long);
      const from = a.slice(0, 4) === b.slice(0, 4) ? (long ? MONTH : MON)[+a.slice(5) - 1] : SE.fmtMonth(a, long);
      return `${from} – ${SE.fmtMonth(b, long)}`;
    }).join(", ");
  };

  // A quiet line that turns into a warning when the last Excel copy is old.
  SE.backupLine = last => {
    if (!last) return `<p class="backup warn">No Excel copy yet. Export one to keep your records safe.</p>`;
    const days = Math.floor((Date.now() - last) / 864e5);
    return `<p class="backup ${days > 7 ? "warn" : ""}">Last Excel export: ${days < 1 ? "today" : days === 1 ? "yesterday" : days + " days ago"}.${days > 7 ? " Export a new copy to stay safe." : ""}</p>`;
  };

  // ---- Toasts and dialogs ----
  SE.toast = (msg, bad) => {
    const el = document.createElement("div");
    el.className = "toast" + (bad ? " bad" : "");
    el.textContent = msg;
    SE.$("#toasts").replaceChildren(el);
    setTimeout(() => el.remove(), bad ? 6000 : 3500);
  };

  SE.dialog = (title, body) => {
    const dlg = SE.$("#dlg");
    dlg.innerHTML = `<div class="dlg-head"><h2 id="dlgTitle">${SE.esc(title)}</h2><button type="button" class="nav-btn" data-close aria-label="Close">${SE.icon("x")}</button></div><div class="dlg-body">${body}</div>`;
    dlg.setAttribute("aria-labelledby", "dlgTitle");
    dlg.oninput = null;
    dlg.onclick = e => {
      if (e.target === dlg || e.target.closest("[data-close]")) dlg.close();
    };
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    return dlg;
  };
  SE.closeDialog = () => SE.$("#dlg").close();

  SE.confirm = (title, text, action, onYes) => {
    const dlg = SE.dialog(title, `<p>${SE.esc(text)}</p><div class="dlg-foot"><button type="button" class="btn btn-sm" data-close>Cancel</button><button type="button" class="btn btn-sm btn-red" data-yes>${SE.esc(action)}</button></div>`);
    SE.$("[data-yes]", dlg).onclick = () => { dlg.close(); onYes(); };
  };
})();
