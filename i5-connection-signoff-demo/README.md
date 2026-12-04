# I-5 Connection Sign-off

Mobile-first static web app (GitHub Pages) with a Supabase back end.

- **Signed in:** real logins (e-mail sign-in link, optional password, optional Google). Roles: crew, engineer, admin. Projects, connection records and photos live in Supabase behind row-level security. Every photo, submission and decision is stamped with the user's name, e-mail and the server time, and the PDF shows those stamps.
- **Crew view (phone-native):** full-screen plan with pinch / pan / double-tap zoom, big numbered **photo stops** (nearby holes share one pin; one photo marks the whole stop done), one huge **Take a picture** button (opens the rear camera, saves on its own, flashes a check and jumps to the next stop), a mark dropdown and an `x / y` progress counter that counts stops. Logged-out visitors get the same view as a public demo (photos stay on the phone); logging in saves to the project with name and server time. Engineer and admin keep the full review screens. Design notes: `DESIGN-RESEARCH.md`.

The public key in `js/cloud.js` is the Supabase publishable key. The database schema, rules and the admin function are kept outside this public repo.

See `AGENTS.md` for the repo layout, how to test, and how the live site is deployed.
The public demo is at https://dsalinger-ctrl.github.io/i5-connection-signoff-demo/.
