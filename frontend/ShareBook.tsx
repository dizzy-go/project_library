import { useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { createPortal } from "react-dom";
import { Printer, Share2, X } from "lucide-react";
import { bookUrl, type Book } from "./reader";

export function ShareBook({ book }: { book: Book }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [show, setShow] = useState(false);
  // Rebuild the public route. Never forward a query string or a reader ticket.
  const link = new URL(bookUrl(book), location.origin + location.pathname).href;
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const code = show && !local && (
    <QRCodeSVG
      value={link}
      size={224}
      marginSize={4}
      level="M"
      title="Открыть карточку книги на телефоне"
    />
  );
  return (
    <>
      <button
        className="text-link"
        aria-haspopup="dialog"
        onClick={() => {
          setShow(true);
          ref.current?.showModal();
        }}
      >
        <Share2 aria-hidden />
        Поделиться
      </button>
      <dialog
        ref={ref}
        className="share-book"
        aria-labelledby="share-heading"
        onClose={() => setShow(false)}
      >
        <button
          className="close"
          aria-label="Закрыть ссылку"
          onClick={() => ref.current?.close()}
        >
          <X aria-hidden />
        </button>
        <h2 id="share-heading">Ссылка на книгу</h2>
        <p>
          {book.title} · {book.author}
        </p>
        {code}
        <p>
          {local
            ? "Локальная ссылка откроется только на этом компьютере."
            : "Наведите камеру телефона на код или скопируйте ссылку."}
        </p>
        {show && <CopyLink link={link} label="Ссылка на карточку" />}
        {code && (
          <button
            className="text-link print-label"
            onClick={() => window.print()}
          >
            <Printer aria-hidden />
            Печать для полки
          </button>
        )}
      </dialog>
      {code &&
        createPortal(
          <div className="book-label" aria-hidden="true">
            {code}
            <div>
              БиблиоУчёт
              <strong>{book.title}</strong>
              {book.author}
              <small>{link}</small>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

export function CopyLink({ link, label }: { link: string; label: string }) {
  const field = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setMessage("Ссылка скопирована");
    } catch {
      field.current?.focus();
      field.current?.select();
      setMessage("Скопируйте выделенную ссылку вручную.");
    }
  }
  return (
    <>
      {" "}
      <input
        ref={field}
        readOnly
        aria-label={label}
        value={link}
        onFocus={(e) => e.target.select()}
      />
      <button className="primary" onClick={copy}>
        Скопировать ссылку
      </button>
      <div role="status">{message}</div>
    </>
  );
}
