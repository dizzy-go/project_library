import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal, flushSync } from "react-dom";
import { QRCodeSVG } from "qrcode.react";
import { Printer, Download, X, ScanLine } from "lucide-react";
import { request, RequestError } from "./reader";
import { downloadCSV } from "./csv";
import {
  states,
  indexCopies,
  scanMatches,
  printCode,
  problem,
  type Copy,
  type Snapshot,
} from "./stockCheck";
import { ScanList } from "./ScanList";
import "./inventory.css";

const size = 10;
const time = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Europe/Moscow",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
export default function Inventory({ close }: { close: () => void }) {
  const modal = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<Snapshot>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [seen, mark] = useState(new Set<string>());
  const [discard, confirmDiscard] = useState(false);
  const [warning, warn] = useState(false);
  const exit = () => modal.current?.close();
  function finish() {
    if (seen.size) confirmDiscard(true);
    else exit();
  }
  useEffect(() => {
    const el = modal.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (!data) return;
    let timer: number;
    function reset() {
      warn(false);
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        warn(true);
        timer = window.setTimeout(exit, 60000);
      }, 14 * 60000);
    }
    reset();
    window.addEventListener("keydown", reset);
    window.addEventListener("pointerdown", reset);
    window.addEventListener("pagehide", exit);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", reset);
      window.removeEventListener("pointerdown", reset);
      window.removeEventListener("pagehide", exit);
    };
  }, [data]);
  async function load(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const credentials = Object.fromEntries(new FormData(form));
    form.reset();
    setBusy(true);
    setError("");
    try {
      const { token } = await request<{ token: string }>(
        "auth/login",
        credentials,
        null,
      );
      try {
        const result = await request<Snapshot>(
          "staff/inventory",
          undefined,
          token,
        );
        setData(result);
      } finally {
        // A stocktake is a local snapshot. Never keep a staff session in reader storage.
        await request("auth/logout", {}, token).catch((err) => {
          if (!(err instanceof RequestError && err.status === 401))
            setError(
              "Сервер не подтвердил выход. Токен не сохранён в браузере.",
            );
        });
      }
    } catch (err) {
      setError(
        err instanceof RequestError
          ? err.status === 403
            ? "Нужны права библиотекаря или заведующего."
            : err.message
          : "Не удалось получить фонд. Проверьте подключение и повторите вход.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={modal}
      className={"stocktake" + (data ? " wide" : "")}
      aria-labelledby="stock-heading"
      onCancel={(e) => {
        e.preventDefault();
        finish();
      }}
      onClose={close}
    >
      <button className="close" aria-label="Закрыть сверку" onClick={finish}>
        <X aria-hidden />
      </button>
      <h2 id="stock-heading">Сверка фонда</h2>
      {error && <p role="alert">{error}</p>}
      {warning && (
        <p role="alert">
          Через минуту отметки будут удалены.{" "}
          <button onClick={() => warn(false)}>Продолжить</button>
        </p>
      )}
      {discard && (
        <div className="stock-confirm" role="alert">
          Закрыть сверку и удалить отметки? Сохраните CSV, если нужен отчёт.
          <div>
            <button
              autoFocus
              className="primary"
              onClick={() => confirmDiscard(false)}
            >
              Продолжить
            </button>
            <button onClick={exit}>Закрыть и удалить</button>
          </div>
        </div>
      )}
      {data ? (
        <CheckList data={data} seen={seen} mark={mark} />
      ) : (
        <form onSubmit={load}>
          <p>
            Войдите как библиотекарь или заведующий. После загрузки списка сайт
            завершит служебный сеанс.
          </p>
          <label>
            Логин сотрудника
            <input
              name="login"
              autoComplete="username"
              required
              maxLength={254}
            />
          </label>
          <label>
            Пароль
            <input
              name="password"
              autoComplete="current-password"
              type="password"
              required
              maxLength={128}
            />
          </label>
          <button className="primary" disabled={busy}>
            {busy ? "Загружаем фонд…" : "Начать сверку"}
          </button>
        </form>
      )}
    </dialog>
  );
}

function CheckList({
  data,
  seen,
  mark,
}: {
  data: Snapshot;
  seen: Set<string>;
  mark: (s: Set<string>) => void;
}) {
  const index = useMemo(() => indexCopies(data.items), [data]);
  const [query, search] = useState("");
  const [state, filter] = useState("");
  const [check, result] = useState("");
  const [offset, move] = useState(0);
  const [message, tell] = useState("");
  const [printing, prepare] = useState<Copy[]>([]);
  const scanInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    scanInput.current?.focus();
  }, []);
  const checked = (b: Copy) => seen.has(b.book_code);
  const issue = (b: Copy) => problem(b, checked(b));
  const searchInput = useRef<HTMLInputElement>(null);
  const normalize = (text: string) => text.toLowerCase().replaceAll("ё", "е");
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  function matchesQuery(b: Copy) {
    if (!terms.length) return true;
    const fields = normalize(
      [b.title, b.author, b.book_code, b.inventory_no].join(" "),
    );
    return terms.every((term) => fields.includes(term));
  }
  const matches = data.items.filter(
    (b) =>
      (!state || b.state === state) &&
      matchesQuery(b) &&
      (!check ||
        (check === "seen"
          ? checked(b)
          : check === "missing"
            ? b.state === "free" && !checked(b)
            : check === "attention"
              ? issue(b) && issue(b) !== "Осталось найти"
              : !printCode(b, index))),
  );
  const start = Math.min(
    offset,
    Math.max(0, Math.floor((matches.length - 1) / size) * size),
  );
  const page = matches.slice(start, start + size);
  const left = data.items.filter(
    (b) => b.state === "free" && !checked(b),
  ).length;
  const problems = data.items.filter(
    (b) => issue(b) && issue(b) !== "Осталось найти",
  ).length;
  const snapshot = new Date(data.taken_at);
  const date = time.format(snapshot);
  function scan(e: FormEvent) {
    e.preventDefault();
    const input = scanInput.current!;
    const id = input.value.trim();
    input.value = "";
    input.focus();
    if (!id) return;
    const found = scanMatches(id, index);
    if (!found.length) {
      tell(
        "Нет в фонде. Проверьте код экземпляра. Билет и ссылка на книгу не подходят.",
      );
      return;
    }
    if (found.length > 1) {
      tell(
        "Совпали номера нескольких экземпляров. Найдите их в списке и сверьте вручную.",
      );
      return;
    }
    const b = found[0];
    if (!checked(b)) mark(new Set(seen).add(b.book_code));
    tell(
      [
        checked(b) ? "Уже отмечен" : "Найден",
        b.book_code,
        b.title,
        states[b.state],
        problem(b, true),
      ]
        .filter(Boolean)
        .join(" · "),
    );
  }
  function toggle(b: Copy) {
    const next = new Set(seen);
    if (checked(b)) next.delete(b.book_code);
    else next.add(b.book_code);
    mark(next);
    tell(b.book_code + (checked(b) ? " · Отметка снята" : " · Найден"));
  }
  function save() {
    downloadCSV(
      [
        [
          "Снимок (МСК)",
          "Код экземпляра",
          "Инвентарный номер",
          "Название",
          "Автор",
          "Статус",
          "Найден",
          "Проверить",
        ],
        ...matches.map((b) => [
          date,
          b.book_code,
          b.inventory_no ?? "",
          b.title,
          b.author,
          states[b.state],
          checked(b) ? "Да" : "Нет",
          issue(b),
        ]),
      ],
      "bibliouchet-stock-" +
        snapshot.toLocaleDateString("sv-SE", { timeZone: "Europe/Moscow" }) +
        ".csv",
    );
  }
  function print(rows: Copy[]) {
    flushSync(() => prepare(rows));
    try {
      window.print();
    } finally {
      prepare([]);
    }
  }
  const printable = page.filter((b) => printCode(b, index));
  return (
    <>
      <p className="stock-hint">
        Снимок на {date} МСК. Отметки хранятся до закрытия или 15 минут
        бездействия. Фонд и выдачи не меняются.
      </p>
      <div className="stock-counts">
        <span>
          <b>
            {seen.size} из {data.items.length}
          </b>
          найдено
        </span>
        <span>
          <b>{left}</b>осталось найти
        </span>
        <span>
          <b>{problems}</b>проверить
        </span>
      </div>
      <form onSubmit={scan} className="stock-scan">
        <input
          ref={scanInput}
          aria-label="Код экземпляра или инвентарный номер"
          placeholder="Код или инв. номер"
          maxLength={64}
          autoComplete="off"
          required
        />
        <button className="primary">
          <ScanLine aria-hidden />
          Отметить
        </button>
      </form>
      <p role="status">
        {message ||
          "Сканируйте по одному экземпляру и нажимайте Enter. Поиск и фильтры меняют только список."}
      </p>
      <ScanList
        index={index}
        seen={seen}
        mark={(next) => {
          mark(next);
          tell("");
        }}
      />
      <div className="stock-filters">
        <input
          type="search"
          ref={searchInput}
          aria-label="Поиск по фонду"
          placeholder="Книга, автор или номер"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            move(0);
          }}
        />
        <select
          aria-label="Статус экземпляра"
          value={state}
          onChange={(e) => {
            filter(e.target.value);
            move(0);
          }}
        >
          <option value="">Все статусы</option>
          {Object.entries(states).map(([v, s]) => (
            <option key={v} value={v}>
              {s}
            </option>
          ))}
        </select>
        <select
          aria-label="Результат сверки"
          value={check}
          onChange={(e) => {
            result(e.target.value);
            move(0);
          }}
        >
          <option value="">Все результаты</option>
          <option value="seen">Найденные</option>
          <option value="missing">Осталось найти</option>
          <option value="attention">Проверить</option>
          <option value="ambiguous">Без этикетки</option>
        </select>
      </div>
      <div className="stock-tools">
        {(query || state || check) && (
          <button
            onClick={() => {
              search("");
              filter("");
              result("");
              move(0);
              searchInput.current?.focus();
            }}
          >
            Сбросить фильтры
          </button>
        )}
        <button onClick={save} disabled={!matches.length}>
          <Download aria-hidden />
          CSV · {matches.length}
        </button>
        <button
          onClick={() => print(page)}
          disabled={!page.length || page.length !== printable.length}
        >
          <Printer aria-hidden />
          Этикетки страницы · {page.length}
        </button>
      </div>
      {printable.length !== page.length && (
        <p>
          Для части номеров нет однозначного QR. Печатайте доступные этикетки по
          одной.
        </p>
      )}
      {matches.length === 0 && <p role="status">Нет подходящих экземпляров.</p>}
      {matches.length > size && (
        <div className="stock-tools">
          <button disabled={!start} onClick={() => move(start - size)}>
            Назад
          </button>
          <span>
            {start + 1}–{start + page.length} из {matches.length}
          </span>
          <button
            disabled={start + size >= matches.length}
            onClick={() => move(start + size)}
          >
            Далее
          </button>
        </div>
      )}
      {page.map((b) => (
        <div className="stock-item" key={b.book_code}>
          <label>
            <input
              type="checkbox"
              checked={checked(b)}
              onChange={() => toggle(b)}
            />
            <span>
              <strong>{b.title}</strong> · {b.author}
              <br />
              {b.book_code} ·{" "}
              {b.inventory_no ? "Инв. " + b.inventory_no : "Без инв. номера"}
            </span>
          </label>
          <span>
            {states[b.state]}
            {issue(b) && <small>{issue(b)}</small>}
          </span>
          <button
            aria-label={"Этикетка " + b.book_code}
            disabled={!printCode(b, index)}
            onClick={() => print([b])}
          >
            <Printer aria-hidden />
          </button>
        </div>
      ))}
      <p className="stock-hint">
        «Осталось найти» учитывает только свободные экземпляры. В «Проверить»
        попадают конфликты данных и найденные книги в брони, на руках или
        списанные.
      </p>
      {printing.length > 0 &&
        createPortal(
          <div className="stock-labels">
            {printing.map((b) => {
              const id = printCode(b, index)!;
              return (
                <div key={b.book_code}>
                  <QRCodeSVG value={id} size={120} marginSize={4} level="M" />
                  <section>
                    <strong>{b.book_code}</strong>
                    {b.inventory_no && <div>Инв. {b.inventory_no}</div>}
                    <div>{b.title}</div>
                    <small>
                      1С ·{" "}
                      {id === b.book_code ? "Код экземпляра" : "Инв. номер"}
                    </small>
                  </section>
                </div>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
