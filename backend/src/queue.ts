// Reuse the same eligibility rules for queue positions, renewals and the staff desk.
export const activeQueue = `(
 select w.* from waiting w
 join reader r using(reader_id) join app_user u using(reader_id)
 where r.status='active' and u.is_active and u.role='reader'
)`;
export const waitingForReturn = `exists(
 select from ${activeQueue} w where w.book_code=e.edition and w.reader_id<>l.reader_id
)`;
