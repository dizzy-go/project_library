import { createRoot } from "react-dom/client";
import { useState } from "react";
import { LibraryBig, Bookmark, UserRound, LogOut } from "lucide-react";
import { useReader } from "./reader";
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
  const [catalogKey, resetCatalog] = useState(0);
  return (
    <>
      <header>
        <div className="wrap bar">
          <button
            className="brand"
            onClick={() => {
              go(false);
              resetCatalog((n) => n + 1);
            }}
          >
            БиблиоУчёт
          </button>
          <nav aria-label="Разделы библиотеки">
            <button
              aria-current={!mine ? "page" : undefined}
              onClick={() => go(false)}
            >
              <LibraryBig aria-hidden />
              Каталог
            </button>
            <button
              aria-current={mine ? "page" : undefined}
              onClick={() => go(true)}
            >
              <Bookmark aria-hidden />
              Мои брони{active > 0 && <b>{active}</b>}
            </button>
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
      <main>
        {error && (
          <div className="wrap">
            <p role="alert">
              {error} <button onClick={refresh}>Обновить</button>
            </p>
          </div>
        )}
        <Catalog key={catalogKey} reader={reader} />
        {mine && <Reservations reader={reader} />}
      </main>
      <ReaderDialog reader={reader} />
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
