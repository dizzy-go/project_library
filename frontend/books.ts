import type { Book } from "./reader";

// Form of the work, independent of the current inventory number.
const genres = new Map<string, string>();
function group(label: string, titles: string) {
  for (const title of titles.split("|")) genres.set(title, label);
}
group(
  "Роман",
  "Капитанская дочка|Евгений Онегин|Герой нашего времени|Отцы и дети|Дворянское гнездо|Рудин|Преступление и наказание|Идиот|Братья Карамазовы|Бедные люди|Война и мир|Анна Каренина|Воскресение|Обломов|Обыкновенная история|Жизнь Арсеньева|Мастер и Маргарита|Белая гвардия|История одного города|Господа Головлёвы",
);
group(
  "Повесть",
  "Пиковая дама|Шинель|Тарас Бульба|Смерть Ивана Ильича|Палата № 6|Очарованный странник|Гранатовый браслет|Олеся|Поединок|Собачье сердце|Детство|В дурном обществе",
);
group(
  "Рассказ",
  "Муму|Дама с собачкой|Человек в футляре|Господин из Сан-Франциско",
);
group(
  "Пьеса",
  "Ревизор|Вишнёвый сад|Чайка|Гроза|Бесприданница|На дне|Горе от ума",
);
group("Поэма", "Мёртвые души|Мцыри");
group("Сказка", "Аленький цветочек");
group("Сказ", "Левша");
group("Путешествие", "Путешествие из Петербурга в Москву");
export const genre = (book: Book) => genres.get(book.title) ?? "Другое";
export const today = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Moscow" });
export const bookList = (ids: string[], books: Book[]) =>
  ids.flatMap((id) => books.filter((book) => book.id === id));
export function recommend(books: Book[], seeds: Book[]) {
  const score = (b: Book) =>
    seeds.reduce(
      (sum, s) =>
        sum + (s.author === b.author ? 4 : 0) + (genre(s) === genre(b) ? 1 : 0),
      0,
    );
  return books
    .filter((b) => b.available.length && !seeds.includes(b) && score(b) > 0)
    .sort((a, b) => score(b) - score(a))
    .slice(0, 5);
}
export function localList(key: string): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(list) ? list.filter((v) => typeof v === "string") : [];
  } catch {
    return [];
  }
}
export function saveList(key: string, ids: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    /* The page still keeps an in-memory list. */
  }
}
