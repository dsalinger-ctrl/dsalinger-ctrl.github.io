# I-5 Connection Sign-off (clickable demo)

Mobile-first static prototype: crew photograph structural and decor connections, the engineer approves them, and the app builds a PDF report (DRAFT until every connection is approved, then FINAL).

- Demo only. Data stays in your browser (IndexedDB). Roles are a toggle, not real login.
- Open the page, tap **Load demo data**, then switch between Crew / Engineer / I-5 staff.
- Contains no real photos, contacts or project data. Project names are used as labels only.
- Edit `js/config.js` to change fields, photo slots, connection types and statuses.
- PDF built with jsPDF (bundled in `vendor/`).
- See `NEXT-STEPS.md` for the plan for the real version; `demo/` has screenshots and a sample FINAL PDF.
