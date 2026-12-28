import { useRef, useState, type PointerEvent } from "react";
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
import "./volume.css";
const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, v));
export default function BookModel({ book }: { book: Book }) {
  const initial = matchMedia("(prefers-reduced-motion: reduce)").matches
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
  const zoom = (amount: number) =>
    set((p) => ({ ...p, zoom: clamp(p.zoom + amount, 0.7, 1.3) }));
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
    ["Повернуть влево", ChevronLeft, () => turn(-45)],
    ["Повернуть вправо", ChevronRight, () => turn(45)],
    ["Уменьшить", Minus, () => zoom(-0.15)],
    ["Увеличить", Plus, () => zoom(0.15)],
    [
      back ? "Показать обложку" : "Показать оборот",
      FlipHorizontal2,
      () => face(back ? 0 : 180),
    ],
    ["Сбросить вид", RotateCcw, reset],
  ] as const;
  if (!window.CSS?.supports("transform-style", "preserve-3d"))
    return (
      <div className="display-cover">
        <Cover book={book} />
      </div>
    );
  return (
    <section className="volume" aria-label="Объёмная модель книги">
      <div
        className="turntable"
        role="group"
        tabIndex={0}
        aria-label="Вращайте книгу стрелками или перетаскиванием. Плюс и минус меняют масштаб. Home возвращает исходный вид, End показывает оборот."
        onKeyDown={(e) => {
          switch (e.key) {
            case "ArrowRight":
              turn(15);
              break;
            case "ArrowLeft":
              turn(-15);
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
            <Cover book={book} />
          </div>
          <div className="backboard">
            <strong>{book.title}</strong>
            <span>{book.author}</span>
            <small>
              {book.year} г.
              <br />
              УДК {book.udk}
              <br />
              {book.id}
            </small>
          </div>
          <div className="binding-spine">
            <span>{book.title}</span>
            <small>{book.author}</small>
          </div>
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
            key={label}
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
    </section>
  );
}
