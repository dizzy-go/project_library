import { useRef, useEffect } from "react";
import { X } from "lucide-react";
import { reservations, type Reader } from "./reader";
import { ReturnCalendar } from "./ReturnCalendar";
import { PhoneInput } from "./PhoneInput";
import { Cover } from "./Cover";

type ReaderDialogProps = Readonly<{ reader: Reader }>;
const passwordHelp =
  "6–25 символов без пробелов. Русские и латинские буквы, цифры и спецсимволы.";
export function ReaderDialog({ reader }: ReaderDialogProps) {
  const {
    me,
    busy,
    action,
    changedHold,
    open,
    submit,
    current,
    selected,
    formError,
    reserved,
  } = reader;
  const dialog = useRef<HTMLDialogElement>(null);
  const mode = changedHold ? "changed" : action?.mode;
  const registering = mode === "register";
  const authenticating = registering || mode === "login";
  const close = () => open(null);
  const held = current && reserved(current);
  const borrowed = current && reader.borrowed(current);
  const unavailable =
    !held && !borrowed && current && !current.available.length;
  const waiting =
    unavailable && reader.reading.waiting.some((w) => w.id === current.id);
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
            {changedHold
              ? "Бронь №" + changedHold.id
              : action.mode === "verify"
                ? "Проверка статуса"
                : action.mode === "cancel"
                  ? "Отменить бронь №" + action.hold.id + "?"
                  : registering
                    ? "Регистрация"
                    : mode === "login"
                      ? "Вход для читателей"
                      : unavailable
                        ? "Лист ожидания"
                        : borrowed
                          ? "Книга на руках"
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
                {mode === "confirm" &&
                  current?.available[0] &&
                  !held &&
                  !borrowed && <small>Экземпляр {current.available[0]}</small>}
              </div>
            </div>
          )}
          {authenticating ? (
            <>
              {registering ? (
                <>
                  <p>
                    {selected
                      ? (unavailable
                          ? "После регистрации можно встать в очередь за книгой «"
                          : "После регистрации подтвердите бронь на книгу «") +
                        selected.title +
                        "»."
                      : "Читательский билет появится в личном кабинете."}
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
                  <PhoneInput />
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
                  title={registering ? passwordHelp : undefined}
                  aria-describedby={registering ? "password-help" : undefined}
                  required
                />
              </label>
              {registering && <small id="password-help">{passwordHelp}</small>}
            </>
          ) : changedHold ? (
            <p role="status">
              «{changedHold.title}».{" "}
              {changedHold.state === "issued"
                ? "Книга уже выдана. Срок возврата указан в кабинете."
                : changedHold.state === "expired"
                  ? "Срок брони истёк."
                  : changedHold.state === "returned"
                    ? "Книга уже возвращена."
                    : "Бронь уже отменена."}
            </p>
          ) : action.mode === "verify" ? (
            <>
              <p>
                «{action.title}» ·{" "}
                {action.target.kind === "cancel"
                  ? "Отмена брони №" + action.target.id
                  : action.target.kind === "wait"
                    ? "Лист ожидания"
                    : "Экземпляр " + action.target.copy}
              </p>
              <p role="status">
                {busy
                  ? "Сверяем данные с библиотекой…"
                  : reader.error
                    ? "Не удалось обновить данные. Когда связь восстановится, проверьте статус. Повторно отправлять запрос не нужно."
                    : "В кабинете пока нет подтверждения. Проверьте статус ещё раз через минуту."}
              </p>
            </>
          ) : action.mode === "cancel" ? (
            <p>
              Книга «{action.hold.title}» снова станет доступна другим
              читателям.
            </p>
          ) : !current ? (
            <p role="status">Издание больше не доступно в каталоге.</p>
          ) : held ? (
            <p>У вас уже есть бронь на эту книгу.</p>
          ) : borrowed ? (
            <p>Книга уже у вас. Срок возврата можно проверить в кабинете.</p>
          ) : unavailable ? (
            <>
              <input type="hidden" name="wait" value="1" />
              <p role="status">
                {waiting
                  ? "Вы уже в листе ожидания."
                  : "Все экземпляры заняты. В кабинете появится сообщение, когда книгу можно будет забронировать."}
              </p>
            </>
          ) : (
            <ReturnCalendar />
          )}
          {!changedHold && formError && <p role="alert">{formError}</p>}
          <button
            className="primary"
            aria-describedby={
              mode === "confirm" &&
              current &&
              !held &&
              !borrowed &&
              !unavailable
                ? "pickup-terms"
                : undefined
            }
            disabled={busy || (mode === "confirm" && (!current || !me))}
          >
            {busy
              ? "Подождите…"
              : changedHold
                ? "Понятно"
                : mode === "verify"
                  ? "Проверить статус"
                  : registering
                    ? "Зарегистрироваться"
                    : mode === "login"
                      ? "Войти"
                      : mode === "cancel"
                        ? "Да, отменить"
                        : held
                          ? "Моя бронь"
                          : borrowed || waiting
                            ? "Открыть кабинет"
                            : unavailable
                              ? "Встать в очередь"
                              : "Подтвердить бронь"}
          </button>
          {mode === "verify" && (
            <button
              type="button"
              className="switch-mode"
              disabled={busy}
              onClick={() => {
                close();
                reader.go(reservations);
              }}
            >
              Открыть кабинет
            </button>
          )}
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
