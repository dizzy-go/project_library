import { useRef, useEffect, useState } from "react";
import { Clock3, X } from "lucide-react";
import type { Reader } from "./reader";
import { Cover } from "./Cover";

type ReaderDialogProps = Readonly<{ reader: Reader }>;
function Term() {
  const [days, setDays] = useState(2);
  const end = new Date(Date.now() + days * 86400000).toLocaleString("ru-RU", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Moscow",
  });
  const plural = new Intl.PluralRules("ru");
  return (
    <>
      <label>
        Срок брони
        <select
          name="days"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
        >
          {Array.from({ length: 30 }, (_, index) => {
            const n = index + 1;
            const unit = plural.select(n);
            return (
              <option key={n} value={n}>
                {n} {unit === "one" ? "день" : unit === "few" ? "дня" : "дней"}
              </option>
            );
          })}
        </select>
      </label>
      <p className="hint" aria-live="polite">
        <Clock3 aria-hidden />
        Заберите книгу до {end} (мск). При получении покажите читательский
        билет.
      </p>
    </>
  );
}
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
  const registering = mode === "register";
  const authenticating = registering || mode === "login";
  const close = () => open(null);
  const held = current && reserved(current);
  const unavailable = !held && !current?.available.length;
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (mode) {
      if (!el.open) el.showModal();
      el.scrollTop = 0;
      el.querySelector<HTMLElement>(authenticating ? "input" : "h2")?.focus({
        preventScroll: true,
      });
    } else el.close();
  }, [mode, authenticating]);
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
        <form
          key={mode}
          onSubmit={submit}
          className={registering ? "registration" : undefined}
        >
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
              : registering
                ? "Регистрация"
                : mode === "login"
                  ? "Вход для читателей"
                  : "Бронирование"}
          </h2>
          {selected && !registering && (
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
          {authenticating ? (
            <>
              {registering ? (
                <>
                  <p>
                    {selected
                      ? "После регистрации вы сможете подтвердить бронь на книгу «" +
                        selected.title +
                        "»."
                      : "Создадим читательский билет и сразу откроем личный кабинет."}
                  </p>
                  <label>
                    ФИО
                    <input
                      name="fio"
                      autoComplete="name"
                      placeholder="Фамилия Имя Отчество"
                      maxLength={150}
                      required
                    />
                  </label>
                  <label>
                    Телефон
                    <input
                      type="tel"
                      name="phone"
                      autoComplete="tel"
                      placeholder="+7 (___) ___-__-__"
                      maxLength={32}
                      required
                    />
                  </label>
                  <label>
                    Электронная почта
                    <input
                      type="email"
                      name="email"
                      autoComplete="email"
                      placeholder="name@example.ru"
                      maxLength={254}
                      required
                    />
                  </label>
                </>
              ) : (
                <label>
                  Телефон, почта или логин
                  <input
                    autoComplete="username"
                    name="login"
                    maxLength={254}
                    required
                  />
                </label>
              )}
              <label>
                Пароль
                <input
                  autoComplete={
                    registering ? "new-password" : "current-password"
                  }
                  name="password"
                  type="password"
                  minLength={registering ? 10 : undefined}
                  maxLength={128}
                  aria-describedby={registering ? "password-help" : undefined}
                  required
                />
              </label>
              {registering && (
                <small id="password-help">От 10 до 128 символов</small>
              )}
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
              <Term />
            </>
          )}
          {formError && <p role="alert">{formError}</p>}
          <button
            className="primary"
            disabled={busy || (mode === "confirm" && (unavailable || !me))}
          >
            {busy
              ? "Подождите…"
              : registering
                ? "Зарегистрироваться"
                : mode === "login"
                  ? "Войти"
                  : mode === "cancel"
                    ? "Да, отменить"
                    : held
                      ? "Моя бронь"
                      : "Подтвердить бронь"}
          </button>
          {authenticating && (
            <button
              type="button"
              className="switch-mode"
              disabled={busy}
              onClick={() =>
                open({
                  mode: registering ? "login" : "register",
                  book: selected,
                })
              }
            >
              {registering ? "Уже есть аккаунт? Войти" : "Зарегистрироваться"}
            </button>
          )}
        </form>
      )}
    </dialog>
  );
}
