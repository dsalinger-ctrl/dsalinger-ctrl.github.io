# Connection Sign-off: plan for the real version

The demo is a static page with no backend. Everything lives in one browser (IndexedDB), and roles are a toggle. The real version needs these pieces.

1. **Shared cloud storage (Supabase).** Postgres tables for projects, connections, revisions, photos, comments, history and sign-offs, matching the demo's record shapes. Photos go in a private Storage bucket with signed URLs. Keep the client-side compression and EXIF capture, and keep the revision rows append-only so history can't be edited.
2. **Real logins and roles.** Supabase Auth with three roles: crew, engineer and I-5 staff. Row-level security enforces the rules the demo only shows in the UI. Only the engineer of record assigned to a project can approve. Crew can edit only open records. Approved records are locked, and an edit writes a voiding event. Staff can only post advisory comments or flags. Add an optional second sign-in for outside engineers (Exeltech/Bowman, TKDA, AHBL, SE Consultants) limited to their own projects.
3. **Email notifications.** Notify the engineer when a connection is submitted or resubmitted, notify the crew lead on Approved as Noted, Revise & Resubmit or Rejected, and send a weekly open-items digest. A Supabase Edge Function plus an email service, with the message content reviewed before launch.
4. **Procore upload.** On FINAL, push the report PDF to the project's Procore Documents (or the Observations / Inspections tool if the team prefers) through the Procore API with a service account. Generate the PDF on the server for FINAL so it can't be altered in the browser.
5. **Offline-first field use.** Queue photos in IndexedDB and sync when the signal returns (service worker + background sync).
6. **Fields.** Confirm the field list with the engineer. It is one config file (`js/config.js`), so adding fields, photo slots or connection types is a small change. Also decide the PE-stamp rules and the report revision numbering.
7. **Hardening.** Audit log export, backups, retention policy, and an engineer-signed hash of each FINAL PDF.

Open question for Daniel: should Revizto issue links be pulled in automatically, or stay a pasted link?
