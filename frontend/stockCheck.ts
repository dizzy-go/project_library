export const states = {
  free: "Свободен",
  held: "В брони",
  issued: "На руках",
  written_off: "Списан",
  conflict: "Конфликт данных",
};
export type Copy = {
  book_code: string;
  inventory_no: string | null;
  title: string;
  author: string;
  state: keyof typeof states;
};
export type Snapshot = { items: Copy[]; taken_at: string };

// The 1C lookup accepts either field. A code can also be another copy's inventory number.
export function indexCopies(items: Copy[]) {
  const index = new Map<string, Copy[]>();
  for (const item of items) {
    for (const id of new Set([item.inventory_no, item.book_code])) {
      if (id) index.set(id, [...(index.get(id) ?? []), item]);
    }
  }
  return index;
}

// Reader tickets and public links are never physical copy scans.
export function scanMatches(id: string, index: Map<string, Copy[]>) {
  if (id.length > 64 || /^\d{32}$|^https?:\/\//i.test(id)) return [];
  return index.get(id) ?? [];
}

export function printCode(item: Copy, index: Map<string, Copy[]>) {
  return [item.inventory_no, item.book_code].find(
    (id) =>
      id &&
      scanMatches(id, index).length === 1 &&
      /^[\p{L}\d][\p{L}\d._ /-]{0,63}$/u.test(id),
  );
}

export function problem(item: Copy, seen: boolean) {
  if (item.state === "conflict") return "Сверить в 1С";
  if (!seen && item.state === "free") return "Осталось найти";
  if (seen && (item.state === "issued" || item.state === "written_off"))
    return "Проверить на полке";
  if (seen && item.state === "held") return "Отложить по брони";
  return "";
}
