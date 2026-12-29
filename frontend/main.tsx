import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import {
  Bookmark,
  House,
  Library,
  LogOut,
  Menu,
  UserRound,
  X,
} from "lucide-react";
import {
  useReader,
  home,
  catalog,
  reservations,
  bookUrl,
  isBookPath,
} from "./reader";
import { Home, BookPage, Missing } from "./Pages";
import { Catalog } from "./Catalog";
import { Reservations } from "./Reservations";
import { ReaderDialog } from "./ReaderDialog";
import { ThemePicker } from "./ThemePicker";
import "./style.css";
import "./themes.css";
import "./library.css";
import "./desk.css";
import { InventoryEntry } from "./InventoryEntry";
import { Commands } from "./Search";

function Navigation({ path, active }: { path: string; active: number }) {
  const [expanded, setExpanded] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!expanded) return;
    const compact = window.matchMedia("(max-width: 760px)");
    const close = () => setExpanded(false);
    function outside(event: Event) {
      if (!nav.current?.contains(event.target as Node)) close();
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        close();
        toggle.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    compact.addEventListener("change", close);
    window.addEventListener("popstate", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
      compact.removeEventListener("change", close);
      window.removeEventListener("popstate", close);
    };
  }, [expanded]);

  return (
    <nav ref={nav} aria-label="Разделы библиотеки">
      <button
        ref={toggle}
        className="menu-toggle"
        aria-label={expanded ? "Закрыть меню" : "Открыть меню"}
        aria-expanded={expanded}
        aria-controls="section-links"
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? <X aria-hidden /> : <Menu aria-hidden />}
      </button>
      <div
        id="section-links"
        className="nav-links"
        onClick={() => setExpanded(false)}
      >
        <a href={home} aria-current={path === home ? "page" : undefined}>
          <House aria-hidden />
          Главная
        </a>
        <a
          href={catalog}
          aria-current={
            path === catalog
              ? "page"
              : isBookPath(path)
                ? "location"
                : undefined
          }
        >
          <Library aria-hidden />
          Каталог
        </a>
        <a
          href={reservations}
          aria-current={path === reservations ? "page" : undefined}
        >
          <Bookmark aria-hidden />
          Кабинет{active > 0 && <b>{active}</b>}
        </a>
      </div>
    </nav>
  );
}

function App() {
  const reader = useReader();
  const { mine, me, open, go, logout, refresh, error, busy } = reader;
  const active = reader.activeCount;
  const { path, books } = reader;
  const isHome = path === home;
  const detail = isBookPath(path);
  const book = detail ? books?.find((b) => bookUrl(b) === path) : undefined;
  const title = isHome
    ? "Главная"
    : mine
      ? "Кабинет"
      : path === catalog
        ? "Каталог"
        : detail
          ? (book?.title ?? (books ? "Книга не найдена" : "Книга"))
          : "Страница не найдена";
  useEffect(() => {
    const main = document.querySelector("main");
    if (
      main &&
      matchMedia("(prefers-reduced-motion:no-preference)").matches &&
      document.documentElement.dataset.motion === "on"
    )
      main.animate(
        [
          { opacity: 0.68, transform: "translateY(4px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 170, easing: "ease-out" },
      );
    document.title = title + " — БиблиоУчёт";
  }, [title]);
  function follow(e: MouseEvent) {
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.altKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.metaKey
    )
      return;
    const href = (e.target as Element).closest("a")?.getAttribute("href");
    if (href?.startsWith(home)) {
      e.preventDefault();
      if (
        href === catalog &&
        detail &&
        (e.target as Element).closest("a.back") &&
        reader.returnToCatalog()
      )
        return;
      if (href === catalog && isHome) reader.findBooks();
      else go(href);
    }
  }
  return (
    <>
      <header onClick={follow}>
        <div className="wrap bar">
          <a className="brand" href={home}>
            БиблиоУчёт
          </a>
          <Navigation path={path} active={active} />
          <ThemePicker />
          <Commands reader={reader} />
          {me ? (
            <button className="account" disabled={busy} onClick={logout}>
              <LogOut aria-hidden />
              Выйти
            </button>
          ) : (
            <div className="account-actions">
              <button
                className="signup"
                disabled={busy}
                onClick={() => open({ mode: "register" })}
              >
                Регистрация
              </button>
              <button
                className="account"
                disabled={busy}
                onClick={() => open({ mode: "login" })}
              >
                <UserRound aria-hidden />
                Войти
              </button>
            </div>
          )}
        </div>
      </header>
      <main onClick={follow} tabIndex={-1}>
        {error && (
          <div className="wrap">
            <p role="alert">
              {error}{" "}
              {reader.sessionExpired ? (
                <button onClick={() => open({ mode: "login" })}>
                  Войти снова
                </button>
              ) : (
                <button onClick={refresh}>Обновить</button>
              )}
            </p>
          </div>
        )}
        {isHome && <Home reader={reader} />}
        <Catalog reader={reader} />
        {mine && <Reservations reader={reader} />}
        {detail &&
          (book ? (
            <BookPage book={book} reader={reader} />
          ) : books ? (
            <Missing book />
          ) : (
            !error && (
              <p className="empty" role="status">
                Загружаем книгу…
              </p>
            )
          ))}
        {!isHome && !mine && !detail && path !== catalog && <Missing />}
      </main>
      {reader.feedback && (
        <div role="status" className="feedback">
          {reader.feedback}
        </div>
      )}
      {!me && isHome && <InventoryEntry />}
      <ReaderDialog reader={reader} />
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
