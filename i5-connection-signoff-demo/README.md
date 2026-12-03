# I-5 Connection Sign-off

Mobile-first static web app (GitHub Pages) with a Supabase back end.

- **Signed in:** real logins (e-mail sign-in link, optional password, optional Google). Roles: crew, engineer, admin. Projects, connection records and photos live in Supabase behind row-level security. Every photo, submission and decision is stamped with the user's name, e-mail and the server time, and the PDF shows those stamps.
- **Public demo:** logged-out visitors land straight in a demo of the redrawn Desert Diamond D19 / D20 snapshots (data in `dd-local/`, published with Daniel's OK). Pins open records and photo slots; everything stays in the visitor's browser. "Log in" switches to the real, stamped workflow (live records stay in Supabase behind login).

The public key in `js/cloud.js` is the Supabase publishable key. The database schema, rules and the admin function are kept outside this public repo.
