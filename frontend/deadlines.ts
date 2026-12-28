import type { Loan } from "./reader";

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

export function saveDeadlines(loans: Loan[]) {
  const stamp =
    new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//BiblioUchet//Returns//RU",
  ];
  for (const l of loans) {
    const day = l.due_date.slice(0, 10).replaceAll("-", "");
    const title = l.title
      .replace(/[\\,;]/g, "\\$&")
      .replace(/\r\n?|\n/g, "\\n");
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
