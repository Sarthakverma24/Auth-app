-- Demo accounts come from the FAKE SMS provider, where any code works. The database itself
-- keeps them apart from real accounts, so a bug in the app cannot merge the two:
--   * a demo account has no email, no password, and a phone stored as 'demo:+<number>'
--   * a real account can never use the 'demo:' phone prefix
-- Email and Google sign-in look accounts up by email, so they can never reach a demo account.
alter table users add constraint users_demo_isolated check (
    (is_demo
        and email is null
        and email_verified_at is null
        and password_hash is null
        and phone like 'demo:+%')
    or
    (not is_demo and (phone is null or phone not like 'demo:%'))
);
