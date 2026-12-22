import { useRef, useEffect } from "react";
import { Clock3, X } from "lucide-react";
import type { Reader } from "./reader";
import { Cover } from "./Cover";

type ReaderDialogProps = Readonly<{ reader: Reader }>;
export function ReaderDialog({ reader }: ReaderDialogProps) {
  const {
    me,
    busy,
    action,
    open,
    submit,
    current,
    selected,
    formError,
    reserved,
  } = reader;
  const dialog = useRef<HTMLDialogElement>(null);
  const mode = action?.mode;
  const close = () => open(null);
  const held = current && reserved(current);
  const unavailable = !held && !current?.available.length;
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (mode) {
      if (!el.open) el.showModal();
      el.querySelector<HTMLElement>(mode === "login" ? "input" : "h2")?.focus();
    } else el.close();
  }, [mode]);
  return (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      aria-labelledby="modal-title"
    >
      {action && (
        <form key={mode} onSubmit={submit}>
          <button
            className="close"
            type="button"
            aria-label="Закрыть"
            disabled={busy}
            onClick={close}
          >
            <X aria-hidden />
          </button>
          <h2 id="modal-title" tabIndex={-1}>
            {action.mode === "cancel"
              ? "Отменить бронь №" + action.hold.id + "?"
              : mode === "login"
                ? "Вход для читателей"
                : "Бронирование"}
          </h2>
          {selected && (
            <div className="summary">
              <Cover book={selected} />
              <div>
                <h3>{selected.title}</h3>
                <p>
                  {selected.author}, {selected.year} г.
                </p>
              </div>
            </div>
          )}
          {action.mode === "login" ? (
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
          ) : action.mode === "cancel" ? (
            <p>
              Книга «{action.hold.title}» снова станет доступна другим
              читателям.
            </p>
          ) : held ? (
            <p>У вас уже есть бронь на эту книгу.</p>
          ) : unavailable ? (
            <p role="status">Свободных экземпляров больше нет.</p>
          ) : (
            <>
              <p>
                Билет {me?.reader_id} · Экземпляр {current?.available[0]}
              </p>
              <p className="hint">
                <Clock3 aria-hidden />
                Книга будет ждать вас 48 часов. Для получения покажите билет
                библиотекарю.
              </p>
            </>
          )}
          {formError && <p role="alert">{formError}</p>}
          <button
            className="primary"
            disabled={busy || (mode === "confirm" && (unavailable || !me))}
          >
            {busy
              ? "Подождите…"
              : mode === "login"
                ? "Войти"
                : mode === "cancel"
                  ? "Да, отменить"
                  : held
                    ? "Моя бронь"
                    : "Подтвердить бронь"}
          </button>
        </form>
      )}
    </dialog>
  );
}
