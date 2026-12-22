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
import { picturedEdition } from "./editions";
import { Cover } from "./Cover";
import { ReserveButton } from "./Catalog";
import { synopsis } from "./notes";
import { bookUrl, catalog, type Book, type Reader } from "./reader";

const evening = [
  "Пиковая дама",
  "Шинель",
  "Дама с собачкой",
  "Гранатовый браслет",
  "Господин из Сан-Франциско",
];

function ReadingList({ books, title }: { books: Book[]; title: string }) {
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
          <a className="text-link" href={catalog}>
            Весь каталог {!scrollable && <ArrowRight aria-hidden />}
          </a>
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
  const selection = evening.flatMap(
    (title) =>
      books?.filter((book) => book.title === title && synopsis(book)) ?? [],
  );
  return (
    <>
      <section className="hero">
        <div className="wrap">
          <h1>
            Университетская
            <br />
            библиотека
          </h1>
          <p>
            Русская классика от Радищева до Булгакова. Забронируйте книгу онлайн
            и заберите её по читательскому билету.
          </p>
          <a className="cta" href={catalog}>
            Открыть каталог <ArrowRight aria-hidden />
          </a>
        </div>
      </section>
      {!books && !error && (
        <p className="empty" role="status">
          Загружаем подборку…
        </p>
      )}
      <ReadingList
        books={selection.length ? selection : (books?.slice(0, 5) ?? [])}
        title={selection.length ? "Короткая проза на вечер" : "Книги из фонда"}
      />
      <section className="wrap guide">
        <h2>Как взять книгу</h2>
        <ol>
          <li>
            <h3>Оформите билет</h3>
            <p>
              Зарегистрируйтесь на сайте. Электронный билет появится в разделе
              «Мои брони».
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
              Покажите библиотекарю билет и назовите номер брони из раздела «Мои
              брони».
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
  const edition = picturedEdition(book);
  const related =
    books
      ?.filter((b) => b.author === book.author && b.id !== book.id)
      .slice(0, 5) ?? [];
  const available = book.available.length;
  return (
    <>
      <div className="wrap">
        <a className="text-link back" href={catalog}>
          <ArrowLeft aria-hidden />К каталогу
        </a>
        <article className="book-page">
          <div className="display-cover">
            <Cover book={book} />
          </div>
          <div className="book-info">
            <div className="book-heading">
              <h1 id={"title-" + book.id}>{book.title}</h1>
              <p className="byline">{book.author}</p>
            </div>
            <dl>
              <div>
                <dt>Год издания</dt>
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
                {available > 0 && !reader.reserved(book) && (
                  <small>Выберите дату возврата в пределах 30 дней</small>
                )}
              </div>
              <ReserveButton reader={reader} book={book} />
            </div>
            {edition && (
              <p className="edition-credit">
                Обложка экземпляра может отличаться.{" "}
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
      </div>
      <ReadingList key={book.id} books={related} title="Ещё у автора" />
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
