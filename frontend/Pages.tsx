import { ShareBook } from "./ShareBook";
import { lazy, Suspense, useCallback } from "react";
import { Spines, BookActions, Reviews } from "./Shelves";
import { bookList, genre, recommend, today } from "./books";
import { Search, Sun, Heart } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  BookX,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from "lucide-react";
import { showcase, displayedEdition } from "./showcase";
import { Cover } from "./Cover";
import { Favorite, ReserveButton } from "./Catalog";
import { synopsis } from "./notes";
import { bookUrl, catalog, type Book, type Reader } from "./reader";

function StaticCover({ book }: { book: Book }) {
  return (
    <div className="display-cover">
      <Cover book={book} />
    </div>
  );
}
// A missing chunk after a deployment should never prevent a reservation.
const Model = lazy(() =>
  import("./BookModel").catch(() => ({
    default: ({ book }: { book: Book }) => (
      <>
        <StaticCover book={book} />
        <p role="status">Для просмотра в 3D обновите страницу.</p>
      </>
    ),
  })),
);

function deferModel() {
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  return Boolean(
    connection?.saveData ||
    connection?.effectiveType === "slow-2g" ||
    connection?.effectiveType === "2g",
  );
}

function BookPreview({ book }: { book: Book }) {
  const binding = showcase(book);
  const [mode, change] = useState(() => (deferModel() ? "manual" : "auto"));
  const slot = useRef<HTMLDivElement>(null);
  const failed = useCallback(() => change("failed"), []);
  if (!binding || !window.CSS?.supports("transform-style", "preserve-3d"))
    return <StaticCover book={book} />;
  const retry = mode === "failed";
  return (
    <div ref={slot} className="book-preview" tabIndex={-1}>
      {retry || mode === "manual" ? (
        <div className="display-cover">
          <Cover book={book} />
          <p role="status">
            {retry
              ? "Не удалось загрузить все стороны книги."
              : "Для экономии трафика показана обложка."}
          </p>
          <button
            className="outline"
            onClick={() => {
              slot.current?.focus({ preventScroll: true });
              change("requested");
            }}
          >
            {retry ? "Повторить загрузку 3D" : "Загрузить 3D"}
          </button>
        </div>
      ) : (
        <Suspense fallback={<StaticCover book={book} />}>
          <Model book={book} binding={binding} onFail={failed} />
        </Suspense>
      )}
    </div>
  );
}

const evening = [
  "Пиковая дама",
  "Шинель",
  "Дама с собачкой",
  "Гранатовый браслет",
  "Господин из Сан-Франциско",
];

