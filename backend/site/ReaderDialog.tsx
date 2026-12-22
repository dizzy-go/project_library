import { useRef, useEffect } from "react";
import { X } from "lucide-react";
import type { Reader } from "./reader";
import { ReturnCalendar } from "./ReturnCalendar";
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
          className={
            registering
              ? "registration"
              : mode === "confirm"
                ? "booking"
                : undefined
          }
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
                  {selected.author}, {selected.year} г.
                </p>
                {mode === "confirm" && current?.available[0] && !held && (
                  <small>Экземпляр {current.available[0]}</small>
                )}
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
                  minLength={registering ? 6 : undefined}
                  maxLength={registering ? 25 : 128}
                  pattern={registering ? "[!-~А-Яа-яЁё№]{6,25}" : undefined}
                  title={
                    registering
                      ? "От 6 до 25 символов без пробелов. Используйте русские и латинские буквы, цифры или знаки клавиатуры."
                      : undefined
                  }
                  aria-describedby={registering ? "password-help" : undefined}
                  required
                />
              </label>
              {registering && (
                <small id="password-help">
                  От 6 до 25 символов без пробелов. Подойдут русские и латинские
                  буквы, цифры и знаки вроде !, @, # или №.
                </small>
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
            <ReturnCalendar />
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
