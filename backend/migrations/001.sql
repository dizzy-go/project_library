create table app_user(user_id serial primary key,login varchar(64) unique not null,full_name varchar(150) not null,role text not null check(role in ('admin','head','librarian')),password_hash text not null,is_active boolean not null default true);
create table sessions(id uuid primary key,user_id int references app_user not null,last_seen timestamptz not null default now());
create table audit(id serial primary key,user_id int references app_user,at timestamptz default now(),action text,object text,result text);
create table policy_setting(setting_id int primary key check(setting_id=1),loan_days int not null default 14 check(loan_days between 1 and 90),max_active_loans int not null default 5 check(max_active_loans between 1 and 20),updated_at timestamptz default now(),updated_by int references app_user);
insert into policy_setting(setting_id) values(1);
create table import_batch(batch_id serial primary key,file_name text,entity_type text,uploaded_by int references app_user,uploaded_at timestamptz default now(),rows_total int,rows_ok int,rows_failed int,rows_skipped int,status text,note text);
create table import_error(id serial primary key,batch_id int references import_batch,line int,field text,reason text,hint text);
create table book(book_code varchar(24) primary key,title varchar(150) not null,author varchar(150) not null,year int not null,udk varchar(32) not null,inventory_no varchar(64) unique,status text not null default 'available' check(status in ('available','on_loan','written_off')),demo boolean default false not null,check(year between 1900 and 2100 or demo and year between 1000 and 1899));
create table reader(reader_id varchar(24) primary key,fio varchar(150) not null,group_name varchar(150) not null,faculty varchar(150),registered_at date,status text not null default 'active' check(status in ('active','blocked')));
create table loan(loan_id serial primary key,external_loan_id varchar(24) not null unique,reader_id varchar(24) not null references reader,book_code varchar(24) not null references book,issue_date timestamp(0) not null,due_date timestamp(0) not null,return_date timestamp(0),issued_by int references app_user,status text not null check(status in ('active','overdue','returned')),actual_days int generated always as (case when return_date is not null then greatest(0,return_date::date-due_date::date) end) stored,check(issue_date::date<=due_date::date and return_date>=issue_date),check((status='returned')=(return_date is not null)),unique(reader_id,book_code,issue_date));
create unique index one_open on loan(book_code) where return_date is null;
create index loan_book on loan(book_code,issue_date);
create index loan_issue on loan(issue_date);
create index loan_open on loan(due_date) where return_date is null;
create index readers_group on reader(group_name);
create index author_udk on book(author,udk);
create index batch_errors on import_error(batch_id);
create table loan_status_history(history_id serial primary key,loan_id int not null references loan,old_status text,new_status text not null,changed_at timestamptz default now(),changed_by int references app_user,comment text);
create index loan_history on loan_status_history(loan_id);
create function track() returns trigger language plpgsql as $$
begin
 if tg_op='UPDATE' and old.status='returned' then raise exception 'closed'; end if;
 if old.status is distinct from new.status then
 insert into loan_status_history(loan_id,old_status,new_status,changed_by,comment) values(new.loan_id,old.status,new.status,nullif(current_setting('app.actor',true),'')::int,current_setting('app.event',true));
 end if;
 return new;
end $$;
create trigger history after insert or update on loan for each row execute function track();
