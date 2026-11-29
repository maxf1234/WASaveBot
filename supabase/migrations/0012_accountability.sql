-- 0012_accountability.sql
--
-- Two records a regulator, or a customer, may ask to see.
--
-- 1. When each customer confirmed they are responsible for the contacts they
--    collect. Customers decide what is collected from their own WhatsApp, so
--    they are the controller of that data; the service processes it for them.
--    The dashboard asks once, before the first connect.
--
-- 2. Every time an admin reads the master list, with the stated purpose. The
--    master list is only for support, safety and legal requests; this table is
--    how that is shown rather than asserted.

alter table profiles
  add column responsibility_accepted_at timestamptz;

comment on column profiles.responsibility_accepted_at is
  'When the customer confirmed they have a lawful reason to keep the contacts they collect.';

create table admin_audit (
  id          bigint generated always as identity primary key,
  -- Kept if the admin's account is deleted: the record must outlive them.
  admin_id    uuid references profiles on delete set null,
  admin_email text,
  action      text not null,
  purpose     text,
  rows        integer,
  at          timestamptz not null default now()
);

create index admin_audit_at_idx on admin_audit (at desc);

-- No policies: nobody but the worker's service role can read or write it.
alter table admin_audit enable row level security;
revoke all on admin_audit from anon, authenticated;
grant select, insert on admin_audit to service_role;
