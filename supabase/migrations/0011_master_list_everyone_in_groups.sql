-- 0011_master_list_everyone_in_groups.sql
--
-- The master list includes everyone in the group_members table, including
-- members whose number WhatsApp hides. Those have no phone, so they are listed
-- with their name, groups and WhatsApp id (new `lid` column, at the end) and
-- status 'group member (number hidden)'.
--
-- Still left out, on purpose: the admins' own numbers and anything in an
-- admin's contacts (0010), matched on number and on WhatsApp id.

create or replace view master_list
with (security_invoker = true) as
with admin_ids as (
  -- The admins' own numbers.
  select s.phone, null::text as lid
  from wa_sessions s
  join profiles p on p.id = s.user_id
  where p.is_admin and s.phone is not null
  union
  -- Anything in an admin's contacts, whatever its status: saved, existing,
  -- failed, pending, removed. Matched on the number and on WhatsApp's
  -- internal id, so the same person reached two ways is still caught.
  select c.phone, c.lid
  from saved_contacts c
  join profiles p on p.id = c.user_id
  where p.is_admin
),
contacts as (
  select
    user_id,
    phone,
    coalesce(saved_name, requested_name, push_name) as name,
    status,
    lid,
    created_at
  from saved_contacts
  -- pending: never saved (a group member waiting is listed from its group);
  -- unresolved: no real number.
  where status not in ('pending', 'unresolved')
),
groups as (
  -- Everyone in every group, including members whose number WhatsApp hides:
  -- those are keyed on their WhatsApp id and listed without a phone.
  select
    user_id,
    max(phone) as phone,
    max(name) as name,
    max(lid) as lid,
    string_agg(distinct group_name, '; ' order by group_name) as groups,
    min(seen_at) as seen_at
  from group_members
  group by user_id, coalesce(phone, lid)
)
select
  coalesce(c.user_id, g.user_id)         as user_id,
  p.email                                as customer,
  coalesce(c.name, g.name)               as name,
  coalesce(c.phone, g.phone)             as phone,
  coalesce(
    c.status,
    case when g.phone is null then 'group member (number hidden)' else 'group member' end
  )                                      as status,
  case
    when c.user_id is null then 'group'
    when g.user_id is null then 'contact'
    else 'contact, group'
  end                                    as source,
  g.groups,
  coalesce(c.created_at, g.seen_at)      as added_at,
  -- Appended: WhatsApp's internal id, the only identifier for a hidden number.
  coalesce(c.lid, g.lid)                 as lid
from contacts c
full join groups g on g.user_id = c.user_id and g.phone = c.phone
join profiles p on p.id = coalesce(c.user_id, g.user_id)
where not exists (
  select 1 from admin_ids a
  where a.phone = coalesce(c.phone, g.phone)
     or (a.lid is not null and a.lid in (c.lid, g.lid))
);

revoke all on master_list from anon, authenticated;
grant select on master_list to service_role;
