import type { Book } from "./reader";
import { localEdition } from "./editions";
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
  const edition = localEdition(book);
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
    };
  }
  const demo = alternative[edition.isbn];
  if (demo?.front && demo.spine && demo.back)
    return { ...demo, edge: "#443e38" };
}
// All views share the same front, ISBN and credit, even when 3D cannot load.
export function displayedEdition(book: Book) {
  const model = showcase(book);
  if (model) return model;
  const local = localEdition(book);
  if (!local) return;
  const isbn = local.isbn.replaceAll("-", "");
  return {
    ...local,
    front: new URL(`./covers/${isbn}.jpg`, import.meta.url).href,
    title: book.title,
  };
}
export type Showcase = NonNullable<ReturnType<typeof showcase>>;