function ReadingList({
  books,
  title,
  clear,
}: {
  books: Book[];
  title: string;
  clear?: () => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const id = useId();
  const [previous, setPrevious] = useState(false);
  const [next, setNext] = useState(false);

  useLayoutEffect(() => {
    const el = strip.current;
    if (!el) return;
    const measure = () => {
      setPrevious(el.scrollLeft > 1);
      setNext(el.scrollWidth - el.clientWidth - el.scrollLeft > 1);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener("scroll", measure);
    measure();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [books.length]);

  function slide(direction: number) {
    const el = strip.current;
    if (!el || el.children.length < 2) return;
    const first = el.children[0].getBoundingClientRect();
    const second = el.children[1].getBoundingClientRect();
    el.scrollBy({ left: direction * (second.left - first.left) });
  }

  if (!books.length) return null;
  const scrollable = previous || next;
  return (
    <section className="reading wrap" aria-label={title}>
      <div className="heading">
        <h2>{title}</h2>
        <div className={scrollable ? "reading-tools" : undefined}>
          {clear ? (
            <button className="text-link" onClick={clear}>
              Очистить
            </button>
          ) : (
            <a className="text-link" href={catalog}>
              Весь каталог {!scrollable && <ArrowRight aria-hidden />}
            </a>
          )}
          {scrollable && (
            <div className="shelf-controls">
              <button
                aria-controls={id}
                aria-label="Предыдущая книга"
                aria-disabled={!previous}
                onClick={() => previous && slide(-1)}
              >
                <ChevronLeft aria-hidden />
              </button>
              <button
                aria-controls={id}
                aria-label="Следующая книга"
                aria-disabled={!next}
                onClick={() => next && slide(1)}
              >
                <ChevronRight aria-hidden />
              </button>
            </div>
          )}
        </div>
      </div>
      <div
        className={books.length <= 2 ? "strip compact" : "strip"}
        ref={strip}
        id={id}
      >
        {books.map((book) => (
          <a href={bookUrl(book)} key={book.id}>
            <Cover book={book} />
            <h3>{book.title}</h3>
            <p>{book.author}</p>
          </a>
        ))}
      </div>
    </section>
  );
}

export function Home({ reader }: { reader: Reader }) {
  const { books, error } = reader;
  const all = books ?? [];
  const daily = all[Math.floor(Date.parse(today()) / 86400000) % all.length];
  const popular = all
    .filter((b) => b.weekly_reservations > 0)
    .sort((a, b) => b.weekly_reservations - a.weekly_reservations)
    .slice(0, 5);
  const added = all
    .filter((b) => b.added_at)
    .sort((a, b) => b.added_at!.localeCompare(a.added_at!))
    .slice(0, 5);
  const recent = bookList(reader.recent, all);
  const picks = recommend(all, [
    ...new Set([
      ...bookList(
        reader.reading.shelves.map((s) => s.id),
        all,
      ),
      ...bookList(reader.favorites, all),
      ...recent,
      ...all.filter((b) =>
        reader.loans.some((l) => l.title === b.title && l.author === b.author),
      ),
    ]),
  ]);
  const [category, setCategory] = useState("");
  const selection = category
    ? all.filter((b) => genre(b) === category).slice(0, 5)
    : evening.flatMap((title) => all.filter((b) => b.title === title));
  return (
    <>
      <section className="hero">
        <div className="weather" aria-hidden="true">
          {Array.from({ length: 42 }, (_, i) => (
            <i
              key={i}
              style={{
                left: ((i * 37) % 100) + "%",
                ...{ "--star": 4 + ((i * 67) % 42) + "%" },
                animationDelay: -((i * 7) % 17) * 0.79 + "s",
                animationDuration:
                  "calc(var(--fall) * " + (1 + (i % 6) / 6) + ")",
              }}
            />
          ))}
        </div>
        <div className="wrap">
          <h1>
            Университетская
            <br />
            библиотека
          </h1>
          <p>
            Найдите книгу, выберите дату возврата и покажите QR‑билет
            библиотекарю.
          </p>
          <form
            className="home-search search"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              reader.findBooks({
                query: String(new FormData(e.currentTarget).get("q") ?? ""),
              });
            }}
          >
            <Search aria-hidden />
            <input
              name="q"
              aria-label="Найти книгу"
              placeholder="Книга или автор"
            />
            <button type="submit" aria-label="Искать в каталоге">
              <ArrowRight aria-hidden />
            </button>
          </form>
          <div className="hero-links">
            <a className="cta" href={catalog}>
              Открыть каталог <ArrowRight aria-hidden />
            </a>
            <button onClick={() => reader.findBooks({ favorites: true })}>
              <Heart aria-hidden />
              Избранное
              {reader.favorites.length > 0 && " · " + reader.favorites.length}
            </button>
          </div>
        </div>
      </section>
      {!books && !error && (
        <p className="empty" role="status">
          Загружаем подборку…
        </p>
      )}
      {daily && (
        <section className="wrap daily">
          <a
            className="daily-cover"
            href={bookUrl(daily)}
            aria-label={daily.title}
          >
            <Cover book={daily} />
          </a>
          <div className="daily-copy">
            <div className="daily-label">
              <Sun aria-hidden />
              Книга дня
            </div>
            <h2>
              <a href={bookUrl(daily)}>{daily.title}</a>
            </h2>
            <p>
              {daily.author} · {genre(daily)} · {daily.year}
            </p>
            <p>{synopsis(daily)}</p>
            <div className="daily-actions">
              <a className="text-link" href={bookUrl(daily)}>
                О книге <ArrowRight aria-hidden />
              </a>
              <Favorite book={daily} reader={reader} />
            </div>
          </div>
          <div className="browse-genres">
            <h2>По жанрам</h2>
            {["Роман", "Повесть", "Рассказ", "Пьеса", "Поэма"].map((label) => {
              const count = all.filter((b) => genre(b) === label).length;
              return count ? (
                <button
                  key={label}
                  onClick={() => reader.findBooks({ genre: label })}
                >
                  {label} <small>{count}</small>
                  <ArrowRight aria-hidden />
                </button>
              ) : null;
            })}
          </div>
        </section>
      )}
      <ReadingList books={picks} title="Вам может понравиться" />
      <ReadingList books={popular} title="Чаще бронируют за неделю" />
      {all.length > 0 && (
        <div className="wrap collection-tabs">
          {["", "Роман", "Повесть", "Пьеса", "Рассказ"]
            .filter((x) => !x || all.some((b) => genre(b) === x))
            .map((x) => (
              <button
                key={x}
                aria-pressed={category === x}
                onClick={() => setCategory(x)}
              >
                {x || "Выбор библиотеки"}
              </button>
            ))}
        </div>
      )}
      <ReadingList
        key={category}
        books={selection.length ? selection : all.slice(0, 5)}
        title={
          category
            ? "Подборка по жанру"
            : selection.length
              ? "Короткая проза на вечер"
              : "Книги из фонда"
        }
      />
      <ReadingList books={added} title="Новые поступления" />
      <ReadingList
        books={recent}
        title="Вы недавно смотрели"
        clear={reader.clearRecent}
      />
      {all.length > 0 && (
        <div className="wrap">
          <Spines books={all} />
        </div>
      )}
      <section className="wrap guide">
        <h2>Как взять книгу</h2>
        <ol>
          <li>
            <h3>Оформите билет</h3>
            <p>
              Зарегистрируйтесь на сайте. Электронный билет появится в личном
              кабинете.
            </p>
          </li>
          <li>
            <h3>Выберите дату возврата</h3>
            <p>
              Отметьте день в календаре и подтвердите бронь. Она действует до
              конца выбранного дня.
            </p>
          </li>
          <li>
            <h3>Заберите книгу</h3>
            <p>
              Откройте QR-билет в кабинете и покажите его библиотекарю. Можно
              также назвать номер билета.
            </p>
          </li>
        </ol>
      </section>
    </>
  );
}

export function BookPage({ book, reader }: { book: Book; reader: Reader }) {
  const { books } = reader;
  const about = synopsis(book);
  const edition = displayedEdition(book);
  const related =
    books
      ?.filter((b) => b.author === book.author && b.id !== book.id)
      .slice(0, 5) ?? [];
  const available = book.available.length;
  const alternatives =
    available || reader.borrowed(book) || reader.reserved(book)
      ? []
      : recommend(
          (books ?? []).filter(
            (b) =>
              b.id !== book.id &&
              !reader.reserved(b) &&
              !reader.borrowed(b) &&
              !reader.reading.shelves.some(
                (s) => s.id === b.id && s.shelf === "done",
              ) &&
              !reader.loans.some((l) => l.edition === b.id && l.return_date),
          ),
          [book],
        );
  const suggestions = alternatives.length ? alternatives : related;
  return (
    <>
      <div className="wrap">
        <div className="book-links">
          <a className="text-link back" href={catalog}>
            <ArrowLeft aria-hidden />К каталогу
          </a>
          <ShareBook key={book.id} book={book} />
        </div>
        <article className="book-page">
          <BookPreview key={book.id} book={book} />
          <div className="book-info">
            <div className="book-heading">
              <h1 id={"title-" + book.id}>{book.title}</h1>
              <p className="byline">
                {book.author} · {genre(book)}
              </p>
              <Favorite reader={reader} book={book} />
            </div>
            <dl>
              <div>
                <dt>Год по каталогу</dt>
                <dd>{book.year}</dd>
              </div>
              <div>
                <dt>УДК</dt>
                <dd>{book.udk}</dd>
              </div>
              <div>
                <dt>Код в каталоге</dt>
                <dd>{book.id}</dd>
              </div>
            </dl>
            <h2>О книге</h2>
            <p className="synopsis">
              {about ?? "Для этого издания пока нет аннотации."}
            </p>
            <div className="pickup">
              <div>
                <strong className={available ? "stock" : ""}>
                  {available
                    ? "В наличии · " + available + " из " + book.copies
                    : "Все экземпляры заняты"}
                </strong>
                {available > 0 &&
                  !reader.reserved(book) &&
                  !reader.borrowed(book) && (
                    <small>Выберите дату возврата в пределах 30 дней</small>
                  )}
              </div>
              <ReserveButton reader={reader} book={book} />
            </div>
            <BookActions key={book.id} reader={reader} book={book} />
            {edition && (
              <p className="edition-credit">
                Показано издание «{edition.title}» · ISBN {edition.isbn}.
                Библиотечный экземпляр может отличаться.{" "}
                <a
                  href={edition.source}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={
                    "Источник обложки, ISBN " +
                    edition.isbn +
                    " (в новой вкладке)"
                  }
                >
                  Источник обложки <ExternalLink aria-hidden />
                </a>
              </p>
            )}
          </div>
        </article>
        <Reviews
          key={book.id + (reader.me?.reader_id ?? "")}
          book={book}
          reader={reader}
        />
      </div>
      <ReadingList
        key={book.id}
        books={suggestions}
        title={alternatives.length ? "Можно взять сейчас" : "Ещё у автора"}
      />
    </>
  );
}

export function Missing({ book = false }: { book?: boolean }) {
  return (
    <section className="wrap missing">
      <BookX aria-hidden />
      <p>Ошибка 404</p>
      <h1>{book ? "Книга не найдена" : "Страница не найдена"}</h1>
      <p>
        {book
          ? "В каталоге нет книги с таким кодом. Попробуйте найти её по названию или автору."
          : "Проверьте адрес или перейдите в каталог библиотеки."}
      </p>
      <a className="primary" href={catalog}>
        <BookOpen aria-hidden />
        Открыть каталог
      </a>
    </section>
  );
}
