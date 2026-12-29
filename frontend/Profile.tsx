import { useEffect, useState } from "react";
import {
  Cat,
  Bird,
  Fish,
  Rabbit,
  Squirrel,
  Turtle,
  Check,
  Lock,
} from "lucide-react";
import { request, catalog, bookUrl, type Reader, type Loan } from "./reader";
import { bookList, today } from "./books";
import { Spines, shelves } from "./Shelves";
const animals = [Cat, Bird, Fish, Rabbit, Squirrel, Turtle];
const names = ["Кот", "Птица", "Рыбка", "Кролик", "Белка", "Черепаха"];
type Props = { reader: Reader };
export function Renew({ reader, loan }: { reader: Reader; loan?: Loan }) {
  if (!loan || loan.return_date || loan.due_date.slice(0, 10) < today())
    return null;
  return loan.renewed ? (
    <small>Срок продлён</small>
  ) : loan.waiting_for_return ? (
    <small>Продлить нельзя. Книгу ждёт другой читатель.</small>
  ) : (
    <button
      className="outline"
      disabled={reader.pending}
      onClick={() =>
        reader.update(
          {},
          "reader/loans/" + loan.loan_id + "/renew",
          "Срок продлён на 7 дней",
          ({ loans }) => {
            const current = loans.find((l) => l.loan_id === loan.loan_id);
            if (current?.renewed && !current.return_date)
              return (
                "Срок уже продлён до " +
                current.due_date.slice(0, 10).split("-").reverse().join(".")
              );
          },
        )
      }
    >
      Продлить на 7 дней
    </button>
  );
}
function Telegram({ reader }: { reader: Reader }) {
  const [url, set] = useState("");
  const [failed, error] = useState(false);
  const [busy, wait] = useState(false);
  const linked = reader.reading.linked;
  useEffect(() => {
    if (!url) return;
    if (linked) {
      set("");
      return;
    }
    const timer = window.setTimeout(() => set(""), 10 * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [url, linked]);
  if (!reader.reading.telegram) return null;
  async function link() {
    wait(true);
    set("");
    error(false);
    try {
      const result = await request<{ url?: string }>("reader/telegram", {
        detach: reader.reading.linked,
      });
      set(result.url ?? "");
      await reader.refresh();
    } catch {
      error(true);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="link-bot">
      <h3>Уведомления в Telegram</h3>
      <p>Брони, напоминания о возврате и свободные книги из листа ожидания.</p>
      {url && !reader.reading.linked && (
        <a className="primary" target="_blank" rel="noreferrer" href={url}>
          Запустить бота в течение 10 минут
        </a>
      )}
      <button className="outline" disabled={busy} onClick={link}>
        {reader.reading.linked
          ? "Отключить Telegram"
          : url
            ? "Новая ссылка"
            : "Подключить Telegram"}
      </button>
      {failed && <p role="alert">Не удалось подключиться. Попробуйте позже.</p>}
    </div>
  );
}
export function Profile({ reader }: Props) {
  const { reading: r, books, loans } = reader;
  const [filter, pick] = useState("reading");
  const Avatar = animals[r.avatar] ?? Cat;
  const year = today().slice(0, 4);
  const done = new Set(
    loans
      .filter((l) => l.return_date?.startsWith(year))
      .map((l) => l.title + l.author),
  );
  const finished = r.shelves.filter(
    (s) =>
      s.shelf === "done" &&
      new Date(s.date)
        .toLocaleDateString("sv-SE", { timeZone: "Europe/Moscow" })
        .startsWith(year),
  );
  bookList(
    finished.map((s) => s.id),
    books ?? [],
  ).forEach((b) => done.add(b.title + b.author));
  const milestones = [
    ["Первая книга", done.size, 1],
    ["Пять книг", done.size, 5],
    ["Первый отзыв", r.reviews.filter((v) => v.body).length, 1],
    ["Своя полка", r.shelves.length, 3],
  ] as const;
  const collection = bookList(
    r.shelves.filter((s) => s.shelf === filter).map((s) => s.id),
    books ?? [],
  );
  return (
    <>
      <details className="profile">
        <summary>
          <Avatar aria-hidden />
          <span>
            Мои коллекции и достижения
            <small>
              Цель на {year} год · {done.size} из {r.goal}
            </small>
          </span>
          <progress aria-label="Цель на год" max={r.goal} value={done.size} />
        </summary>
        <div className="preferences">
          <form
            key={r.avatar + ":" + r.goal}
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              void reader.update({
                kind: "profile",
                avatar: Number(data.get("avatar")),
                goal: Number(data.get("goal")),
              });
            }}
          >
            <fieldset>
              <legend>Аватар читателя</legend>
              {animals.map((Icon, i) => (
                <label key={i}>
                  <input
                    type="radio"
                    name="avatar"
                    aria-label={names[i]}
                    value={i}
                    defaultChecked={r.avatar === i}
                  />
                  <Icon aria-hidden />
                </label>
              ))}
            </fieldset>
            <label>
              Книг за год{" "}
              <input
                name="goal"
                type="number"
                min="1"
                max="365"
                defaultValue={r.goal}
                required
              />
            </label>
            <button className="outline" disabled={reader.pending}>
              Сохранить
            </button>
          </form>
          <div>
            <h3>Достижения</h3>
            {milestones.map(([name, count, n]) => (
              <p className="award" key={name}>
                {count >= n ? (
                  <Check aria-label="Получено" />
                ) : (
                  <Lock aria-label="В процессе" />
                )}
                {name}
                <span>
                  {Math.min(count, n)} из {n}
                </span>
              </p>
            ))}
          </div>
        </div>
        <Telegram reader={reader} />
        <div className="collection-tabs">
          {Object.entries(shelves).map(([value, label]) => (
            <button
              key={value}
              aria-pressed={filter === value}
              onClick={() => pick(value)}
            >
              {label} · {r.shelves.filter((s) => s.shelf === value).length}
            </button>
          ))}
        </div>
        {collection.length ? (
          <>
            <Spines books={collection} title="Моя полка" />
            {filter === "reading" &&
              collection.map((b) => {
                const p = r.shelves.find((s) => s.id === b.id)!.progress;
                return (
                  <a className="read-percent" key={b.id} href={bookUrl(b)}>
                    {b.title}
                    <progress aria-label={b.title} value={p} max="100" />
                    {p}%
                  </a>
                );
              })}
          </>
        ) : (
          <p>
            Откройте книгу в{" "}
            <a className="text-link" href={catalog}>
              каталоге
            </a>{" "}
            и выберите коллекцию в поле «Моя полка».
          </p>
        )}
      </details>
      {r.waiting.map((w) => {
        const b = books?.find((b) => b.id === w.id);
        return (
          <div key={w.id} className="waiting">
            <div>
              {b && (
                <a className="text-link" href={bookUrl(b)}>
                  {b.title}
                </a>
              )}
              <p>
                {b?.available.length
                  ? "Появился свободный экземпляр"
                  : "Лист ожидания · позиция " + w.position}
              </p>
            </div>
            {b && b.available.length > 0 && (
              <button
                className="primary"
                disabled={reader.busy || reader.pending}
                onClick={() => reader.reserve(b)}
              >
                Забронировать
              </button>
            )}
            <button
              disabled={reader.pending}
              className="outline"
              onClick={() =>
                reader.update(
                  { kind: "wait", book_code: w.id, join: false },
                  undefined,
                  "Вы вышли из очереди",
                )
              }
            >
              Выйти из очереди
            </button>
          </div>
        );
      })}
    </>
  );
}
