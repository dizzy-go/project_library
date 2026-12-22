import { Bookmark, RefreshCw } from "lucide-react";
import { catalog, reservations, bookUrl, type Reader } from "./reader";
import { Cover } from "./Cover";

const labels = {
  held: "Ждёт вас",
  cancelled: "Отменена",
  issued: "На руках",
  expired: "Истекла",
  returned: "Возвращена",
};
const date = (v: string) =>
  new Date(v).toLocaleString("ru-RU", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Moscow",
  });

type ReservationsProps = Readonly<{ reader: Reader }>;
export function Reservations({ reader }: ReservationsProps) {
  const { holds, me, books, notice, refresh, go, open, busy, error } = reader;
  const loading = !holds && (me || sessionStorage.getItem("ticket"));
  return (
    <section className="wrap reservations">
      <div className="heading">
        <h1>Мои брони</h1>
        <button className="outline" onClick={refresh}>
          <RefreshCw aria-hidden />
          Обновить
        </button>
      </div>
      {me && (
        <div className="ticket">
          <strong>{me.full_name}</strong>
          <span>Читательский билет № {me.reader_id}</span>
        </div>
      )}
      {notice &&
        holds?.some((h) => h.id === notice.id && h.state === notice.state) && (
          <p className="notice" role="status">
            Бронь №{notice.id}{" "}
            {notice.state === "held"
              ? "оформлена. Назовите номер библиотекарю при получении."
              : "отменена."}
          </p>
        )}
      {loading && !error && (
        <p role="status" className="empty">
          Загружаем брони…
        </p>
      )}
      {!loading && !holds?.length && (
        <div className="empty">
          <Bookmark aria-hidden />
          <h2>
            {me ? "У вас пока нет броней" : "Войдите, чтобы увидеть свои брони"}
          </h2>
          <button
            className="primary"
            onClick={() => go(me ? catalog : reservations)}
          >
            {me ? "Открыть каталог" : "Войти"}
          </button>
        </div>
      )}
      {holds?.map((h) => {
        const book = books?.find(
          (b) => b.title === h.title && b.author === h.author,
        );
        return (
          <article className="row" key={h.id}>
            {book && <Cover book={book} />}
            <div className="record">
              <small>
                Бронь №{h.id} · Экземпляр {h.book_code}
              </small>
              <h2>{book ? <a href={bookUrl(book)}>{h.title}</a> : h.title}</h2>
              <p>{h.author}</p>
            </div>
            <div className="status">
              <strong
                className={
                  h.state === "held" || h.state === "issued" ? "stock" : ""
                }
              >
                {labels[h.state]}
              </strong>
              {h.state === "held" && (
                <p>
                  {h.requested_due_date &&
                  new Date(h.expires_at).toLocaleDateString("sv-SE", {
                    timeZone: "Europe/Moscow",
                  }) > h.requested_due_date
                    ? "Заберите и верните книгу сегодня."
                    : "Заберите до " + date(h.expires_at) + " (мск)"}
                </p>
              )}
              {h.state === "held" && h.requested_due_date && (
                <p>
                  Дата возврата —{" "}
                  {h.requested_due_date.split("-").reverse().join(".")}
                </p>
              )}
              {h.state === "issued" && h.due_date && (
                <p>
                  Верните до{" "}
                  {h.due_date.slice(0, 10).split("-").reverse().join(".")}
                </p>
              )}
            </div>
            {h.state === "held" && (
              <button
                disabled={busy}
                className="outline"
                onClick={() => open({ mode: "cancel", hold: h })}
              >
                Отменить бронь
              </button>
            )}
          </article>
        );
      })}
    </section>
  );
}
