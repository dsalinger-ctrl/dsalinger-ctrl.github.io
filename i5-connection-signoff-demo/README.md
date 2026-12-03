# I-5 Connection Sign-off

Mobile-first static web app (GitHub Pages) with a Supabase back end.

- **Signed in:** real logins (e-mail sign-in link, optional password, optional Google). Roles: crew, engineer, admin. Projects, connection records and photos live in Supabase behind row-level security. Every photo, submission and decision is stamped with the user's name, e-mail and the server time, and the PDF shows those stamps.
- **Demo:** the login screen has a "Try the demo" button. Demo data is sample data only and stays in the visitor's browser.

The public key in `js/cloud.js` is the Supabase publishable key. The database schema, rules and the admin function are kept outside this public repo.
