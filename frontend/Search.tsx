import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import {
  catalog,
  reservations,
  home,
  bookUrl,
  type Book,
  type Reader,
} from "./reader";
import { showcase } from "./showcase";
import { picturedEdition } from "./editions";
const normal = (s: string) => s.toLowerCase().replaceAll("ё", "е").trim();
function close(a: string, b: string) {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  if (a.length > b.length) [a, b] = [b, a];
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (b.length !== a.length) return a.slice(i) === b.slice(i + 1);
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] &&
      a[i + 1] === b[i] &&
      a.slice(i + 2) === b.slice(i + 2))
  );
}
export function matches(b: Book, term: string) {
  const source = normal([b.title, b.author, b.udk, b.id].join(" "));
  const q = normal(term);
  const digits = q.replace(/^isbn(?:-13)?[: ]*/, "").replace(/[\s\-‐‑–]/g, "");
  if (/^97[89]\d{10}$/.test(digits))
    return [picturedEdition(b), showcase(b)].some(
      (e) => e?.isbn.replaceAll("-", "") === digits,
    );
  if (source.includes(q)) return true;
  const words = source.split(/[^\p{L}\p{N}]+/u);
  return q
    .split(/\s+/)
    .every((t) => source.includes(t) || words.some((w) => close(t, w)));
}
export function Commands({ reader }: { reader: Reader }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [term, query] = useState("");
  const [index, select] = useState(0);
  function show() {
    query("");
    select(0);
    ref.current?.showModal();
    ref.current?.querySelector("input")?.focus();
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.code === "KeyK" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        show();
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);
  const list = [
    ["Главная", home],
    ["Каталог", catalog],
    ["Кабинет", reservations],
  ]
    .filter(([n]) => normal(n).includes(normal(term)))
    .concat(
      (reader.books ?? [])
        .filter((b) => matches(b, term))
        .slice(0, 7)
        .map((b) => [b.title + " — " + b.author, bookUrl(b)]),
    );
  function pick(n: number) {
    const entry = list[n];
    if (!entry) return;
    ref.current?.close();
    if (entry[1] === catalog) reader.findBooks();
    else reader.go(entry[1]);
  }
  return (
    <>
      <button
        className="quick-key"
        aria-label="Быстрый поиск и команды"
        aria-keyshortcuts="Control+k Meta+k"
        title="Быстрый поиск (Ctrl+K)"
        onClick={show}
      >
        <Search aria-hidden />
      </button>
      <dialog ref={ref} className="commands" aria-labelledby="cmd-title">
        <div className="heading">
          <h2 id="cmd-title">Быстрый поиск</h2>
          <button aria-label="Закрыть" onClick={() => ref.current?.close()}>
            <X aria-hidden />
          </button>
        </div>
        <input
          aria-label="Название, автор, ISBN или раздел"
          placeholder="Название, автор или раздел"
          value={term}
          role="combobox"
          aria-controls="choices"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-activedescendant={list[index] ? "cmd" + index : undefined}
          onChange={(e) => {
            query(e.target.value);
            select(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") pick(index);
            if (list.length && ["ArrowUp", "ArrowDown"].includes(e.key)) {
              e.preventDefault();
              const n =
                (index + (e.key === "ArrowUp" ? -1 : 1) + list.length) %
                list.length;
              select(n);
              document
                .getElementById("cmd" + n)
                ?.scrollIntoView({ block: "nearest" });
            }
          }}
        />
        <div role="listbox" id="choices" aria-label="Книги и разделы">
          {list.map(([name, url], i) => (
            <div
              id={"cmd" + i}
              key={url}
              role="option"
              aria-selected={i === index}
              onClick={() => pick(i)}
            >
              {name}
            </div>
          ))}
        </div>
        {!list.length && (
          <p role="status">Ничего не найдено. Попробуйте фамилию автора.</p>
        )}
      </dialog>
    </>
  );
}
