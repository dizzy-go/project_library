-- One entry per edition, independent of the copy taken home.
create view edition_copy as
 select book_code, min(book_code) over(partition by title,author,year,udk) as edition
 from book where status<>'written_off';
create table reading_profile (
 reader_id varchar(24) primary key references reader on delete cascade,
 avatar smallint not null default 0 check(avatar between 0 and 5),
 goal int not null default 12 check(goal between 1 and 365)
);
create table bookshelf (
 reader_id varchar(24) references reader on delete cascade,
 book_code varchar(24) references book on delete cascade,
 shelf text check(shelf in ('want','reading','done')),
 progress int not null check(progress between 0 and 100),
 changed_at timestamptz not null default now(), primary key(reader_id,book_code)
);
create table book_review (
 reader_id varchar(24) references reader on delete cascade,
 book_code varchar(24) references book on delete cascade,
 stars smallint not null check(stars between 1 and 5),
 body varchar(1000) not null, changed_at timestamptz not null default now(),
 primary key(reader_id,book_code)
);
create index book_review_recent on book_review(book_code,changed_at desc);
create table waiting (
 id serial primary key, reader_id varchar(24) not null references reader on delete cascade,
 book_code varchar(24) not null references book on delete cascade,
 joined_at timestamptz not null default now(),
 unique(reader_id,book_code)
);
create index waiting_line on waiting(book_code,id);
alter table loan add column renewed boolean not null default false;
create table bot_link (
 reader_id varchar(24) primary key references reader on delete cascade,
 chat_id bigint unique, link_code text unique, expires_at timestamptz,
 linked_at timestamptz
);
create table bot_delivery (
 reader_id varchar(24) references bot_link on delete cascade,
 event text, sent_at timestamptz default now(), primary key(reader_id,event)
);
