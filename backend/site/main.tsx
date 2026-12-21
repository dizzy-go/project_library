import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState, FormEvent } from "react";
import {
  LibraryBig,
  BookOpen,
  Bookmark,
  UserRound,
  ArrowUpDown,
  Search,
  X,
  LogOut,
  Check,
  RefreshCw,
  Clock3,
  Ship,
  Feather,
  Spade,
  Castle,
  Theater,
  TreePine,
  Flower2,
  Mountain,
  Sun,
  MoonStar,
  Bird,
  Anchor,
} from "lucide-react";
import "./style.css";
type Book = {
  id: string;
  title: string;
  author: string;
  year: number;
  udk: string;
  copies: number;
  available: string[];
};
type Hold = {
  id: number;
  title: string;
  author: string;
  book_code: string;
  state: "held" | "cancelled" | "issued" | "expired" | "returned";
  expires_at: string;
  due_date: string;
};
type Account = { login: string; reader_id: string; role: string };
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
const colors = [
  "#9c4738",
  "#245c56",
  "#2b3c58",
  "#835327",
  "#4f5437",
  "#613c4d",
  "#3e6274",
  "#73372a",
];
function Cover({ book: b }: { book: Book }) {
  const num = (parseInt(b.id.replace(/\D/g, "")) || b.title.length) - 1;
  const Emblem = [
    Ship,
    Feather,
    Spade,
    Castle,
    Theater,
    TreePine,
    Flower2,
    Mountain,
    Sun,
    MoonStar,
    Bird,
    Anchor,
  ][Math.abs(num) % 12];
  return (
    <div
      aria-hidden
      className="cover"
      style={{ backgroundColor: colors[Math.abs(num) % colors.length] }}
    >
      <div className="frame">
        <small>{b.author}</small>
        <strong
          style={{
            fontSize:
              b.title.length > 25
                ? "9cqw"
                : b.title.length > 16
                  ? "11cqw"
                  : "13cqw",
          }}
        >
          {b.title}
        </strong>
        <Emblem strokeWidth={1} />
        <span>✦</span>
      </div>
    </div>
  );
}
async function request(path: string, body?: object) {
  const token = sessionStorage.getItem("ticket");
  const response = await fetch("/api/v1/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 204) return;
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401) sessionStorage.removeItem("ticket");
    throw Error(data.message || "Запрос не выполнен");
  }
  return data;
}
function App() {
  const [books, setBooks] = useState<Book[]>([]),
    [holds, setHolds] = useState<Hold[]>([]);
  const [me, setMe] = useState<Account | null>(null),
    [mine, setMine] = useState(false),
    [busy, setBusy] = useState(false);
  const [query, setQuery] = useState(""),
    [inStock, setStock] = useState(false),
    [sort, setSort] = useState("catalog");
  const [selected, select] = useState<Book | null>(null),
    [mode, modal] = useState<"login" | "confirm" | "cancel" | null>(null);
  const [cancelId, setCancel] = useState(0),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const version = useRef(0);
  const current = selected && books.find((b) => b.id === selected.id);
  const active = holds.filter(
    (h) => h.state === "held" || h.state === "issued",
  );
  const reserved = (b: Book) =>
    holds.find(
      (h) => h.state === "held" && h.title === b.title && h.author === b.author,
    );
  function failed(e: unknown) {
    if (!sessionStorage.getItem("ticket")) {
      setMe(null);
      setHolds([]);
    }
    setError(
      e instanceof Error && e.message !== "Failed to fetch"
        ? e.message
        : "Нет связи с библиотекой. Попробуйте обновить страницу.",
    );
  }
  async function refresh() {
    const n = ++version.current;
    try {
      const catalog = await request("catalog");
      if (n !== version.current) return;
      setBooks(catalog.items);
      if (sessionStorage.getItem("ticket")) {
        const user = await request("auth/me");
        const data = await request("reservations");
        if (n === version.current) {
          setMe(user);
          setHolds(data.items);
        }
      }
    } catch (e) {
      if (n === version.current) failed(e);
    }
  }
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 20000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  useEffect(() => {
    if (mode) {
      dialog.current?.showModal();
    } else dialog.current?.close();
  }, [mode]);
  function close() {
    modal(null);
    setError("");
    select(null);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (mode === "login") {
        const u = await request("auth/login", Object.fromEntries(form));
        sessionStorage.setItem("ticket", u.token);
        if (u.role !== "reader") {
          try {
            await request("auth/logout", {});
          } finally {
            sessionStorage.removeItem("ticket");
          }
          throw Error(
            "Для бронирования войдите с читательским билетом. Рабочее место библиотекаря доступно в 1С.",
          );
        }
        setMe(u);
        modal(current ? "confirm" : null);
      } else if (mode === "confirm" && current?.available.length) {
        const h = await request("reservations", {
          book_code: current.available[0],
        });
        setNotice(
          "Бронь №" +
            h.id +
            " оформлена. Назовите номер библиотекарю при получении.",
        );
        setMine(true);
        close();
        window.scrollTo(0, 0);
      } else if (mode === "cancel") {
        await request("reservations/" + cancelId + "/cancel", {});
        setNotice("Бронь №" + cancelId + " отменена.");
        close();
      }
    } catch (e) {
      failed(e);
    } finally {
      await refresh();
      setBusy(false);
    }
  }
  async function logout() {
    try {
      await request("auth/logout", {});
    } catch (e) {
      failed(e);
    } finally {
      version.current++;
      sessionStorage.removeItem("ticket");
      setMe(null);
      setHolds([]);
      setMine(false);
      setNotice("");
    }
  }
  const filtered = books.filter(
    (b) =>
      (!inStock || b.available.length) &&
      [b.title, b.author, b.udk, b.id]
        .join(" ")
        .toLowerCase()
        .replaceAll("ё", "е")
        .includes(query.trim().toLowerCase().replaceAll("ё", "е")),
  );
  if (sort === "title")
    filtered.sort((a, b) => a.title.localeCompare(b.title, "ru"));
  if (sort === "year") filtered.sort((a, b) => b.year - a.year);
  if (sort === "author")
    filtered.sort((a, b) => a.author.localeCompare(b.author, "ru"));
  function go(v: boolean) {
    setNotice("");
    setError("");
    setMine(v);
    if (v && !me) modal("login");
    else refresh();
  }
  const n = filtered.length;
  return (
    <>
      <header>
        <div className="wrap bar">
          <button
            className="brand"
            onClick={() => {
              go(false);
              setQuery("");
              setStock(false);
            }}
          >
            <BookOpen />
            БиблиоУчёт
          </button>
          <nav>
            <button className={!mine ? "on" : ""} onClick={() => go(false)}>
              <LibraryBig />
              Каталог
            </button>
            <button className={mine ? "on" : ""} onClick={() => go(true)}>
              <Bookmark />
              Мои брони{active.length > 0 && <b>{active.length}</b>}
            </button>
          </nav>
          {me ? (
            <button className="account" onClick={logout} title="Выйти">
              <LogOut />
              {me.reader_id} · Выйти
            </button>
          ) : (
            <button className="account" onClick={() => modal("login")}>
              <UserRound />
              Войти
            </button>
          )}
        </div>
      </header>
      <main className="wrap">
        {error && !mode && (
          <p role="alert">
            {error}{" "}
            <button
              onClick={() => {
                setError("");
                refresh();
              }}
            >
              Обновить
            </button>
          </p>
        )}
        {!mine ? (
          <>
            <section className="hero">
              <h1>Каталог библиотеки</h1>
              <p>Выберите книгу и забронируйте её на 48 часов</p>
              <label className="search">
                <Search />
                <input
                  placeholder="Название, автор или УДК"
                  aria-label="Поиск по каталогу"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {query && (
                  <button aria-label="Очистить" onClick={() => setQuery("")}>
                    <X />
                  </button>
                )}
              </label>
            </section>
            <div className="filters">
              <h2>
                Книги <span>{n}</span>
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
                <ArrowUpDown />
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
              </label>
            </div>
            {!n && !error && (
              <p className="empty">
                {books.length
                  ? "Книг по этому запросу нет. Измените поиск или фильтр."
                  : "Загружаем каталог…"}
              </p>
            )}
            <div className="shelf">
              {filtered.map((b) => (
                <article key={b.id}>
                  <Cover book={b} />
                  <h3>{b.title}</h3>
                  <p>{b.author}</p>
                  <small className={b.available.length ? "stock" : ""}>
                    {b.available.length
                      ? "В наличии · " + b.available.length + " из " + b.copies
                      : "Все экземпляры заняты"}
                  </small>
                  <button
                    disabled={!b.available.length && !reserved(b)}
                    className="reserve"
                    onClick={() => {
                      if (reserved(b)) {
                        go(true);
                        return;
                      }
                      select(b);
                      setError("");
                      modal(me ? "confirm" : "login");
                    }}
                  >
                    {reserved(b) ? <Check /> : <Bookmark />}
                    {reserved(b) ? "Моя бронь" : "Забронировать"}
                  </button>
                </article>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="heading">
              <h1>Мои брони</h1>
              <button
                onClick={() => {
                  setError("");
                  refresh();
                }}
              >
                <RefreshCw />
                Обновить
              </button>
            </div>
            {notice && (
              <p className="notice" role="status">
                {notice}
              </p>
            )}
            {!me || !holds.length ? (
              <div className="empty">
                <Bookmark />
                <h2>
                  {me
                    ? "Здесь появятся ваши брони"
                    : "Войдите по читательскому билету"}
                </h2>
                <button className="primary" onClick={() => go(!me)}>
                  {me ? "Открыть каталог" : "Войти"}
                </button>
              </div>
            ) : (
              holds.map((h) => (
                <section className="row" key={h.id}>
                  <div>
                    <small>
                      №{h.id} · Экземпляр {h.book_code}
                    </small>
                    <h3>{h.title}</h3>
                    <p>{h.author}</p>
                  </div>
                  <div>
                    <strong>{labels[h.state]}</strong>
                    <p>
                      {h.state === "held"
                        ? "Заберите до " + date(h.expires_at) + " (мск)"
                        : h.state === "issued"
                          ? "Верните до " +
                            h.due_date
                              .slice(0, 10)
                              .split("-")
                              .reverse()
                              .join(".")
                          : ""}
                    </p>
                  </div>
                  {h.state === "held" && (
                    <button
                      onClick={() => {
                        setCancel(h.id);
                        modal("cancel");
                      }}
                    >
                      Отменить бронь
                    </button>
                  )}
                </section>
              ))
            )}
          </>
        )}
      </main>
      <dialog
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) close();
        }}
        aria-labelledby="modal-title"
      >
        {mode && (
          <form key={mode} onSubmit={submit}>
            <button
              className="close"
              type="button"
              aria-label="Закрыть"
              disabled={busy}
              onClick={close}
            >
              <X />
            </button>
            <h2 id="modal-title">
              {mode === "login"
                ? "Вход для читателей"
                : mode === "cancel"
                  ? "Отменить бронь №" + cancelId + "?"
                  : "Бронирование"}
            </h2>
            {current && (
              <p className="summary">
                <b>{current.title}</b>
                <br />
                {current.author} · {current.year} г.
              </p>
            )}
            {mode === "login" ? (
              <>
                <p>Логин и пароль выдаёт библиотекарь.</p>
                <label>
                  Логин
                  <input autoComplete="username" name="login" required />
                </label>
                <label>
                  Пароль
                  <input
                    autoComplete="current-password"
                    name="password"
                    type="password"
                    required
                  />
                </label>
              </>
            ) : mode === "cancel" ? (
              <p>Экземпляр снова станет доступен другим читателям.</p>
            ) : (
              <>
                <p>
                  Билет {me?.reader_id} · Экземпляр{" "}
                  {current?.available[0] || "недоступен"}
                </p>
                <p>
                  <Clock3 /> Книга будет ждать вас 48 часов. Для получения
                  покажите билет библиотекарю.
                </p>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <button
              className="primary"
              disabled={
                busy || (mode === "confirm" && !current?.available.length)
              }
            >
              {busy
                ? "Подождите…"
                : mode === "login"
                  ? "Войти"
                  : mode === "cancel"
                    ? "Да, отменить"
                    : "Подтвердить бронь"}
            </button>
          </form>
        )}
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
