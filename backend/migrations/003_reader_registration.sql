-- Contacts belong to the account, not to the public catalogue or CSV exchange.
alter table app_user
  add column phone varchar(16) unique,
  add column email varchar(254) unique,
  add constraint web_reader_contacts check (
    (phone is null and email is null) or
    (role='reader' and phone is not null and email is not null
      and email=lower(email) and phone ~ '^[+][1-9][0-9]{7,14}$')
  );
