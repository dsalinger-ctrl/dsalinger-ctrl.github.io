# Next steps

Done: real logins (Supabase: e-mail sign-in link, optional password, optional Google), roles crew / engineer / admin, row-level security, private photo storage, server-time stamps on every photo, submission and decision (shown in the PDF).

Still open:
1. **Custom e-mail sender (SMTP).** Supabase's built-in sender only delivers to people on the Supabase team and is limited to a couple of e-mails an hour. Until a custom SMTP sender is added (Supabase dashboard > Authentication > SMTP), give people a temporary password from the Users page.
2. **Site URL.** Supabase dashboard > Authentication > URL Configuration: set Site URL to the app address so e-mailed links open the app.
3. **Google sign-in (optional).** Needs a Google Cloud OAuth client; add it under Authentication > Providers > Google. The button appears on the login screen automatically.
4. Per-project access (today every active user sees every project), the engineer-of-record assignment, offline photo queue.
