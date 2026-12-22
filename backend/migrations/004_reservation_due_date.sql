-- Older reservations use the lending policy at checkout.
alter table reservation add column requested_due_date date;
