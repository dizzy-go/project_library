import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { QrCode, X, RefreshCw, Copy, Check } from "lucide-react";
import { request, type Account } from "./reader";
type Ticket = { code: string; expires_at: string };

export function TicketCard({ me }: { me: Account }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [ticket, setTicket] = useState<Ticket>();
  const [remaining, setRemaining] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [copy, setCopy] = useState<"idle" | "copied" | "manual">("idle");
  const generation = useRef(0);
  useEffect(() => {
    if (!ticket) return;
    const update = () =>
      setRemaining(
        Math.max(
          0,
          Math.ceil((Date.parse(ticket.expires_at) - Date.now()) / 1000),
        ),
      );
    update();
    const id = setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", update);
    };
  }, [ticket]);
  async function show() {
    ref.current?.showModal();
    setPending(true);
    setError("");
    setCopy("idle");
    setTicket(undefined);
    const n = ++generation.current;
    try {
      const data = await request<Ticket>("reader/ticket", {});
      if (n === generation.current) {
        setTicket(data);
        setRemaining(
          Math.max(
            0,
            Math.ceil((Date.parse(data.expires_at) - Date.now()) / 1000),
          ),
        );
      }
    } catch (e) {
      if (n === generation.current)
        setError(
          e instanceof Error && !(e instanceof TypeError)
            ? e.message
            : "Не удалось загрузить билет. Проверьте подключение.",
        );
    } finally {
      if (n === generation.current) setPending(false);
    }
  }
  return (
    <>
      <div className="ticket">
        <div>
          <span>Читательский билет</span>
          <strong>{me.full_name}</strong>
          <span>№ {me.reader_id}</span>
        </div>
        <button onClick={show}>
          <QrCode aria-hidden />
          Показать QR-билет
        </button>
      </div>
      <dialog
        ref={ref}
        aria-labelledby="ticket-title"
        className="qr-ticket"
        onClose={() => {
          generation.current++;
          setTicket(undefined);
          setError("");
        }}
      >
        <button
          className="close"
          aria-label="Закрыть билет"
          onClick={() => ref.current?.close()}
        >
          <X aria-hidden />
        </button>
        <h2 id="ticket-title">QR-билет</h2>
        <p>{me.full_name}</p>
        <small>{me.reader_id}</small>
        {pending ? (
          <p role="status">Получаем билет…</p>
        ) : ticket && remaining > 0 ? (
          <>
            <QRCodeSVG
              value={ticket.code}
              size={252}
              level="M"
              marginSize={4}
              title="Код для сканера библиотекаря"
            />
            <strong>
              Действует ещё {Math.floor(remaining / 60)}:
              {String(remaining % 60).padStart(2, "0")}
            </strong>
            <p>Покажите код библиотекарю при получении книги.</p>
            <button
              className="text-link"
              onClick={async () => {
                const n = generation.current;
                if (Date.parse(ticket.expires_at) <= Date.now()) {
                  setRemaining(0);
                  return;
                }
                try {
                  await navigator.clipboard.writeText(ticket.code);
                  if (n === generation.current) setCopy("copied");
                } catch {
                  if (n === generation.current) setCopy("manual");
                }
              }}
            >
              {copy === "copied" ? <Check aria-hidden /> : <Copy aria-hidden />}
              {copy === "copied" ? "Скопировано" : "Скопировать код"}
            </button>
            {copy === "manual" && (
              <p role="status">Код для ручного ввода — {ticket.code}</p>
            )}
          </>
        ) : ticket ? (
          <p role="status">Срок действия кода истёк.</p>
        ) : null}
        {error && <p role="alert">{error}</p>}
        {!pending && (
          <button className="outline" onClick={show}>
            <RefreshCw aria-hidden />
            Обновить код
          </button>
        )}
      </dialog>
    </>
  );
}
