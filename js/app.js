// Page switching, Settings and Help.
(function () {
  "use strict";
  const { $, $$, esc } = SE;

  // ---- Pages ----
  // #/new = form, #/bill = the finished bill (its own screen on phones), #/dashboard, #/spending
  const TITLES = { dashboard: "Dashboard", spending: "Spending" };
  SE.redraw = () => { const v = document.body.dataset.view; if (v === "studio") SE.studio.sync(); else SE[v].draw(); };
  let shown = "";
  function route() {
    const page = location.hash.startsWith("#/dashboard") ? "dashboard" : location.hash.startsWith("#/spending") ? "spending" : "studio";
    const moved = shown !== page;
    shown = page;
    document.body.dataset.view = page;
    document.body.classList.toggle("show-bill", location.hash === "#/bill");
    for (const [id, nav] of [["studio", "#navNew"], ["dashboard", "#navDash"], ["spending", "#navSpend"]]) {
      $("#" + id).hidden = page !== id;
      $(nav).toggleAttribute("aria-current", page === id);
    }
    if (page !== "studio") { SE[page].draw(); $("#crumb").textContent = TITLES[page]; }
    else if (moved) SE.studio.sync();
    else SE.studio.fit();
    document.title = (page === "studio" ? "Invoice Studio" : TITLES[page]) + " | Sougata Sir's Edutorial";
    if (moved || SE.phone.matches) scrollTo(0, 0);
  }
  const go = hash => { if (location.hash === hash) route(); else location.hash = hash; };
  function logos() { $$("[data-logo]").forEach(i => { i.src = SE.db.settings.logo || SE.LOGO; }); }

  SE.openInvoice = id => { SE.studio.show(SE.store.invoice(id)); go("#/bill"); };
  SE.newFor = (id, month) => { SE.studio.forStudent(id, month); go("#/new"); };

  window.addEventListener("hashchange", route);
  $("#navNew").addEventListener("click", e => { e.preventDefault(); SE.studio.fresh(); go("#/new"); });
  // Keep a second open tab in step.
  window.addEventListener("storage", e => {
    if (e.key !== SE.store.KEY && e.key !== SE.store.SPEND) return;
    SE.store.reload();
    SE.redraw();
  });

  // ---- Help ----
  $("#btnHelp").onclick = () => {
    const p = SE.db.settings.tokenPercent;
    SE.dialog("Help", `<h3>New admission</h3><ul><li>Choose New Admission, add the subjects and enter the token money, which is ${p}% of the monthly fee.</li><li>The bill says Paid and “Your seat has been confirmed”. The remaining fee is not printed; it stays on your Dashboard.</li><li>When the rest is paid, open Dashboard, then Invoices, and press Collect.</li></ul>
      <h3>Monthly fees</h3><ul><li>Choose Monthly Fees and start typing a student's name to pick them.</li><li>Press the Month box to choose one or more months. Months already billed are marked.</li><li>The Dashboard shows every student's year. Click a month marked Due to collect it.</li></ul>
      <h3>Unpaid months and part payment</h3><ul><li>Set “How many months not paid?” and the months are filled in for every subject. Tap a Month box to change them yourself.</li><li>If only some money was given, press Part paid and type the amount. It clears the oldest month first.</li><li>For later payments, open Dashboard, then Invoices, and press Collect. Choose the months being paid, or type a part payment.</li></ul>
      <h3>WhatsApp</h3><ul><li>Generate a bill for an unpaid month and a message opens, ready for the parent. Read it, then press Open WhatsApp and Send.</li><li>Remind on the Dashboard lists every unpaid month of that student in one message.</li><li>Messages go from the WhatsApp account open on your phone or computer.</li></ul>
      <h3>Spending</h3><ul><li>Open Spending and press Add spending to record money spent on ads, rent, salary or anything else.</li><li>The top line shows fees received, money spent and what is left. Full year shows it month by month.</li><li>Export Excel there saves only the spending. Change it or add rows, then import it back.</li></ul>
      <h3>Excel</h3><ul><li>Export Excel on the Dashboard saves every invoice, fee, payment and spending entry in one file.</li><li>Import Excel updates invoices with the same number and adds new ones. Anything missing from the file is kept.</li><li>Records are stored only in this browser, so export regularly and before clearing browser data.</li></ul>`);
  };

  // ---- Settings ----
  $("#btnSettings").onclick = () => {
    const s = SE.db.settings;
    let logo = s.logo;
    const box = (id, label, val, extra) => `<div class="field"><label for="${id}">${label}</label><input class="input" id="${id}" value="${esc(val)}" ${extra || ""}></div>`;
    const dlg = SE.dialog("Settings", `<form novalidate class="grid2">
        ${box("sPhone", "Contact number", s.phone, 'type="tel"')}${box("sSign", "Signatory", s.signatory)}
        <div class="field span2"><label for="sBranch">Branches <span class="opt">(separate with commas)</span></label><input class="input" id="sBranch" value="${esc(s.branches.join(", "))}"></div>
        ${box("sPrefix", "Invoice prefix", s.prefix)}${box("sStart", "First invoice number", s.startNo, 'inputmode="numeric"')}
        ${box("sFee", "Usual monthly fee (₹)", s.defaultFee || "", 'inputmode="numeric"')}${box("sDue", "Days until due", s.dueDays, 'inputmode="numeric"')}
        ${box("sToken", "Admission token money (%)", s.tokenPercent, 'inputmode="numeric"')}
        <div class="field span2"><label>Logo</label><div class="logo-row"><img id="sLogoImg" src="${s.logo || SE.LOGO}" alt="Current logo" width="64" height="66"><button type="button" class="btn btn-sm" id="sLogoPick">Choose image</button><button type="button" class="link-btn" id="sLogoReset">Use the built-in logo</button><input type="file" id="sLogoFile" accept="image/png,image/jpeg,image/webp" hidden></div></div>
        <p class="error span2" id="sErr" role="alert"></p>
        <div class="dlg-foot span2"><button type="button" class="btn btn-sm" data-close>Cancel</button><button class="btn btn-sm btn-gold">Save settings</button></div></form>`);

    $("#sLogoPick").onclick = () => $("#sLogoFile").click();
    $("#sLogoReset").onclick = () => { logo = ""; $("#sLogoImg").src = SE.LOGO; };
    $("#sLogoFile").onchange = async e => {
      try {
        const bmp = await createImageBitmap(e.target.files[0]);
        const k = Math.min(1, 500 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
        c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
        logo = c.toDataURL("image/png");
        $("#sLogoImg").src = logo;
      } catch (x) { $("#sErr").textContent = "That image could not be read. Choose a PNG, JPG or WebP file."; }
    };
    $("form", dlg).onsubmit = e => {
      e.preventDefault();
      const n = id => SE.num($(id).value || 0), token = n("#sToken"), due = n("#sDue"), start = n("#sStart"), fee = n("#sFee");
      const branches = $("#sBranch").value.split(",").map(b => b.trim()).filter(Boolean);
      const err = !branches.length ? "Enter at least one branch."
        : !$("#sPrefix").value.trim() ? "Enter an invoice prefix."
          : !(start >= 1) ? "First invoice number must be 1 or more."
            : !(fee >= 0) ? "Check the usual monthly fee."
              : !(due >= 0 && due <= 90) ? "Days until due must be from 0 to 90."
                : !(token >= 1 && token <= 100) ? "Token money must be from 1 to 100%." : "";
      $("#sErr").textContent = err;
      if (err) return;
      try { SE.store.saveSettings({ phone: $("#sPhone").value, signatory: $("#sSign").value, branches, prefix: $("#sPrefix").value, startNo: start, defaultFee: fee, dueDays: due, tokenPercent: token, logo }); }
      catch (x) { $("#sErr").textContent = "Settings could not be saved. The logo image may be too large."; return; }
      dlg.close(); logos(); shown = ""; route(); SE.toast("Settings saved");
    };
  };

  logos();
  if (location.hash === "#/bill") history.replaceState(null, "", "#/new");
  route();
  // Online copies can be installed on the home screen and opened without internet.
  if (location.protocol.startsWith("http")) {
    document.head.insertAdjacentHTML("beforeend", '<link rel="manifest" href="manifest.webmanifest">');
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  if (SE.dbError) SE.toast("Saved data could not be read. Import your last Excel file from the Dashboard.", true);
})();
