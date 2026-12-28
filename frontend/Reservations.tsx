import { useEffect, useState } from "react";
import { saveDeadlines } from "./deadlines";
import { Profile, Renew } from "./Profile";
import { TicketCard } from "./Ticket";
import { Favorite, ReserveButton } from "./Catalog";
import { today, bookList } from "./books";
import { Bookmark, RefreshCw } from "lucide-react";
import {
  catalog,
  reservations,
  bookUrl,
  ticketKey,
  type Reader,
} from "./reader";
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
    year: "numeric",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Moscow",
  });

type ReservationsProps = Readonly<{ reader: Reader }>;
export function Reservations({ reader }: ReservationsProps) {
  const { holds, me, books, notice, refresh, go, open, busy, error } = reader;
  const loading = !holds && (me || sessionStorage.getItem(ticketKey));
  const [tab, setTab] = useState("Активные");
  useEffect(() => {
    if (notice) setTab(notice.state === "held" ? "Активные" : "Архив");
  }, [notice]);
  const active =
    holds?.filter((h) => h.state === "held" || h.state === "issued") ?? [];
  const archived =
    holds?.filter((h) => h.state !== "held" && h.state !== "issued") ?? [];
  const daily = today();
  const returns = reader.loans.filter((l) => l.return_date);
  const loans = reader.loans.filter((l) => !l.return_date);
  const direct = loans.filter((l) => !l.reservation_id);
  const saved = bookList(reader.favorites, books ?? []);
  const upcoming = loans.filter((l) => l.due_date.slice(0, 10) >= daily);
  const due = loans.filter((l) => l.due_date.slice(0, 10) <= daily);
  const entries = tab === "Архив" ? archived : tab === "Активные" ? active : [];
  const visibleLoans =
    tab === "История выдач" ? reader.loans : tab === "Активные" ? direct : [];
  const tabs = [
    ["Активные", active.length + direct.length],
    ["Избранное", saved.length],
    ["История выдач", reader.loans.length],
    ["Архив", archived.length],
  ] as const;
  const empty =
    tab === "Активные"
      ? "Нет активных броней и выдач"
      : tab === "Избранное"
        ? "Добавляйте книги сердечком в каталоге"
        : tab === "Архив"
          ? "Архив броней пока пуст"
          : "Здесь появятся выданные книги";
  const format = (d: string) => d.slice(0, 10).split("-").reverse().join(".");
  const deadline = (d: string) =>
    d.slice(0, 10) < daily
      ? "Срок истёк " + format(d)
      : d.slice(0, 10) === daily
        ? "Верните сегодня"
        : "Верните до " + format(d);
  return (
    <section className="wrap reservations">
      <div className="heading">
        <h1>Личный кабинет</h1>
        <button className="outline" onClick={refresh}>
          <RefreshCw aria-hidden />
          Обновить
        </button>
      </div>
      {me && (
        <>
          <div className="account-summary">
            <TicketCard key={me.reader_id} me={me} />
            <dl className="account-stats">
              <div>
                <dt>Ждут выдачи</dt>
                <dd>{active.filter((h) => h.state === "held").length}</dd>
              </div>
              <div>
                <dt>На руках</dt>
                <dd>{loans.length}</dd>
              </div>
              <div>
                <dt>Возвращено за год</dt>
                <dd>
                  {
                    returns.filter((l) =>
                      l.return_date?.startsWith(daily.slice(0, 4)),
                    ).length
                  }
                </dd>
              </div>
              <div>
                <dt>За этот месяц</dt>
                <dd>
                  {
                    returns.filter((l) =>
                      l.return_date?.startsWith(daily.slice(0, 7)),
                    ).length
                  }
                </dd>
              </div>
            </dl>
          </div>
          <Profile reader={reader} key={me.reader_id} />
          {upcoming.length > 0 && (
            <details className="calendar-export">
              <summary>Сроки возврата в календаре</summary>
              <p>
                В файл войдут сегодняшние и будущие даты возврата. После
                продления скачайте его заново.
              </p>
              <button
                className="outline"
                onClick={() => saveDeadlines(upcoming)}
              >
                Скачать календарь (.ics)
              </button>
            </details>
          )}
          {due.map((l) => (
            <p className="due-notice" key={l.loan_id}>
              «{l.title}» · {deadline(l.due_date)}
            </p>
          ))}
          <div
            className="collection-tabs"
            role="group"
            aria-label="Разделы кабинета"
          >
            {tabs.map(([name, count]) => (
              <button
                key={name}
                aria-pressed={tab === name}
                onClick={() => setTab(name)}
              >
                {name} · {count}
              </button>
            ))}
          </div>
        </>
      )}
      {notice &&
        holds?.some((h) => h.id === notice.id && h.state === notice.state) && (
          <p className="notice" role="status">
            Бронь №{notice.id}{" "}
            {notice.state === "held"
              ? "оформлена. При получении покажите QR-билет."
              : "отменена."}
          </p>
        )}
      {loading && !error && (
        <p role="status" className="empty">
          Загружаем брони…
        </p>
      )}
      {!loading &&
        !entries.length &&
        !visibleLoans.length &&
        !(tab === "Избранное" && saved.length) && (
          <div className="empty">
            <Bookmark aria-hidden />
            <h2>{me ? empty : "Войдите, чтобы увидеть свои брони"}</h2>
            <button
              className="primary"
              onClick={() => go(me ? catalog : reservations)}
            >
              {me ? "Открыть каталог" : "Войти"}
            </button>
          </div>
        )}
      {tab === "Избранное" &&
        saved.map((b) => (
          <article className="row" key={b.id}>
            <Cover book={b} />
            <div className="record">
              <h2 id={"title-" + b.id}>
                <a href={bookUrl(b)}>{b.title}</a>
              </h2>
              <p>{b.author}</p>
            </div>
            <Favorite reader={reader} book={b} />
            <ReserveButton reader={reader} book={b} />
          </article>
        ))}
      {visibleLoans.map((l) => {
        const book = books?.find(
          (b) => l.author === b.author && l.title === b.title,
        );
        return (
          <article className="row" key={l.loan_id}>
            {book && <Cover book={book} />}
            <div className="record">
              <small>Экземпляр {l.book_code}</small>
              <h2>{book ? <a href={bookUrl(book)}>{l.title}</a> : l.title}</h2>
              <p>{l.author}</p>
            </div>
            <div className="status">
              <p>Выдана {format(l.issue_date)}</p>
              <strong>
                {l.return_date
                  ? "Возвращена " + format(l.return_date)
                  : deadline(l.due_date)}
              </strong>
            </div>
            <Renew reader={reader} loan={l} />
          </article>
        );
      })}
      {entries.map((h) => {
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
              {h.state === "held" &&
                (!h.requested_due_date ||
                  new Date(h.expires_at).toLocaleDateString("sv-SE", {
                    timeZone: "Europe/Moscow",
                  }) <= h.requested_due_date) && (
                  <p>Заберите до {date(h.expires_at)} (мск)</p>
                )}
              {h.state === "held" && h.requested_due_date && (
                <p>
                  Дата возврата —{" "}
                  {h.requested_due_date.split("-").reverse().join(".")}
                </p>
              )}
              {h.state === "issued" && h.due_date && (
                <p>{deadline(h.due_date)}</p>
              )}
            </div>
            {h.state === "issued" && (
              <Renew
                reader={reader}
                loan={reader.loans.find((l) => l.reservation_id === h.id)}
              />
            )}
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
