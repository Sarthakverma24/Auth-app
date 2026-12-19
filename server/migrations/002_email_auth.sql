-- One-time codes sent by email (sign-up verification now; passwordless sign-in later).
-- Only an HMAC of the code is stored, never the code itself.
create table email_codes (
    id          uuid primary key,
    email       text not null,
    purpose     text not null check (purpose in ('signup', 'login')),
    code_hash   text not null,
    attempts    int not null default 0,
    created_at  timestamptz not null default now(),
    expires_at  timestamptz not null,
    consumed_at timestamptz
);
create index email_codes_lookup on email_codes (email, purpose, created_at desc);

-- Password reset links. Only a SHA-256 of the token is stored.
create table password_resets (
    id         uuid primary key default gen_random_uuid(),
    user_id    uuid not null references users (id) on delete cascade,
    token_hash text not null unique,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null,
    used_at    timestamptz
);
create index password_resets_user on password_resets (user_id);
