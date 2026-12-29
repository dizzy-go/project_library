// Quoting alone does not stop spreadsheets from interpreting formulas.
function cell(value: string) {
  const text = value.replace(/[\u0000-\u001f]/g, " ");
  const prefix = /^[\s\uFEFF]*[=+\-@＝＋－＠]/u.test(text) ? "'" : "";
  return '"' + prefix + text.replaceAll('"', '""') + '"';
}

export function downloadCSV(data: string[][], name: string) {
  const file = new Blob(
    ["\uFEFF", data.map((row) => row.map(cell).join(";")).join("\r\n"), "\r\n"],
    { type: "text/csv;charset=utf-8" },
  );
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
