import { ReturnChart, loanStatus, saveHistory } from "./History";
import { useEffect, useState } from "react";
import { pickupDeadline, saveDeadlines } from "./deadlines";
import { Profile, Renew } from "./Profile";
import { TicketCard } from "./Ticket";
import { Favorite, ReserveButton } from "./Catalog";
import { today, bookList } from "./books";
import { Bookmark, RefreshCw, Search } from "lucide-react";
import {
  catalog,
  reservations,
  bookUrl,
  ticketKey,
  type Hold,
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
function pickupText(value: string) {
  const { day, until } = pickupDeadline(value);
  return (
    "Заберите " + day.split("-").reverse().join(".") + " " + until + " (МСК)"
  );
}

function closedDate(h: Hold) {
  if (h.state === "returned" && h.return_date)
    return h.return_date.slice(0, 10).split("-").reverse().join(".");
  if (h.state === "expired")
    return new Date(h.expires_at).toLocaleDateString("ru-RU", {
      timeZone: "Europe/Moscow",
    });
  return "";
}

type ReservationsProps = Readonly<{ reader: Reader }>;
export function Reservations({ reader }: ReservationsProps) {
  const { holds, me, books, notice, refresh, go, open, busy, error } = reader;
  const loading = !holds && (me || sessionStorage.getItem(ticketKey));
  const [tab, setTab] = useState("Активные");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [month, setMonth] = useState("");
  const [limit, setLimit] = useState(20);
  function reset() {
    setMonth("");
    setQuery("");
    setStatus("");
    setLimit(20);
  }
  useEffect(() => {
    reset();
  }, [tab, me?.reader_id, notice]);
  useEffect(() => {
    if (notice) setTab(notice.state === "held" ? "Активные" : "Архив");
  }, [notice]);
  const active =
    holds?.filter((h) => h.state === "held" || h.state === "issued") ?? [];
  const pickups = active.filter(
    (h) => h.state === "held" && Date.parse(h.expires_at) > Date.now(),
  );
  const archived =
    holds?.filter((h) => h.state !== "held" && h.state !== "issued") ?? [];
  const daily = today();
  const returns = reader.loans.filter((l) => l.return_date);
  const loans = reader.loans.filter((l) => !l.return_date);
  const direct = loans.filter((l) => !l.reservation_id);
  const saved = bookList(reader.favorites, books ?? []);
  const upcoming = loans.filter((l) => l.due_date.slice(0, 10) >= daily);
  const due = loans.filter((l) => l.due_date.slice(0, 10) <= daily);
  const history = tab === "История выдач";
  const archive = tab === "Архив";
  const total = history ? reader.loans.length : archive ? archived.length : 0;
  const normalize = (text: string) => text.toLowerCase().replaceAll("ё", "е");
  const words = normalize(query.trim()).split(/\s+/).filter(Boolean);
  function matches(...parts: (string | number | null)[]) {
    const text = normalize(parts.join(" "));
    return words.every((w) => text.includes(w));
  }
  const format = (d: string) => d.slice(0, 10).split("-").reverse().join(".");
  const statuses = history
    ? ["На руках", "Просрочена", "Возвращена"]
    : ["Отменена", "Истекла", "Возвращена"];
  const entries = archive
    ? archived.filter(
        (h) =>
          (!status || labels[h.state] === status) &&
          matches(
            h.title,
            h.author,
            h.book_code,
            "№" + h.id,
            labels[h.state],
            closedDate(h),
          ),
      )
    : tab === "Активные"
      ? active
      : [];
  const visibleLoans = history
    ? reader.loans.filter((l) => {
        const state = loanStatus(l, daily);
        return (
          (!month || l.return_date?.startsWith(month)) &&
          (!status || status === state) &&
          matches(
            l.title,
            l.author,
            l.book_code,
            state,
            format(l.issue_date),
            format(l.due_date),
            l.return_date && format(l.return_date),
          )
        );
      })
    : tab === "Активные"
      ? direct
      : [];
  const found = entries.length + visibleLoans.length;
  const filtering = Boolean(total && (query || status || month));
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
          {(upcoming.length > 0 || pickups.length > 0) && (
            <details className="calendar-export">
              <summary>Получение и возврат в календаре</summary>
              <p>
                В календарь попадут сроки получения броней и предстоящие
                возвраты. После изменений скачайте файл заново. Отменённые
                события удалите из календаря вручную.
              </p>
              <button
                className="outline"
                onClick={() => saveDeadlines(upcoming, pickups)}
              >
                Скачать календарь (.ics)
              </button>
            </details>
          )}
          {pickups
            .filter((h) => pickupDeadline(h.expires_at).day === daily)
            .map((h) => (
              <p className="due-notice" key={"pickup-" + h.id}>
                «{h.title}» · Сегодня последний день получения
              </p>
            ))}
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
      {me && history && returns.length > 0 && (
        <ReturnChart
          key={me.reader_id}
          loans={returns}
          month={month}
          select={(value) => {
            setMonth(value);
            setLimit(20);
            if (value) {
              setStatus("");
              setQuery("");
            }
          }}
        />
      )}
      {me && total > 0 && (
        <div className="record-filters">
          <label>
            <Search aria-hidden />
            <input
              type="search"
              aria-label="Поиск по истории"
              autoComplete="off"
              placeholder={
                archive
                  ? "Книга, автор, № брони или дата"
                  : "Название, автор, код или дата"
              }
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(20);
              }}
            />
          </label>
          <select
            aria-label="Статус записи"
            value={status}
            onChange={(e) => {
              if (e.target.value && e.target.value !== "Возвращена")
                setMonth("");
              setStatus(e.target.value);
              setLimit(20);
            }}
          >
            <option value="">Все статусы</option>
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          {month && (
            <button
              className="text-link"
              onClick={() => {
                setMonth("");
                setLimit(20);
              }}
            >
              Возвраты за {month.split("-").reverse().join(".")} ×
            </button>
          )}
          <span role="status">
            {found ? "Найдено " + found + " из " + total : "Ничего не найдено"}
          </span>
          {filtering && (
            <button className="text-link" onClick={reset}>
              Сбросить
            </button>
          )}
          {history && found > 0 && (
            <button
              className="outline"
              type="button"
              onClick={() => saveHistory(visibleLoans, daily)}
            >
              Скачать CSV · {found}
            </button>
          )}
        </div>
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
        !filtering &&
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
      {visibleLoans.slice(0, history ? limit : undefined).map((l) => {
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
      {entries.slice(0, archive ? limit : undefined).map((h) => {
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
                {labels[h.state]} {closedDate(h)}
              </strong>
              {h.state === "held" && <p>{pickupText(h.expires_at)}</p>}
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
      {total > 0 && found > limit && (
        <button className="outline" onClick={() => setLimit((n) => n + 20)}>
          Показать ещё · {found - limit}
        </button>
      )}
    </section>
  );
}
