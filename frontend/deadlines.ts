import type { Hold, Loan } from "./reader";

// RFC 5545 counts bytes, not characters. Never split a UTF-8 code point.
function fold(line: string) {
  const encoder = new TextEncoder();
  let length = 0,
    out = "";
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (length + bytes > 75) {
      out += "\r\n ";
      length = 1;
    }
    out += char;
    length += bytes;
  }
  return out;
}

const zone = "Europe/Moscow";
const moscowDay = new Intl.DateTimeFormat("sv-SE", { timeZone: zone });
const moscowTime = new Intl.DateTimeFormat("ru-RU", {
  timeZone: zone,
  hour: "2-digit",
  minute: "2-digit",
});
// The pickup window excludes its end. At midnight the last usable day is yesterday.
export function pickupDeadline(value: string) {
  const end = Date.parse(value);
  const day = moscowDay.format(end - 1);
  const until =
    day === moscowDay.format(end)
      ? "до " + moscowTime.format(end)
      : "до конца дня";
  return { day, until };
}

function escapeText(value: string) {
  return value.replace(/[\\,;]/g, "\\$&").replace(/\r\n?|\n/g, "\\n");
}

export function saveDeadlines(loans: Loan[], pickups: Hold[]) {
  const stamp =
    new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//BiblioUchet//Returns//RU",
  ];
  for (const h of pickups) {
    if (h.state !== "held" || Date.parse(h.expires_at) <= Date.now()) continue;
    const { day, until } = pickupDeadline(h.expires_at);
    lines.push(
      "BEGIN:VEVENT",
      "UID:pickup-" + h.id + "@bibliouchet-api.vercel.app",
      "DTSTAMP:" + stamp,
      "DTSTART;VALUE=DATE:" + day.replaceAll("-", ""),
      "CLASS:PRIVATE",
      "TRANSP:TRANSPARENT",
      "SUMMARY:Забрать «" + escapeText(h.title) + "» " + until + " (МСК)",
      "END:VEVENT",
    );
  }
  for (const l of loans) {
    const day = l.due_date.slice(0, 10).replaceAll("-", "");
    const title = escapeText(l.title);
    lines.push(
      "BEGIN:VEVENT",
      "UID:loan-" + l.loan_id + "@bibliouchet-api.vercel.app",
      "DTSTAMP:" + stamp,
      "SEQUENCE:" + (l.renewed ? 1 : 0),
      "DTSTART;VALUE=DATE:" + day,
      "CLASS:PRIVATE",
      "TRANSP:TRANSPARENT",
      "SUMMARY:Вернуть «" + title + "» в библиотеку",
      "END:VEVENT",
    );
  }
  const file = new Blob(
    [[...lines, "END:VCALENDAR", ""].map(fold).join("\r\n")],
    { type: "text/calendar;charset=utf-8" },
  );
  const link = document.createElement("a");
  const url = URL.createObjectURL(file);
  link.href = url;
  link.download = "bibliouchet-returns.ics";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
