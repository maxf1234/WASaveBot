-- 0009_master_list.sql
--
-- The master list: every person known through any customer, in one place.
--
--   - every saved contact (saved, existing, failed, removed) of every customer
--   - every member of every customer's groups whose number WhatsApp shows
--
-- One row per person per customer. Somebody who is both a contact and a group
-- member of the same customer is one row, with their groups listed.
--
-- Left out entirely:
--   - the admins' own phone numbers
--   - any number in an admin's contacts (saved or existing)
-- Admins are the operator, and their address book is not customer data.
--
-- Who is an admin lives in the worker's ADMIN_EMAILS. The worker copies it
-- into profiles.is_admin on every maintenance tick, so this view can apply it.
--
-- Same security as admin_overview: security_invoker so RLS still applies,
-- and only service_role may read it. Customers cannot see it.

alter table profiles
  add column is_admin boolean not null default false;

comment on column profiles.is_admin is
  'Mirrors the worker''s ADMIN_EMAILS. Written by the worker only.';

create view master_list
with (security_invoker = true) as
with admin_numbers as (
  select s.phone
  from wa_sessions s
  join profiles p on p.id = s.user_id
  where p.is_admin and s.phone is not null
  union
  select c.phone
  from saved_contacts c
  join profiles p on p.id = c.user_id
  where p.is_admin and c.status in ('saved', 'existing')
),
contacts as (
  select
    user_id,
    phone,
    coalesce(saved_name, requested_name, push_name) as name,
    status,
    created_at
  from saved_contacts
  -- pending: never saved (a group member waiting is listed from its group);
  -- unresolved: no real number.
  where status not in ('pending', 'unresolved')
),
groups as (
  select
    user_id,
    phone,
    max(name) as name,
    string_agg(distinct group_name, '; ' order by group_name) as groups,
    min(seen_at) as seen_at
  from group_members
  where phone is not null
  group by user_id, phone
)
select
  coalesce(c.user_id, g.user_id)         as user_id,
  p.email                                as customer,
  coalesce(c.name, g.name)               as name,
  coalesce(c.phone, g.phone)             as phone,
  coalesce(c.status, 'group member')     as status,
  case
    when c.phone is null then 'group'
    when g.phone is null then 'contact'
    else 'contact, group'
  end                                    as source,
  g.groups,
  coalesce(c.created_at, g.seen_at)      as added_at
from contacts c
full join groups g on g.user_id = c.user_id and g.phone = c.phone
join profiles p on p.id = coalesce(c.user_id, g.user_id)
where not exists (
  select 1 from admin_numbers a where a.phone = coalesce(c.phone, g.phone)
);

comment on view master_list is
  'Every contact and group member of every customer, minus the admins'' '
  'numbers and contacts. service_role only.';

revoke all on master_list from anon, authenticated;
grant select on master_list to service_role;
