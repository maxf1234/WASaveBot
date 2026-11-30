-- 0013_master_list_unique_numbers.sql
--
-- Each number appears once in the master list.
--
-- Until now the list had one row per person *per customer*, so somebody in
-- two customers' contacts or groups appeared twice. Now they are one row:
--
--   customer  every customer who has them, '; '-separated
--   name      a name a customer saved, else their group display name
--   status    every status they have, combined (e.g. "group member; saved")
--   source    contact, group, or both, across all customers
--   groups    every group they are in, across all customers
--   added_at  the first time any customer had them
--
-- Members whose number WhatsApp hides are merged on their WhatsApp id.
-- The admin exclusions (0010) are unchanged. Same column names and order, so
-- the worker and anything else reading the view keep working.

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
),
-- One row per person per customer, as before 0013.
per_customer as (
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
  )
),
-- Every group a person is in, across all customers.
person_groups as (
  select coalesce(phone, lid) as person, string_agg(distinct group_name, '; ' order by group_name) as groups
  from group_members
  where group_name is not null
  group by coalesce(phone, lid)
)
-- One row per person: each number appears once. Somebody known to several
-- customers lists all of them; their name prefers one a customer saved over
-- a group display name; status and source combine.
select
  (array_agg(pc.user_id order by pc.added_at nulls last))[1]                as user_id,
  string_agg(distinct pc.customer, '; ' order by pc.customer)                as customer,
  (array_agg(pc.name order by (pc.source = 'group'), pc.added_at nulls last)
     filter (where pc.name is not null))[1]                                  as name,
  max(pc.phone)                                                              as phone,
  string_agg(distinct pc.status, '; ' order by pc.status)                    as status,
  case
    when bool_or(pc.source <> 'group') and bool_or(pc.source <> 'contact') then 'contact, group'
    when bool_or(pc.source <> 'group') then 'contact'
    else 'group'
  end                                                                        as source,
  max(pg.groups)                                                             as groups,
  min(pc.added_at)                                                           as added_at,
  max(pc.lid)                                                                as lid
from per_customer pc
left join person_groups pg on pg.person = coalesce(pc.phone, pc.lid)
group by coalesce(pc.phone, pc.lid);

revoke all on master_list from anon, authenticated;
grant select on master_list to service_role;
