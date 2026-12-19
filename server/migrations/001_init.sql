-- Users. A user is identified by a verified email and/or (demo only) a phone number.
create table users (
    id                   uuid primary key default gen_random_uuid(),
    email                text unique,
    email_verified_at    timestamptz,
    password_hash        text,
    phone                text unique,
    phone_verified_at    timestamptz,
    -- Accounts made through the fake SMS provider. They never link to real accounts.
    is_demo              boolean not null default false,
    name                 text,
    avatar_key           text,
    role                 text not null default 'CREATOR' check (role in ('CREATOR', 'ADMIN')),
    status               text not null default 'active' check (status in ('active', 'disabled')),
    profile_completed_at timestamptz,
    created_at           timestamptz not null default now(),
    last_login_at        timestamptz,
    constraint users_has_identifier check (email is not null or phone is not null),
    constraint users_email_lowercase check (email is null or email = lower(email))
);

-- "Sign in with Google" (and later other providers) links to a user by the provider's stable subject id.
create table auth_identities (
    provider   text not null,
    subject    text not null,
    user_id    uuid not null references users (id) on delete cascade,
    email      text,
    created_at timestamptz not null default now(),
    primary key (provider, subject)
);
create index auth_identities_user on auth_identities (user_id);

-- Server-side sessions. Only a SHA-256 of the cookie value is stored, so a database leak
-- does not hand out working sessions.
create table sessions (
    id           uuid primary key default gen_random_uuid(),
    token_hash   text not null unique,
    user_id      uuid not null references users (id) on delete cascade,
    created_at   timestamptz not null default now(),
    last_seen_at timestamptz not null default now(),
    expires_at   timestamptz not null,
    ip           text,
    user_agent   text
);
create index sessions_user on sessions (user_id);

create table creator_sites (
    user_id    uuid primary key references users (id) on delete cascade,
    slug       text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
    accent     text not null default '#5b3df5' check (accent ~ '^#[0-9a-f]{6}$'),
    theme      text not null default 'light' check (theme in ('light', 'dark')),
    layout     text not null default 'classic' check (layout in ('classic', 'grid')),
    updated_at timestamptz not null default now()
);

create table audit_log (
    id         bigserial primary key,
    at         timestamptz not null default now(),
    user_id    uuid,
    event      text not null,
    ip         text,
    user_agent text,
    detail     jsonb
);
create index audit_log_user on audit_log (user_id, at);
