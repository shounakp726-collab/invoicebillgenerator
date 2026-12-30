# Invoice Studio: Sougata Sir's Edutorial

Fee receipts, admission token money and month-wise fee tracking, in plain HTML, CSS and JavaScript.

## Open it
Double-click `index.html`. To put it online, upload this whole folder to Netlify.

Once it is online, open the address on a phone and choose **Add to Home screen**. It then opens like an app, and
works without internet after the first visit.

## Unpaid months and part payment
**How many months not paid?** fills in the months for every subject. **Part paid** takes the amount received and clears
the oldest month first. The bill, the WhatsApp message and **Collect** all show the same month-by-month split
(`store.byMonth`).

## Where the data lives
Everything is saved in the browser you use, on that device only. Clearing browser data removes it, and another
browser, device or web address starts empty. Use **Dashboard > Export Excel** regularly, and **Import Excel** to
bring the data back or move it.

Import rules: the same invoice number is updated, a new number is added, and invoices missing from the file are
kept. If anything in the file is wrong, nothing is imported and the rows to fix are listed. Settings and a custom
logo are not part of the Excel file.

There is no login: anyone using the same browser on this device can see the fees.

## Files
- `js/store.js`: saved data and all fee calculations
- `js/studio.js`: invoice form
- `js/receipt.js`: receipt, PDF and print
- `js/dashboard.js`: monthly register and invoice list
- `js/share.js`: WhatsApp messages (wording is in this file)
- `js/excel.js`: Excel export and import
- `js/core.js`: subject, class and board lists, dates, money
- `sw.js`, `manifest.webmanifest`: home-screen install and offline use. A new file must also be added to the list in `sw.js`
- `vendor/`: html2canvas, jsPDF and ExcelJS (all MIT licence)
