alter table app_user drop constraint app_user_role_check;
alter table app_user add column reader_id varchar(24) unique references reader;
alter table app_user add constraint app_user_role_check check (
  role in ('admin','head','librarian','reader') and (role='reader')=(reader_id is not null)
);

create table reservation (
 id serial primary key,
 reader_id varchar(24) not null references reader,
 book_code varchar(24) not null references book,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '48 hours',
 state text not null default 'held' check(state in ('held','issued','cancelled','expired')),
 loan_id int unique references loan,
 check ((state='issued')=(loan_id is not null)),
 check(expires_at>created_at)
);
create unique index one_hold on reservation(book_code) where state='held';
create index reader_holds on reservation(reader_id, state);
create view live_hold as select * from reservation where state='held' and expires_at>statement_timestamp();

