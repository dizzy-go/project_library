import { useEffect, useRef, useState } from "react";
import { Cover } from "./Cover";
import { bookUrl, request, type Reader, type Book } from "./reader";
import { Star, ChevronLeft, ChevronRight } from "lucide-react";
export const shelves = {
  want: "Хочу прочитать",
  reading: "Читаю",
  done: "Прочитано",
};
const bindings = [
  "#28405e",
  "#82503a",
  "#304e43",
  "#5a3040",
  "#315b6c",
  "#4e4664",
  "#254979",
];
export function Spines({
  books,
  title = "Книжная полка",
}: {
  books: Book[];
  title?: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [id, pick] = useState("");
  const b = books.find((x) => x.id === id) ?? books[0];
  function shift(d: number) {
    const el = row.current;
    if (el)
      el.scrollBy({
        left: d * el.clientWidth * 0.8,
        behavior:
          document.documentElement.dataset.motion === "on" &&
          !matchMedia("(prefers-reduced-motion:reduce)").matches
            ? "smooth"
            : "instant",
      });
  }
  if (!b) return null;
  return (
    <section className="bookcase" aria-label={title}>
      <div className="heading">
        <h2>{title}</h2>
        <div>
          <button aria-label="Полка влево" onClick={() => shift(-1)}>
            <ChevronLeft aria-hidden />
          </button>
          <button aria-label="Полка вправо" onClick={() => shift(1)}>
            <ChevronRight aria-hidden />
          </button>
        </div>
      </div>
      <div className="shelf-frame">
        <a
          className="shelf-feature"
          href={bookUrl(b)}
          aria-label={"Открыть книгу «" + b.title + "»"}
        >
          <Cover key={b.id} book={b} />
        </a>
        <div
          className="spines"
          ref={row}
          role="toolbar"
          aria-label="Выбор книги стрелками влево и вправо"
        >
          {books.map((x, i) => (
            <button
              type="button"
              key={x.id}
              tabIndex={x.id === b.id ? 0 : -1}
              aria-pressed={x.id === b.id}
              aria-label={x.title + " — " + x.author}
              title={x.title}
              style={{
                backgroundColor: bindings[i % bindings.length],
                height: 184 + ((i * 37) % 32),
              }}
              onClick={() => pick(x.id)}
              onPointerEnter={(e) => {
                if (
                  e.pointerType === "mouse" &&
                  !row.current?.matches(":focus-within")
                )
                  pick(x.id);
              }}
              onFocus={() => pick(x.id)}
              onKeyDown={(e) => {
                const targets: Record<string, number> = {
                  ArrowLeft: Math.max(0, i - 1),
                  ArrowRight: Math.min(books.length - 1, i + 1),
                  Home: 0,
                  End: books.length - 1,
                };
                if (!Object.hasOwn(targets, e.key)) return;
                e.preventDefault();
                (row.current?.children[targets[e.key]] as HTMLElement)?.focus();
              }}
            >
              <span>{x.title}</span>
            </button>
          ))}
        </div>
      </div>
      <a className="featured-title text-link" href={bookUrl(b)}>
        {b.title} — {b.author}
      </a>
    </section>
  );
}
type Props = { reader: Reader; book: Book };
export function BookActions({ reader, book }: Props) {
  const current = reader.reading.shelves.find((x) => x.id === book.id);
  function set(shelf: string, progress = 0) {
    void reader.update({ kind: "shelf", book_code: book.id, shelf, progress });
  }
  if (!reader.me)
    return (
      <button
        className="text-link"
        onClick={() => reader.open({ mode: "login" })}
      >
        Войти, чтобы добавить на полку
      </button>
    );
  return (
    <div className="organize">
      <label>
        Моя полка{" "}
        <select
          value={current?.shelf ?? "none"}
          disabled={reader.pending}
          onChange={(e) => {
            if (e.target.value !== current?.shelf) set(e.target.value);
          }}
        >
          <option value="none">Вне коллекций</option>
          {Object.entries(shelves).map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
      </label>
      {current?.shelf === "reading" && (
        <form
          key={current.progress}
          onSubmit={(e) => {
            e.preventDefault();
            const p = Number(new FormData(e.currentTarget).get("percent"));
            set(p === 100 ? "done" : "reading", p);
          }}
        >
          <label>
            Прочитано, %{" "}
            <input
              type="number"
              name="percent"
              min="0"
              max="100"
              required
              defaultValue={current.progress}
            />
          </label>
          <button className="outline" disabled={reader.pending}>
            Сохранить
          </button>
        </form>
      )}
    </div>
  );
}
type Comment = { body: string; stars: number; changed_at: string };
export function Reviews({ reader, book }: Props) {
  const [items, set] = useState<Comment[]>([]);
  const [failed, error] = useState(false);
  const [version, reload] = useState(0);
  const mine = reader.reading.reviews.find((x) => x.id === book.id);
  const eligible = reader.loans.some(
    (l) => l.edition === book.id && l.return_date,
  );
  useEffect(() => {
    let stale = false;
    error(false);
    request<{ items: Comment[] }>(
      "reviews/" + encodeURIComponent(book.id),
      undefined,
      null,
    )
      .then((d) => {
        if (!stale) set(d.items);
      })
      .catch(() => {
        if (!stale) error(true);
      });
    return () => {
      stale = true;
    };
  }, [book.id, version]);
  async function send(stars: number, body: string) {
    if (
      await reader.update(
        { kind: "review", book_code: book.id, stars, body },
        undefined,
        stars ? "Оценка сохранена" : "Оценка удалена",
      )
    )
      reload((v) => v + 1);
  }
  return (
    <section className="reviews">
      <div>
        <h2>Отзывы читателей</h2>
        <p>
          {book.votes
            ? "Средняя оценка " +
              book.rating +
              " из 5. Всего оценок — " +
              book.votes
            : "Пока нет оценок"}
        </p>
        {failed && (
          <button className="outline" onClick={() => reload((v) => v + 1)}>
            Повторить загрузку отзывов
          </button>
        )}
        {items.map((c, i) => (
          <blockquote key={c.changed_at + i}>
            <strong>{c.stars} из 5</strong> ·{" "}
            {new Date(c.changed_at).toLocaleDateString("ru-RU")}
            <p>{c.body}</p>
          </blockquote>
        ))}
      </div>
      {eligible ? (
        <form
          key={version + ":" + mine?.stars}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            void send(Number(data.get("stars")), String(data.get("body")));
          }}
        >
          <fieldset>
            <legend>Ваша оценка</legend>
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n}>
                <input
                  type="radio"
                  name="stars"
                  value={n}
                  required
                  defaultChecked={mine?.stars === n}
                  aria-label={n + " из 5"}
                />
                <Star aria-hidden />
              </label>
            ))}
          </fieldset>
          <label>
            Публичный отзыв без имени
            <textarea
              name="body"
              maxLength={1000}
              defaultValue={mine?.body}
              placeholder="Что запомнилось?"
            />
          </label>
          <button className="primary" disabled={reader.pending}>
            {mine ? "Обновить" : "Опубликовать"}
          </button>
          {mine && (
            <button
              type="button"
              disabled={reader.pending}
              onClick={() => send(0, "")}
            >
              Удалить оценку и отзыв
            </button>
          )}
        </form>
      ) : (
        <p>Оставить отзыв можно после возврата книги в библиотеку.</p>
      )}
    </section>
  );
}
