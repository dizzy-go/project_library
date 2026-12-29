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

export function ReturnCalendar() {
  const [now, setNow] = useState(Date.now);
  const today = Date.parse(moscowDate.format(now));
  const last = today + 30 * day;
  const [selected, setSelected] = useState(today);
  const [cursor, setCursor] = useState(today);
  const grid = useRef<HTMLDivElement>(null);
  const due = Math.max(today, selected);
  const focus = Math.max(today, cursor);
  const month = new Date(focus);
  const start = month.setUTCDate(1);
  const offset = (month.getUTCDay() + 6) % 7;
  const next = month.setUTCMonth(month.getUTCMonth() + 1);
  const count = (next - start) / day;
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
        {[0, 7, 14, 30].map((days) => {
          const value = today + days * day;
          const label = days ? "+" + days + " дней" : "Сегодня";
          return (
            <button
              key={days}
              type="button"
              aria-label={label + ", " + longDate.format(value)}
              aria-pressed={due === value}
              onClick={() => {
                setCursor(value);
                setSelected(value);
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
      <p className="pickup-terms" id="pickup-terms">
        {due === today
          ? "Забрать и вернуть книгу нужно сегодня. Бронь действует до конца дня (МСК)."
          : "Заберите и верните книгу до " +
            iso(due).split("-").reverse().join(".") +
            " включительно (МСК)."}
      </p>
    </section>
  );
}
