import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  FlipHorizontal2,
  Minus,
  Plus,
  RotateCcw,
} from "lucide-react";
import { Cover } from "./Cover";
import type { Book } from "./reader";
import type { Showcase } from "./showcase";
import "./volume.css";

function geometry(b: Showcase): CSSProperties {
  const depth = b.depth ?? b.pages * 0.045 + (b.hard ? 4 : 1);
  // One scale for all three axes. Depth estimates are never shown as measurements.
  return {
    "--ratio": b.width / b.height,
    "--thickness": depth / b.height,
    "--cloth": b.edge,
    "--board": b.hard ? "1.5px" : "0.5px",
    "--sheet": ((depth / b.pages) * 2).toFixed(3),
  } as CSSProperties;
}

const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, v));
export default function BookModel({
  book,
  binding,
}: {
  book: Book;
  binding: Showcase;
}) {
  const [images, mark] = useState(0);
  const [failed, fail] = useState(false);
  const [flat, toggle] = useState(false);
  // Three independent loads. A duplicate load event must not unlock an incomplete book.
  const ready = images === 7;
  const scene = useRef<HTMLDivElement>(null);
  const returnTo3D = useRef<HTMLButtonElement>(null);
  function changeView(next: boolean) {
    toggle(next);
    requestAnimationFrame(() =>
      (next ? returnTo3D : scene).current?.focus({ preventScroll: true }),
    );
  }
  useEffect(() => {
    if (ready || failed) return;
    const timeout = setTimeout(() => fail(true), 12000);
    return () => clearTimeout(timeout);
  }, [ready, failed]);
  const print = (src: string, flag: number) => (
    <img
      className="publisher-print"
      src={src}
      alt=""
      draggable={false}
      referrerPolicy="no-referrer"
      decoding="async"
      onLoad={() => mark((n) => n | flag)}
      onError={() => fail(true)}
    />
  );
  const initial =
    matchMedia("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement.dataset.motion === "off"
      ? { yaw: 0, tilt: 0, zoom: 1 }
      : { yaw: 23, tilt: -6, zoom: 1 };
  const [pose, set] = useState(initial);
  const start = useRef<{
    x: number;
    y: number;
    yaw: number;
    tilt: number;
    id: number;
  }>();
  const [moving, move] = useState(false);
  const turn = (amount: number) => set((p) => ({ ...p, yaw: p.yaw + amount }));
  const step = (direction: 1 | -1) => {
    const n =
      direction > 0 ? Math.floor(pose.yaw / 45) : Math.ceil(pose.yaw / 45);
    set({ ...pose, yaw: (n + direction) * 45 });
  };
  const zoom = (amount: number) =>
    set((p) => ({
      ...p,
      zoom: clamp(Math.round((p.zoom + amount) * 100) / 100, 0.7, 1.3),
    }));
  function drag(e: PointerEvent<HTMLDivElement>) {
    const down = start.current;
    if (!down || down.id !== e.pointerId) return;
    set((p) => ({
      ...p,
      yaw: down.yaw + (e.clientX - down.x) * 0.85,
      tilt: clamp(down.tilt - (e.clientY - down.y) * 0.32, -38, 38),
    }));
  }
  const stop = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== start.current?.id) return;
    start.current = undefined;
    move(false);
  };
  const angle = (pose.yaw * Math.PI) / 180;
  const back = Math.cos(angle) < 0;
  function face(yaw: number, tilt = 0, zoom = pose.zoom) {
    // Use the nearest equivalent orientation after one or more full turns.
    set({ yaw: yaw + 360 * Math.round((pose.yaw - yaw) / 360), tilt, zoom });
  }
  const reset = () => face(initial.yaw, initial.tilt, initial.zoom);
  const actions = [
    ["Повернуть влево", ChevronLeft, () => step(-1)],
    ["Повернуть вправо", ChevronRight, () => step(1)],
    ["Уменьшить", Minus, () => zoom(-0.15)],
    ["Увеличить", Plus, () => zoom(0.15)],
    [
      back ? "Показать обложку" : "Показать оборот",
      FlipHorizontal2,
      () => face(back ? 0 : 180),
    ],
    ["Сбросить вид", RotateCcw, reset],
  ] as const;
  if (failed || !window.CSS?.supports("transform-style", "preserve-3d"))
    return (
      <div className="display-cover">
        <Cover book={book} />
      </div>
    );
  return (
    <>
      {flat && (
        <div className="display-cover">
          <Cover book={book} />
          <button
            ref={returnTo3D}
            className="outline"
            onClick={() => changeView(false)}
          >
            Смотреть в 3D
          </button>
        </div>
      )}
      <section
        hidden={flat}
        aria-busy={!ready}
        className="volume"
        aria-label="Объёмная модель книги"
      >
        {!ready && (
          <div className="loading-volume" role="status">
            <Cover book={book} />
            Загружаем 3D…
          </div>
        )}
        <div
          ref={scene}
          className="turntable"
          style={
            {
              "--shadow-size": 0.2 + Math.abs(Math.cos(angle)) * 0.8,
              "--light": Math.sin(angle),
            } as CSSProperties
          }
          role="group"
          tabIndex={0}
          aria-label="Вращайте книгу стрелками или перетаскиванием. Плюс, минус и двойное нажатие меняют масштаб. Home возвращает исходный вид, End показывает оборот."
          onKeyDown={(e) => {
            if (e.altKey || e.ctrlKey || e.metaKey) return;
            switch (e.key) {
              case "ArrowRight":
                turn(15);
                break;
              case "ArrowLeft":
                turn(-15);
                break;
              case "ArrowUp":
              case "ArrowDown":
                set({
                  ...pose,
                  tilt: clamp(
                    pose.tilt + (e.key === "ArrowUp" ? 8 : -8),
                    -38,
                    38,
                  ),
                });
                break;
              case "+":
              case "=":
                zoom(0.15);
                break;
              case "-":
                zoom(-0.15);
                break;
              case "Home":
                reset();
                break;
              case "End":
                face(180);
                break;
              default:
                return;
            }
            e.preventDefault();
          }}
          onDoubleClick={() =>
            set((p) => ({ ...p, zoom: p.zoom > 1 ? 1 : 1.3 }))
          }
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            start.current = {
              ...pose,
              x: e.clientX,
              y: e.clientY,
              id: e.pointerId,
            };
            move(true);
          }}
          onPointerMove={drag}
          onLostPointerCapture={stop}
          onPointerCancel={stop}
          onPointerUp={stop}
        >
          <div
            className="binding"
            aria-hidden="true"
            data-moving={moving}
            style={{
              ...geometry(binding),
              transform:
                "scale(" +
                pose.zoom +
                ") rotateX(" +
                pose.tilt +
                "deg) rotateY(" +
                pose.yaw +
                "deg)",
            }}
          >
            <div
              className="jacket"
              style={{
                filter:
                  "brightness(" + (0.89 + 0.13 * Math.cos(angle - 0.32)) + ")",
              }}
            >
              {print(binding.front, 1)}
            </div>
            <div className="backboard">{print(binding.back, 2)}</div>
            <div className="binding-spine">{print(binding.spine, 4)}</div>
            <div className="leaf-edge" />
            <div className="leaf-top" />
            <div className="leaf-bottom" />
          </div>
        </div>
        <span className="model-status" role="status">
          {!moving &&
            (Math.abs(Math.cos(angle)) < 0.3
              ? Math.sin(angle) > 0
                ? "Корешок"
                : "Страницы"
              : back
                ? "Оборот"
                : "Обложка") +
              ", масштаб " +
              Math.round(pose.zoom * 100) +
              "%"}
        </span>
        <div className="model-tools">
          {actions.map(([label, Icon, fn]) => (
            <button
              type="button"
              key={Icon.displayName ?? label}
              title={label}
              aria-label={label}
              disabled={
                (Icon === Plus && pose.zoom >= 1.3) ||
                (Icon === Minus && pose.zoom <= 0.7)
              }
              onClick={fn}
            >
              <Icon aria-hidden />
            </button>
          ))}
        </div>
        <div className="binding-caption">
          <a
            className="text-link"
            target="_blank"
            rel="noopener noreferrer"
            href={binding.source}
            aria-label={
              (binding.alternate ? "Другое издание" : "Издание в 3D") +
              " · Эксмо, " +
              binding.title +
              ", ISBN " +
              binding.isbn +
              " (источник в новой вкладке)"
            }
          >
            {binding.alternate ? "Другое издание" : "Издание в 3D"} · Эксмо
          </a>
          {binding.alternate && (
            <>
              <br />
              {binding.title}
            </>
          )}
          <br />
          ISBN {binding.isbn}
          <br />
          {binding.hard ? "Твёрдый переплёт" : "Мягкая обложка"} ·{" "}
          {binding.pages} стр.
          <br />
          {binding.width} × {binding.height}
          {binding.depth
            ? " × " + binding.depth.toLocaleString("ru-RU")
            : ""}{" "}
          мм
          {binding.alternate && (
            <button className="text-link" onClick={() => changeView(true)}>
              Обложка из каталога
            </button>
          )}
        </div>
      </section>
    </>
  );
}
