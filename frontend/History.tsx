import { downloadCSV } from "./csv";
import { useState } from "react";
import type { Loan } from "./reader";

export function loanStatus(l: Loan, today: string) {
  return l.return_date
    ? "Возвращена"
    : l.due_date.slice(0, 10) < today
      ? "Просрочена"
      : "На руках";
}

export function saveHistory(rows: Loan[], today: string) {
  const data = [
    [
      "Название",
      "Автор",
      "Код экземпляра",
      "Дата выдачи",
      "Срок возврата",
      "Дата возврата",
      "Статус",
      "Продление",
    ],
    ...rows.map((l) => [
      l.title,
      l.author,
      l.book_code,
      l.issue_date.slice(0, 10),
      l.due_date.slice(0, 10),
      l.return_date?.slice(0, 10) ?? "",
      loanStatus(l, today),
      l.renewed ? "Да" : "Нет",
    ]),
  ];
  downloadCSV(data, "bibliouchet-history-" + today + ".csv");
}

const months = "Янв Фев Мар Апр Май Июн Июл Авг Сен Окт Ноя Дек".split(" ");
export function ReturnChart({
  loans,
  month,
  select,
}: {
  loans: Loan[];
  month: string;
  select: (value: string) => void;
}) {
  const years = [...new Set(loans.map((l) => l.return_date!.slice(0, 4)))]
    .sort()
    .reverse();
  const [chosen, setYear] = useState("");
  const year = years.includes(chosen) ? chosen : years[0];
  const returned = loans.filter((l) => l.return_date?.startsWith(year));
  const counts = Array<number>(12).fill(0);
  for (const l of returned) counts[Number(l.return_date!.slice(5, 7)) - 1]++;
  const max = Math.max(1, ...counts);
  const timely = returned.filter(
    (l) => l.return_date!.slice(0, 10) <= l.due_date.slice(0, 10),
  ).length;
  return (
    <details className="return-chart">
      <summary>Возвраты по месяцам</summary>
      <div className="return-year">
        <label>
          Год возврата{" "}
          <select
            value={year}
            onChange={(e) => {
              setYear(e.target.value);
              select("");
            }}
          >
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
        <span>
          В срок — {timely} из {returned.length}
        </span>
      </div>
      <div
        className="month-bars"
        role="group"
        aria-label="Фильтр по месяцу возврата"
      >
        {counts.map((n, i) => {
          const key = year + "-" + String(i + 1).padStart(2, "0");
          return (
            <button
              key={key}
              type="button"
              disabled={!n}
              aria-label={months[i] + " " + year + ", возвратов " + n}
              aria-pressed={month === key}
              onClick={() => select(month === key ? "" : key)}
            >
              <b>{n}</b>
              <span aria-hidden style={{ height: (n / max) * 52 }} />
              {months[i]}
            </button>
          );
        })}
      </div>
      <p>
        Выберите месяц, чтобы увидеть возвращённые книги. Итоги за год учитывают
        все возвраты.
      </p>
    </details>
  );
}
