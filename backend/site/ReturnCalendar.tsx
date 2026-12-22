import { useState, useEffect, useRef, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

// Calendar arithmetic uses whole dates, independent of the browser's time zone.
const day = 86400000;
const moscowDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Moscow",
});
const iso = (value: number) => new Date(value).toISOString().slice(0, 10);
const longDate = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const monthName = new Intl.DateTimeFormat("ru-RU", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const weekdays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const plural = new Intl.PluralRules("ru");

export function ReturnCalendar() {
  const [now, setNow] = useState(Date.now);
  const today = Date.parse(moscowDate.format(now));
  const last = today + 30 * day;
  const [selected, setSelected] = useState(today);
  const [cursor, setCursor] = useState(today);
  const [days, setDays] = useState(2);
  const grid = useRef<HTMLDivElement>(null);
  const due = Math.max(today, selected);
  const focus = Math.max(today, cursor);
  const month = new Date(focus);
  const start = month.setUTCDate(1);
  const offset = (month.getUTCDay() + 6) % 7;
  const next = month.setUTCMonth(month.getUTCMonth() + 1);
  const count = (next - start) / day;
  const distance = (due - today) / day;
  const pickup = Math.min(days, Math.max(1, distance));
  const deadline = new Date(now + pickup * day).toLocaleString("ru-RU", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Moscow",
  });
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  function move(e: KeyboardEvent<HTMLButtonElement>, value: number) {
    const weekday = (new Date(value).getUTCDay() + 6) % 7;
    const steps: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -weekday,
      End: 6 - weekday,
    };
    if (!Object.hasOwn(steps, e.key)) return;
    e.preventDefault();
    const target = Math.min(last, Math.max(today, value + steps[e.key] * day));
    setCursor(target);
    requestAnimationFrame(() =>
      grid.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus(),
    );
  }

  return (
    <section className="calendar" aria-label="Дата возврата">
      <input type="hidden" name="due_date" value={iso(due)} />
      <div className="return-line">
        <strong>Дата возврата</strong>
        <time dateTime={iso(due)} aria-live="polite">
          {longDate.format(due)}
        </time>
      </div>
      <div className="month">
        <button
          type="button"
          aria-label="Предыдущий месяц"
          disabled={start <= today}
          onClick={() => setCursor(start - day)}
        >
          <ChevronLeft aria-hidden />
        </button>
        <strong aria-live="polite">{monthName.format(start)}</strong>
        <button
          type="button"
          aria-label="Следующий месяц"
          disabled={next > last}
          onClick={() => setCursor(next)}
        >
          <ChevronRight aria-hidden />
        </button>
      </div>
      <div
        className="month-days"
        ref={grid}
        role="group"
        aria-label="Выберите день возврата"
      >
        {weekdays.map((name) => (
          <span key={name} aria-hidden>
            {name}
          </span>
        ))}
        {Array.from({ length: count }, (_, index) => {
          const value = start + index * day;
          return (
            <button
              type="button"
              key={value}
              style={index === 0 ? { gridColumnStart: offset + 1 } : undefined}
              tabIndex={value === focus ? 0 : -1}
              aria-label={longDate.format(value)}
              aria-current={value === today ? "date" : undefined}
              aria-pressed={value === due}
              disabled={value < today || value > last}
              onKeyDown={(e) => move(e, value)}
              onClick={() => {
                setSelected(value);
                setCursor(value);
              }}
            >
              {index + 1}
            </button>
          );
        })}
      </div>
      <div className="calendar-bottom">
        <span>На 30 дней вперёд</span>
        <button
          type="button"
          onClick={() => {
            setCursor(today);
            setSelected(today);
          }}
        >
          Сегодня
        </button>
      </div>
      {distance > 1 ? (
        <label className="pickup-days">
          Срок брони
          <select
            name="days"
            value={pickup}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {Array.from({ length: distance }, (_, index) => {
              const n = index + 1;
              const unit = plural.select(n);
              return (
                <option key={n} value={n}>
                  {n}{" "}
                  {unit === "one" ? "день" : unit === "few" ? "дня" : "дней"}
                </option>
              );
            })}
          </select>
        </label>
      ) : (
        <input type="hidden" name="days" value={pickup} />
      )}
      <p className="pickup-note" aria-live="polite">
        {distance === 0
          ? "Заберите и верните книгу сегодня."
          : "Заберите книгу до " + deadline + " (мск)."}
      </p>
    </section>
  );
}
