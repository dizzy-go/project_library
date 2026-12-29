import { shelves } from "./Shelves";
import { showcase } from "./showcase";
import { matches } from "./Search";
import { genre } from "./books";
import { CopyLink } from "./ShareBook";
import { selectionLink, type Finder } from "./catalogState";
import { useRef, useState } from "react";
import {
  ArrowUpDown,
  Heart,
  LayoutGrid,
  List,
  SlidersHorizontal,
  Bookmark,
  Check,
  ChevronDown,
  Search,
  SearchX,
  Share2,
  X,
} from "lucide-react";
import { Cover } from "./Cover";
import {
  bookUrl,
  catalog,
  reservations,
  type Reader,
  type Book,
} from "./reader";

export function ReserveButton({
  reader,
  book,
}: {
  reader: Reader;
  book: Book;
}) {
  const held = reader.reserved(book);
  const waiting = reader.reading.waiting.some((x) => x.id === book.id);
  if (!held && reader.borrowed(book))
    return (
      <button className="reserve held" onClick={() => reader.go(reservations)}>
        <Check aria-hidden />
        На руках
      </button>
    );
  if (!book.available.length && !held)
    return (
      <button
        className="reserve"
        disabled={reader.pending}
        onClick={() =>
          reader.me
            ? reader.update(
                { kind: "wait", book_code: book.id, join: !waiting },
                undefined,
                waiting ? "Вы вышли из очереди" : "Вы в листе ожидания",
              )
            : reader.reserve(book)
        }
      >
        {waiting ? "Выйти из очереди" : "В лист ожидания"}
      </button>
    );
  return (
    <button
      className={"reserve" + (held ? " held" : "")}
      disabled={reader.busy || (!book.available.length && !held)}
      aria-describedby={"title-" + book.id}
      onClick={() => reader.reserve(book)}
    >
      {held ? <Check aria-hidden /> : <Bookmark aria-hidden />}
      {held ? "Моя бронь" : "Забронировать"}
    </button>
  );
}

export function Favorite({ reader, book }: { reader: Reader; book: Book }) {
  const active = reader.favorites.includes(book.id);
  const label = active ? "Убрать из избранного" : "В избранное";
  return (
    <button
      className="favorite"
      aria-label={label + " · " + book.title}
      title={label}
      aria-pressed={active}
      disabled={reader.saving}
      onClick={() => reader.toggleFavorite(book)}
    >
      <Heart aria-hidden fill={active ? "currentColor" : "none"} />
    </button>
  );
}

const normalize = (value: string) => value.toLowerCase().replaceAll("ё", "е");
function ShareSelection({ finder }: { finder: Finder }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [show, toggle] = useState(false);
  const personal = finder.personal || finder.favorites;
  const query = finder.query.trim();
  const unsafe =
    query.length > 180 || /https?:\/\/|\d{32}|[\u0000-\u001f]/i.test(query);
  return (
    <>
      <button
        className="text-link"
        title="Поделиться подборкой"
        aria-label="Поделиться подборкой"
        aria-haspopup="dialog"
        onClick={() => {
          toggle(true);
          dialog.current?.showModal();
        }}
      >
        <Share2 aria-hidden />
      </button>
      <dialog
        className="share-book"
        ref={dialog}
        aria-labelledby="share-catalog"
        onClose={() => toggle(false)}
      >
        <button
          className="close"
          aria-label="Закрыть"
          onClick={() => dialog.current?.close()}
        >
          <X aria-hidden />
        </button>
        <h2 id="share-catalog">Поделиться подборкой</h2>
        {personal ? (
          <p>
            Чтобы поделиться подборкой, отключите «Избранное» и фильтр «Мои
            книги». Личные списки доступны только вам.
          </p>
        ) : unsafe ? (
          <p>
            Уберите адрес сайта, номер билета или слишком длинный запрос из
            строки поиска.
          </p>
        ) : (
          <>
            <p>
              Получатель увидит {query ? <>запрос «{query}», </> : null}фильтры
              и порядок книг. Наличие может измениться.
            </p>
            {show && (
              <CopyLink
                link={selectionLink(catalog, finder)}
                label="Ссылка на подборку"
              />
            )}
          </>
        )}
      </dialog>
    </>
  );
}

