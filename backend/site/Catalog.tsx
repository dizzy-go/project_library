import { useRef, useState } from "react";
import {
  ArrowUpDown,
  Bookmark,
  Check,
  ChevronDown,
  Search,
  SearchX,
  X,
} from "lucide-react";
import { Cover } from "./Cover";
import type { Reader } from "./reader";

const normalize = (value: string) => value.toLowerCase().replaceAll("ё", "е");
type CatalogProps = Readonly<{ reader: Reader }>;
export function Catalog({ reader }: CatalogProps) {
  const { books, reserve, reserved, error, busy } = reader;
  const [query, setQuery] = useState("");
  const [inStock, setStock] = useState(false);
  const [sort, setSort] = useState("catalog");
  const search = useRef<HTMLInputElement>(null);
  const term = normalize(query.trim());
  const filtered = (books ?? []).filter(
    (b) =>
      (!inStock || b.available.length) &&
      normalize([b.title, b.author, b.udk, b.id].join(" ")).includes(term),
  );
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
    <div hidden={reader.mine}>
      <section className="hero">
        <div className="wrap">
          <h1>Каталог библиотеки</h1>
          <p>Выберите книгу и забронируйте её на 48 часов</p>
          <div className="search" role="search">
            <Search aria-hidden />
            <input
              ref={search}
              aria-label="Поиск по каталогу"
              placeholder="Название, автор или УДК"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") clear();
              }}
            />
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
          <label className="toggle">
            <input
              type="checkbox"
              checked={inStock}
              onChange={(e) => setStock(e.target.checked)}
            />
            Только в наличии
          </label>
          <label className="order">
            <ArrowUpDown aria-hidden />
            <select
              aria-label="Сортировка"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="catalog">По каталогу</option>
              <option value="title">По названию</option>
              <option value="author">По автору</option>
              <option value="year">По году</option>
            </select>
            <ChevronDown aria-hidden />
          </label>
        </div>
        {!books && !error && (
          <p className="empty" role="status">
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
                  setStock(false);
                  clear();
                }}
              >
                Сбросить поиск и фильтр
              </button>
            )}
          </div>
        )}
        <div className="shelf">
          {filtered.map((book) => {
            const held = reserved(book);
            const available = book.available.length;
            return (
              <article key={book.id}>
                <Cover book={book} />
                <div className="details">
                  <h3 id={"title-" + book.id}>{book.title}</h3>
                  <p>{book.author}</p>
                  <small className={available ? "stock" : ""}>
                    {available
                      ? "В наличии · " + available + " из " + book.copies
                      : "Все экземпляры заняты"}
                  </small>
                  <button
                    className={"reserve" + (held ? " held" : "")}
                    disabled={busy || (!available && !held)}
                    aria-describedby={"title-" + book.id}
                    onClick={() => reserve(book)}
                  >
                    {held ? <Check aria-hidden /> : <Bookmark aria-hidden />}
                    {held ? "Моя бронь" : "Забронировать"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
