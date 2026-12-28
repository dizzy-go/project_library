import type { Book } from "./reader";
import { picturedEdition } from "./editions";
import bindings from "./bindings.json";
import alternatives from "./alternatives.json";

type Physical = {
  width: number;
  height: number;
  pages: number;
  depth: number | null;
  hard: boolean;
};
type Original = Physical & { back?: string; spine?: string; edge: string };
type Alternative = Physical & {
  title: string;
  isbn: string;
  source: string;
  front: string;
  back: string;
  spine: string;
};
const original: Record<string, Original> = bindings;
const alternative: Record<string, Alternative> = alternatives;

export function showcase(book: Book) {
  const edition = picturedEdition(book);
  if (!edition) return;
  const b = original[edition.isbn];
  if (b?.spine && b.back) {
    const isbn = edition.isbn.replaceAll("-", "");
    return {
      ...b,
      ...edition,
      title: book.title,
      back: b.back,
      spine: b.spine,
      front: new URL(`./covers/${isbn}.jpg`, import.meta.url).href,
      alternate: false,
    };
  }
  const demo = alternative[edition.isbn];
  if (demo?.front && demo.spine && demo.back)
    return { ...demo, edge: "#443e38", alternate: true };
}
export type Showcase = NonNullable<ReturnType<typeof showcase>>;
