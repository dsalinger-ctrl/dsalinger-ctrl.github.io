# I-5 Connection Sign-off (clickable demo)

Mobile-first static prototype: crew photograph structural and decor connections, the engineer approves them, and the app builds a PDF report (DRAFT until every connection is approved, then FINAL).

- Demo only. Data stays in your browser (IndexedDB). Roles are a toggle, not real login.
- Open the page, tap **Load demo data** for sample records, then switch between Crew / Engineer / I-5 staff.
- When the optional D19 / D20 data is present, **Load Desert Diamond D19 / D20** shows a snapshot of each mark with numbered inspection pins. Tapping a pin opens that connection so you can take or upload photos. The snapshots are redrawn plans with pin locations and callouts from the engineer's drawings; the original sheets are not included.
- Edit `js/config.js` to change fields, photo slots, connection types and statuses.
- PDF built with jsPDF (bundled in `vendor/`).
- See `NEXT-STEPS.md` for the plan for the real version; `demo/` has screenshots and a sample FINAL PDF.
