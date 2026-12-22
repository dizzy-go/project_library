import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  BookX,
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
  if (!books.length) return null;
  return (
    <section className="reading wrap">
      <div className="heading">
        <h2>{title}</h2>
        <a className="text-link" href={catalog}>
          Весь каталог <ArrowRight aria-hidden />
        </a>
      </div>
      <div className="strip">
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
            В нашей библиотеке собрана русская классика от Радищева до
            Булгакова. Выберите книгу на сайте и заберите её в библиотеке в
            удобный день.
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
              Зарегистрируйтесь на сайте. Электронный читательский билет
              появится в разделе «Мои брони».
            </p>
          </li>
          <li>
            <h3>Выберите дату возврата</h3>
            <p>
              Отметьте в календаре день возврата в пределах 30 дней и укажите,
              сколько времени нужно, чтобы забрать книгу.
            </p>
          </li>
          <li>
            <h3>Заберите книгу</h3>
            <p>
              Покажите библиотекарю билет и назовите номер брони. После выдачи в
              кабинете появится дата возврата.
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
                <small>Дату возврата можно выбрать на 30 дней вперёд</small>
              </div>
              <ReserveButton reader={reader} book={book} />
            </div>
            {edition && (
              <p className="edition-credit">
                У библиотечного экземпляра обложка может отличаться.{" "}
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
      <ReadingList books={related} title="Ещё у автора" />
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
