import { useRef, useState } from "react";
import { scanMatches, type Copy } from "./stockCheck";

type Review = { codes: string[]; unknown: number[]; ambiguous: number[] };

function review(text: string, index: Map<string, Copy[]>): Review {
  const batch: Review = { codes: [], unknown: [], ambiguous: [] };
  text.split(/\r\n?|\n/).forEach((line, i) => {
    const id = line.trim();
    if (!id) return;
    const matches = scanMatches(id, index);
    if (!matches.length) batch.unknown.push(i + 1);
    else if (matches.length > 1) batch.ambiguous.push(i + 1);
    else batch.codes.push(matches[0].book_code);
  });
  return batch;
}

export function ScanList({
  index,
  seen,
  mark,
}: {
  index: Map<string, Copy[]>;
  seen: Set<string>;
  mark: (s: Set<string>) => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [batch, preview] = useState<Review>();
  const [note, notify] = useState("");
  const [undo, setUndo] = useState<{
    before: Set<string>;
    after: Set<string>;
  }>();
  const fresh = [...new Set(batch?.codes)].filter((code) => !seen.has(code));
  function inspect() {
    const value = field.current!.value;
    if (
      !value.trim() ||
      value.length > 65536 ||
      value.split("\n").filter((line) => line.trim()).length > 500
    ) {
      notify("Вставьте от 1 до 500 строк за один раз.");
      return;
    }
    preview(review(value, index));
    notify("");
  }
  function apply() {
    if (!fresh.length) return;
    const after = new Set([...seen, ...fresh]);
    setUndo({ before: seen, after });
    mark(after);
    notify("Добавлено отметок · " + fresh.length + ".");
    preview(undefined);
    field.current!.value = "";
    field.current!.focus();
  }
  return (
    <details className="scan-list">
      <summary>Вставить список кодов</summary>
      <label>
        По одному номеру на строку, до 500 номеров
        <textarea
          rows={4}
          ref={field}
          spellCheck={false}
          autoComplete="off"
          onChange={() => {
            preview(undefined);
            notify("");
          }}
        />
      </label>
      <button className="outline" onClick={inspect}>
        Проверить список
      </button>
      <div role="status">
        {note}
        {batch && (
          <>
            <p>
              Новых отметок · {fresh.length}. Повторных ·{" "}
              {batch.codes.length - fresh.length}.
            </p>
            {batch.unknown.length > 0 && (
              <p>Номер не найден. Строки · {batch.unknown.join(", ")}</p>
            )}
            {batch.ambiguous.length > 0 && (
              <p>Несколько совпадений. Строки · {batch.ambiguous.join(", ")}</p>
            )}
          </>
        )}
      </div>
      {batch && fresh.length > 0 && (
        <button className="primary" onClick={apply}>
          Отметить найденные · {fresh.length}
        </button>
      )}
      {undo?.after === seen && !batch && (
        <button
          onClick={() => {
            mark(undo.before);
            setUndo(undefined);
            notify("Отметки из последнего списка отменены.");
            field.current?.focus();
          }}
        >
          Отменить последний список
        </button>
      )}
    </details>
  );
}
