import { createRoot } from "react-dom/client";
import { useEffect, type MouseEvent } from "react";
import { UserRound, LogOut } from "lucide-react";
import { useReader, home, catalog, reservations, bookUrl } from "./reader";
import { Home, BookPage, Missing } from "./Pages";
import { Catalog } from "./Catalog";
import { Reservations } from "./Reservations";
import { ReaderDialog } from "./ReaderDialog";
import "./style.css";

function App() {
  const reader = useReader();
  const { mine, holds, me, open, go, logout, refresh, error, busy } = reader;
  const active =
    holds?.filter((h) => h.state === "held" || h.state === "issued").length ??
    0;
  const { path, books } = reader;
  const isHome = path === home;
  const detail = /^\/site\/books\/[^/]+$/.test(path);
  const book = detail ? books?.find((b) => bookUrl(b) === path) : undefined;
  const title = isHome
    ? "Главная"
    : mine
      ? "Мои брони"
      : path === catalog
        ? "Каталог"
        : detail
          ? (book?.title ?? (books ? "Книга не найдена" : "Книга"))
          : "Страница не найдена";
  useEffect(() => {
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
    const link = (e.target as Element).closest<HTMLAnchorElement>(
      "a[href^='/site/']",
    );
    if (link) {
      e.preventDefault();
      go(link.pathname);
    }
  }
  return (
    <>
      <header onClick={follow}>
        <div className="wrap bar">
          <a className="brand" href={home}>
            БиблиоУчёт
          </a>
          <nav aria-label="Разделы библиотеки">
            <a href={home} aria-current={isHome ? "page" : undefined}>
              Главная
            </a>
            <a
              href={catalog}
              aria-current={
                path === catalog ? "page" : detail ? "location" : undefined
              }
            >
              Каталог
            </a>
            <a href={reservations} aria-current={mine ? "page" : undefined}>
              Мои брони{active > 0 && <b>{active}</b>}
            </a>
          </nav>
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
              {error} <button onClick={refresh}>Обновить</button>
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
      <ReaderDialog reader={reader} />
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
