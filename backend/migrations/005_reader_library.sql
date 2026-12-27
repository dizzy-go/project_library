-- Historical imports have no reliable accession time. Only date new records.
alter table book add column added_at timestamptz;
alter table book alter column added_at set default now();

create table favorite (
  reader_id varchar(24) not null references reader on delete cascade,
  book_code varchar(24) not null references book on delete cascade,
  saved_at timestamptz not null default now(),
  primary key (reader_id, book_code)
);

-- A ticket is only a short-lived lookup handle for an authenticated employee.
create table pickup_ticket (
  session_id uuid primary key references sessions on delete cascade,
  code char(32) unique not null,
  expires_at timestamptz not null
);
create index pickup_ticket_expiry on pickup_ticket(expires_at);
create index reservation_recent on reservation(created_at,book_code);
