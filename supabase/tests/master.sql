-- The master list: contacts and group members of everyone, minus the admins'
-- own numbers and the admins' contacts. Runs after rls.sql, on a clean slate.
\set ON_ERROR_STOP on
delete from auth.users;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000c1', 'cust@example.com'),
  ('00000000-0000-0000-0000-0000000000c2', 'second@example.com');
update profiles set is_admin = true where email = 'admin@example.com';
update wa_sessions set phone = '19990000000' where user_id = '00000000-0000-0000-0000-0000000000a1';

-- The admin's own contacts.
insert into saved_contacts (user_id, phone, status, saved_name) values
  ('00000000-0000-0000-0000-0000000000a1', '15550000100', 'existing', 'Admin Mum'),
  ('00000000-0000-0000-0000-0000000000a1', '15550000101', 'pending', null),
  ('00000000-0000-0000-0000-0000000000a1', '15550000102', 'failed', null);
update saved_contacts set lid = '777@lid'
  where user_id = '00000000-0000-0000-0000-0000000000a1' and phone = '15550000101';

-- The customer: contacts, and one of their contacts is also in a group.
insert into saved_contacts (user_id, phone, status, saved_name) values
  ('00000000-0000-0000-0000-0000000000c1', '15550000001', 'saved', 'Ana'),
  ('00000000-0000-0000-0000-0000000000c1', '15550000100', 'saved', 'Also admin''s mum'),
  ('00000000-0000-0000-0000-0000000000c1', '15550000002', 'pending', null),
  ('00000000-0000-0000-0000-0000000000c1', 'lid:123', 'unresolved', 'Hidden');
insert into group_members (user_id, group_jid, group_name, phone, name) values
  ('00000000-0000-0000-0000-0000000000c1', '1@g.us', 'Football', '15550000001', 'Ana'),
  ('00000000-0000-0000-0000-0000000000c1', '2@g.us', 'Family', '15550000001', 'Ana'),
  ('00000000-0000-0000-0000-0000000000c1', '1@g.us', 'Football', '15550000002', 'Ben'),
  ('00000000-0000-0000-0000-0000000000c1', '1@g.us', 'Football', '19990000000', 'The admin'),

  -- In the admin's contacts with a non-saved status: out.
  ('00000000-0000-0000-0000-0000000000c1', '1@g.us', 'Football', '15550000101', 'Pending for admin'),
  ('00000000-0000-0000-0000-0000000000c1', '1@g.us', 'Football', '15550000102', 'Failed for admin'),
  -- Group members found through the admin's own WhatsApp are kept.
  ('00000000-0000-0000-0000-0000000000a1', '3@g.us', 'Work', '15550000003', 'Cara');
insert into group_members (user_id, group_jid, group_name, phone, lid, name) values
  ('00000000-0000-0000-0000-0000000000c1', '1@g.us', 'Football', null, '555@lid', 'Hidden'),
  -- Hidden number, but the admin has this WhatsApp id in their contacts: out.
  ('00000000-0000-0000-0000-0000000000c1', '1@g.us', 'Football', null, '777@lid', 'Hidden admin contact');
-- The same person as the admin's pending contact, reached by a different
-- number format but the same WhatsApp id: out.
insert into group_members (user_id, group_jid, group_name, phone, lid, name) values
  ('00000000-0000-0000-0000-0000000000c1', '4@g.us', 'Other', '4415550000101', '777@lid', 'Same lid');

-- A second customer who knows some of the same people.
insert into saved_contacts (user_id, phone, status, saved_name) values
  ('00000000-0000-0000-0000-0000000000c2', '15550000001', 'failed', 'Ana B'),
  ('00000000-0000-0000-0000-0000000000c2', '15550000003', 'saved', 'Cara Work');
insert into group_members (user_id, group_jid, group_name, phone, lid, name) values
  ('00000000-0000-0000-0000-0000000000c2', '9@g.us', 'Book club', '15550000002', null, 'Ben'),
  ('00000000-0000-0000-0000-0000000000c2', '9@g.us', 'Book club', null, '555@lid', 'Hidden');

set role service_role;
do $$ begin
  assert (select count(*) from master_list) = (select count(distinct coalesce(phone, lid)) from master_list),
    'every number appears once';
  assert (select customer || '|' || status || '|' || source || '|' || groups from master_list where phone = '15550000001')
         = 'cust@example.com; second@example.com|failed; saved|contact, group|Family; Football',
    'known to two customers: one row listing both, statuses combined';
  assert (select customer || '|' || groups from master_list where phone = '15550000002')
         = 'cust@example.com; second@example.com|Book club; Football', 'groups combined across customers';
  assert (select name || '|' || source from master_list where phone = '15550000003') = 'Cara Work|contact, group',
    'a name a customer saved beats a group display name';
  assert (select customer from master_list where phone is null) = 'cust@example.com; second@example.com',
    'a hidden number is merged on its WhatsApp id';
  assert (select count(*) from master_list) = 4, 'Ana, Ben, Cara, and the member whose number is hidden';
  assert (select status || '|' || source || '|' || name from master_list where phone = '15550000002') = 'group member|group|Ben',
    'a pending group member is listed from the group';
  assert not exists (select 1 from master_list where phone = '19990000000'), 'the admin''s own number is left out';
  assert not exists (select 1 from master_list where phone = '15550000100'), 'a number in the admin''s contacts is left out, for everyone';
  assert not exists (select 1 from master_list where phone like 'lid:%'), 'no unresolved senders';
  assert (select status || '|' || source || '|' || name from master_list where phone is null)
         = 'group member (number hidden)|group|Hidden', 'a hidden number is still listed from its group';
  assert not exists (select 1 from master_list where phone in ('15550000101', '15550000102')),
    'anything in the admin''s contacts is left out, whatever its status';
  assert not exists (select 1 from master_list where phone = '4415550000101'), 'matched on WhatsApp id too';
  assert (select customer from master_list where phone = '15550000003') = 'admin@example.com; second@example.com';
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
do $$ begin
  begin
    perform * from master_list;
    raise exception 'a customer could read the master list';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;
\echo MASTER OK
