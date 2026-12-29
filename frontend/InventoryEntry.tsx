import { useEffect, useState } from "react";
import { ScanLine } from "lucide-react";
import { ticketKey } from "./reader";

export function InventoryEntry() {
  const [Panel, setPanel] = useState<
    typeof import("./Inventory").default | null
  >(null);
  const [message, setMessage] = useState("");
  const pages = import.meta.env.MODE === "pages";
  async function open() {
    if (sessionStorage.getItem(ticketKey)) {
      setMessage("Сначала выйдите из кабинета читателя.");
      return;
    }
    setMessage("Открываем сверку…");
    try {
      const loaded = await import("./Inventory");
      setPanel(() => loaded.default);
      setMessage("");
    } catch {
      setMessage(
        "Не удалось загрузить сверку. Проверьте соединение и повторите.",
      );
    }
  }
  useEffect(() => {
    if (!pages && location.hash === "#inventory") {
      history.replaceState(history.state, "", location.pathname);
      void open();
    }
  }, [pages]);
  return (
    <footer className="wrap inventory-entry">
      {pages ? (
        <a
          className="text-link"
          href="https://bibliouchet-api.vercel.app/site/#inventory"
          rel="noreferrer"
        >
          <ScanLine aria-hidden />
          Сверка фонда на Vercel
        </a>
      ) : (
        <button className="text-link" aria-haspopup="dialog" onClick={open}>
          <ScanLine aria-hidden />
          Сверка фонда для сотрудников
        </button>
      )}
      {message && <p role="status">{message}</p>}
      {Panel && <Panel close={() => setPanel(null)} />}
    </footer>
  );
}
