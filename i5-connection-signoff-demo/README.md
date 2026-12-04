# I-5 Connection Sign-off

Mobile-first static web app (GitHub Pages) with a Supabase back end.

- **Signed in:** real logins (e-mail sign-in link, optional password, optional Google). Roles: crew, engineer, admin. Projects, connection records and photos live in Supabase behind row-level security. Every photo, submission and decision is stamped with the user's name, e-mail and the server time, and the PDF shows those stamps.
- **Public demo (crew view):** logged-out visitors land on the D19 / D20 snapshots. Pick a mark from the dropdown, tap a point, and use **Take a picture** (opens the phone camera; the photo saves to that point on its own). Photos stay in the visitor's browser. "Log in" is the real, stamped workflow. Engineer and admin keep the full review screens.

The public key in `js/cloud.js` is the Supabase publishable key. The database schema, rules and the admin function are kept outside this public repo.