type CatalogProps = Readonly<{ reader: Reader }>;
export function Catalog({ reader }: CatalogProps) {
  const { books, error } = reader;
  const { finder, setFinder } = reader;
  const { query, stock: inStock } = finder;
  const { list, sort, expanded } = finder;
  const change = (patch: Partial<typeof finder>) =>
    setFinder((prev) => ({ ...prev, ...patch }));
  const setQuery = (query: string) => change({ query });
  const reset = () => {
    change({
      query: "",
      view: "",
      personal: "",
      stock: false,
      favorites: false,
      genre: "",
      author: "",
      year: "",
      sort: "catalog",
    });
  };
  const fields = {
    genre: {
      label: "Все жанры",
      options: [...new Set(books?.map(genre))].sort(),
    },
    author: {
      label: "Все авторы",
      options: [...new Set(books?.map((b) => b.author))].sort(),
    },
    year: {
      label: "Все годы",
      options: [...new Set(books?.map((b) => String(b.year)))].sort().reverse(),
    },
    view: {
      label: "Все издания в 3D",
      options: ["Твёрдый переплёт", "Мягкая обложка"],
    },
  };
  const personal = {
    label: "Мои книги",
    options: [...Object.values(shelves), "В очереди", "В брони", "На руках"],
  };
  const choices = { ...fields, personal };
  const advanced = (Object.keys(choices) as (keyof typeof choices)[]).filter(
    (k) => k !== "personal" || reader.me,
  );
  function inLibrary(b: Book) {
    if (!reader.me || !finder.personal) return true;
    if (finder.personal === "На руках") return Boolean(reader.borrowed(b));
    if (finder.personal === "В брони") return reader.reserved(b);
    if (finder.personal === "В очереди")
      return reader.reading.waiting.some((w) => w.id === b.id);
    return reader.reading.shelves.some(
      (s) =>
        s.id === b.id &&
        shelves[s.shelf as keyof typeof shelves] === finder.personal,
    );
  }
  const count = advanced.filter((k) => finder[k]).length;
  const search = useRef<HTMLInputElement>(null);
  if (reader.path !== catalog) return null;
  const term = normalize(query.trim());
  const filtered = (books ?? []).filter(
    (b) =>
      (!finder.view ||
        showcase(b)?.hard === (finder.view === "Твёрдый переплёт")) &&
      (!inStock || b.available.length) &&
      (!finder.genre || genre(b) === finder.genre) &&
      (!finder.author || b.author === finder.author) &&
      (!finder.year || String(b.year) === finder.year) &&
      (!finder.favorites || reader.favorites.includes(b.id)) &&
      inLibrary(b) &&
      matches(b, term),
  );
  if (sort === "rating")
    filtered.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  if (sort === "title")
    filtered.sort((a, b) => a.title.localeCompare(b.title, "ru"));
  if (sort === "year") filtered.sort((a, b) => b.year - a.year);
  if (sort === "author")
    filtered.sort((a, b) => a.author.localeCompare(b.author, "ru"));
  function clear() {
    setQuery("");
    search.current?.focus();
  }
  return (
    <>
      <section className="catalog-banner">
        <div className="wrap">
          <div className="catalog-title">
            <h1>Каталог</h1>
            <ShareSelection
              finder={finder}
              key={reader.me?.reader_id ?? "guest"}
            />
          </div>
          <div className="search" role="search">
            <Search aria-hidden />
            <input
              ref={search}
              aria-label="Поиск по каталогу"
              autoComplete="off"
              list="suggestions"
              placeholder="Название, автор, УДК или ISBN"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") clear();
              }}
            />
            <datalist id="suggestions">
              {query &&
                filtered.slice(0, 6).map((b) => (
                  <option key={b.id} value={b.title}>
                    {b.author}
                  </option>
                ))}
            </datalist>
            {query && (
              <button aria-label="Очистить поиск" onClick={clear}>
                <X aria-hidden />
              </button>
            )}
          </div>
        </div>
      </section>
      <div className="wrap collection">
        <div className="filters">
          <h2 aria-live="polite">
            Книги {books && <span>{filtered.length}</span>}
          </h2>
          <button
            className="outline advanced"
            aria-expanded={expanded}
            aria-controls="extra-filters"
            onClick={() => change({ expanded: !expanded })}
          >
            <SlidersHorizontal aria-hidden />
            Фильтры {count || ""}
          </button>
          <button
            className="outline liked"
            aria-pressed={finder.favorites}
            onClick={() => change({ favorites: !finder.favorites })}
          >
            <Heart aria-hidden />
            Избранное
          </button>
          <label className="toggle">
            <input
              type="checkbox"
              checked={inStock}
              onChange={(e) => change({ stock: e.target.checked })}
            />
            Только в наличии
          </label>
          <label className="order">
            <ArrowUpDown aria-hidden />
            <select
              aria-label="Сортировка"
              value={sort}
              onChange={(e) => change({ sort: e.target.value })}
            >
              <option value="catalog">По каталогу</option>
              <option value="rating">По оценке</option>
              <option value="title">По названию</option>
              <option value="author">По автору</option>
              <option value="year">По году</option>
            </select>
            <ChevronDown aria-hidden />
          </label>
          <button
            className="outline layout-mode"
            title={list ? "Плитка" : "Список"}
            aria-label={list ? "Показать плиткой" : "Показать списком"}
            onClick={() => change({ list: !list })}
          >
            {list ? <LayoutGrid aria-hidden /> : <List aria-hidden />}
          </button>
        </div>
        <div id="extra-filters" hidden={!expanded}>
          {advanced.map((k) => (
            <select
              key={k}
              aria-label={choices[k].label}
              value={finder[k]}
              onChange={(e) => change({ [k]: e.target.value })}
            >
              <option value="">{choices[k].label}</option>
              {choices[k].options.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          ))}
          <button className="text-link" onClick={reset}>
            Сбросить всё
          </button>
        </div>
        {!expanded && count > 0 && (
          <div className="active-filters">
            {advanced.map(
              (k) =>
                finder[k] && (
                  <button
                    className="outline"
                    key={k}
                    onClick={() => change({ [k]: "" })}
                  >
                    {finder[k]}
                    <X aria-hidden />
                  </button>
                ),
            )}
          </div>
        )}
        {finder.favorites && !reader.me && (
          <p className="guest-note">
            Гостевое избранное хранится в этом браузере. Войдите для доступа к
            избранному своего аккаунта.
          </p>
        )}
        {!books && !error && (
          <p className="empty loading-books" role="status">
            Загружаем каталог…
          </p>
        )}
        {books && !filtered.length && (
          <div className="empty" role="status">
            <SearchX aria-hidden />
            <h2>
              {books.length ? "Книги не найдены" : "В каталоге пока нет книг"}
            </h2>
            {books.length > 0 && (
              <button
                className="primary"
                onClick={() => {
                  reset();
                  clear();
                }}
              >
                Сбросить поиск и фильтры
              </button>
            )}
          </div>
        )}
        <div className={list ? "shelf list-view" : "shelf"}>
          {filtered.map((book) => {
            const available = book.available.length;
            return (
              <article key={book.id}>
                <Cover book={book} />
                <Favorite reader={reader} book={book} />
                <div className="details">
                  <h3 id={"title-" + book.id}>
                    <a href={bookUrl(book)}>{book.title}</a>
                  </h3>
                  <p>{book.author}</p>
                  <small className="edition">
                    {genre(book)} · {book.year}
                    {showcase(book) && " · 3D"}
                  </small>
                  {book.votes > 0 && (
                    <span className="score">Оценка {book.rating} из 5</span>
                  )}
                  <small className={available ? "stock" : ""}>
                    {available
                      ? "В наличии · " + available + " из " + book.copies
                      : "Все экземпляры заняты"}
                  </small>
                  <ReserveButton reader={reader} book={book} />
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </>
  );
}
