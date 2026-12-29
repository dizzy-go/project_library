import { useState, useRef, useEffect } from "react";
import { displayedEdition } from "./showcase";
import type { Book } from "./reader";

function Pines() {
  const tree =
    "M0 0l-9-2 5-6-4 1 5-9-3 1 4-9-2 1 4-13 4 14-2-2 4 10-3-1 6 10-5-2 6 8z";
  return (
    <g fill="currentColor">
      {[
        [-1, 116, 2.1],
        [16, 112, 1.3],
        [27, 111, 0.8],
        [42, 108, 0.5],
        [139, 111, 0.8],
        [151, 111, 1.4],
        [169, 117, 2.4],
        [189, 120, 1.65],
      ].map(([x, y, s]) => (
        <path key={x} d={tree} transform={`translate(${x} ${y}) scale(${s})`} />
      ))}
    </g>
  );
}

function Fortress() {
  return (
    <>
      <circle cx="87" cy="56" r="36" fill="#ca5038" />
      <path fill="#74909b" d="M0 63l51 24 68-14 81-23v90H0z" />
      <path fill="#f3e8ce" d="M0 68l51 24 85-14 64-14v76H0z" />
      <path
        fill="#365465"
        d="M42 96V77l31 4V60h-4l14-28 15 28h-5v21l25-3V68h-3l11-25 12 25h-4v9h25v22z"
      />
      <path d="M84 39V19l16 5-16 4" stroke="currentColor" fill="currentColor" />
      <path
        fill="#f3e8ce"
        d="M69 60l14-28-6 28zm46 8 11-25-4 25zM78 64h3v7h-3zm46 7h3v5h-3zM0 95q84-15 200 11v34H0z"
      />
      <path
        fill="#7795a3"
        d="M104 93q-27 4 8 10t-21 12l-36 25h87l-36-18q54-13 11-21t-13-8"
      />
      <Pines />
      <path
        fill="currentColor"
        d="M0 99l79 19-30 22H0zm200-1-64 23 14 19h50z"
      />
    </>
  );
}
function Onegin() {
  return (
    <>
      <circle cx="105" cy="61" r="52" fill="#ffe2a6" />
      <path fill="#c5754c" d="M0 48l72 32 81-18 47-24v102H0z" />
      <path fill="#934032" d="M0 81l77-8 9 10 114-9v66H0z" />
      <path
        fill="currentColor"
        d="M0 26q33-2 41 21 9 6 6 19 10-5 15 4 12-4 12 10l-41 5v22l52-7 54 4 28-11-3-32q-23 7-22-10-10-11 0-22 4-19 29-19l29-10v140H0z"
      />
      <path
        fill="currentColor"
        d="M90 110l7-21-9 3 6-29 1-13 9-6-4-7-8-1 1-3 5-1-1-15 18-1-2 15 7 2v2l-8 1 1 5-4 1v6l7 16 6 5-3 5-8-2 4 18-7-1 1 20h-5l-3-19-6 20z"
      />
      <path stroke="currentColor" strokeWidth="2" d="M120 71l8 39" />
      <path
        fill="#e99463"
        d="M0 87l40-5 41 4-38 2 28 3-71 6zm133-4 67-6v10l-46 6 15-6z"
      />
    </>
  );
}
function Spades() {
  return (
    <>
      {[-22, 0, 22].map((angle, i) => (
        <g key={angle} transform={`rotate(${angle} 100 130)`}>
          <rect
            x="64"
            y="12"
            width="72"
            height="112"
            rx="4"
            fill={i === 1 ? "#d34734" : "#f5dbad"}
            stroke="#231f30"
            strokeWidth="2"
          />
          <rect
            x="69"
            y="17"
            width="62"
            height="102"
            rx="2"
            fill="none"
            stroke="#432737"
          />
          <path
            fill={i === 0 ? "#ba332c" : "#241f2a"}
            d="M76 22l4 6-4 6-4-6zM100 38C91 55 73 59 81 74q8 11 17 1l-6 14h16l-6-14q9 10 17-1c8-15-10-19-19-36"
          />
        </g>
      ))}
      <path fill="#211e2c" d="M0 72l100 60 100-60v68H0z" />
      <path
        fill="none"
        stroke="#dc985b"
        d="M0 86l100 46 100-46M0 104l84 28m116-28-84 28M0 121l61 11m139-11-61 11"
      />
    </>
  );
}
function Fields() {
  return (
    <>
      <circle cx="66" cy="40" r="34" fill="#f8c46b" />
      <path fill="#acac78" d="M0 16l74 42 71-24 55-16v122H0z" />
      <path fill="#687857" d="M0 79l57-14 81-15 62-2v92H0z" />
      <path
        fill="currentColor"
        d="M64 72V53l11-8 9 8v-4h13V35l-3-6 9-16 8 16-3 6v11l10-9 12 7v12l9-8 13 8v14z"
      />
      <path
        fill="#f5deb1"
        d="M100 35h3v21h-3zm-33 20 8-7v17h-8zm45-9 6-6v20h-6zM0 55q60 3 120 21l80-21v85H0z"
      />
      <path fill="#939556" d="M0 58q161 12 99 35T75 140H0z" />
      <path fill="#415f4b" d="M200 45q-48 5-88 30 55 9-7 31t51 34h44z" />
      <Pines />
      <path
        fill="currentColor"
        d="M0 97l59 12 14 31H0zm200-2-87 19 53 26h34z"
      />
    </>
  );
}
function Theatre() {
  return (
    <>
      <path
        fill="#611f2c"
        d="M0 0q83 27 33 92l28 48H0zm200 0q-83 27-33 92l-28 48h61z"
      />
      <path
        fill="#2f2027"
        d="M0 8q51 31 19 84l11 48H0zm200 0q-51 31-19 84l-11 48h30z"
      />
      <path fill="#f6ce88" d="M0 93l35-8 2 5-37 8zm200 0-35-8-2 5 37 8z" />
      {[1, -1].map((s) => (
        <g
          key={s}
          transform={
            s === 1 ? "rotate(-18 72 66)" : "translate(70 0) rotate(19 67 72)"
          }
        >
          <path
            fill={s === 1 ? "#fbe2a7" : "#33212b"}
            d="M35 21Q65 33 95 21v40Q89 92 65 104 41 92 35 61z"
          />
          <path
            fill={s === 1 ? "#33212b" : "#fbe2a7"}
            d={
              "M42 47q13-4 18 9-11 4-18-9m46 0q-13-4-18 9 11 4 18-9M51 78" +
              (s === 1 ? "q14 19 28 0q-14 5-28 0" : "q14-19 28 0q-14-6-28 0")
            }
          />
        </g>
      ))}
    </>
  );
}
function River() {
  return (
    <>
      <circle cx="124" cy="52" r="40" fill="#f6d69a" />
      <path
        fill="currentColor"
        opacity=".6"
        d="M0 48l60 36 42-16 26 5 72-36v50H0z"
      />
      <path fill="currentColor" d="M0 70l82 19H0zm200-19-97 39h97z" />
      <path
        fill="#f6d69a"
        d="M67 93h84l-34 4 21 3-60 2 40-6zm13 15h48l-24 6 16 4H74l28-6z"
      />
      <Pines />
      <path fill="currentColor" d="M0 93l146 47H0zm200 4-72 18 72 14z" />
    </>
  );
}

function City() {
  return (
    <>
      <circle cx="130" cy="50" r="44" fill="#ffcf88" />
      <path
        fill="currentColor"
        opacity=".52"
        d="M0 54h40V39l19-9 19 9v35h22V59h8l6-24 5 24h13v23h68v58H0Z"
      />
      <path
        fill="currentColor"
        d="M0 22l22-7 21 9v61h15V58l14-8 23 10v42l29-5V74h16V49l14-8 16 6V29h12V17h6v12h12v111H0Z"
      />
      {[0, 1, 2].map((n) => (
        <path
          key={n}
          transform={`translate(0 ${n * 17})`}
          fill="#ffcf88"
          d="M7 34h6v9H7zm20 0h6v9h-6zm39 34h5v9h-5zm17 0h5v9h-5zm64-9h6v9h-6zm32-18h7v10h-7z"
        />
      ))}
      <path d="M0 140l104-39 96 24v15z" fill="#ffffff" opacity=".45" />
      <path d="M39 140l65-39 52 39z" fill="currentColor" />
    </>
  );
}
function Mountains() {
  return (
    <>
      <circle cx="57" cy="42" r="32" fill="#f3a570" />
      <path fill="#f7e2bb" d="M0 104l78-66 16 11 32-37 74 77v51H0z" />
      <path
        fill="currentColor"
        opacity=".64"
        d="M0 104l78-66-22 33 24-10 46-49-25 55 31-20 68 42v51H0z"
      />
      <path fill="currentColor" d="M0 60l81 49 34-28 17 10 68-46v95H0z" />
      <path fill="#f7e2bb" d="M42 140l75-32-14 16 57-10-47 26z" />
      <Pines />
    </>
  );
}
function Blossom() {
  return (
    <>
      <circle cx="79" cy="66" r="54" fill="#fff0d3" />
      <path
        fill="currentColor"
        d="M200 37l-60 39-41-34 34 36-49-14-25-47 15 44-74-26v9l73 24-49 14 55-8 50 16-46 50h20l40-42 57-40z"
      />
      {[
        [28, 38],
        [71, 53],
        [88, 75],
        [46, 81],
        [58, 26],
        [135, 66],
        [162, 46],
        [102, 38],
        [171, 94],
        [48, 107],
      ].map(([x, y], i) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${1 - i * 0.05})`}>
          {[0, 72, 144, 216, 288].map((d) => (
            <ellipse
              key={d}
              transform={`rotate(${d})`}
              cy="-10"
              rx="8"
              ry="12"
              fill={i % 2 ? "#ce5561" : "#ed9793"}
            />
          ))}
          <circle r="5" fill="#ffdf91" />
        </g>
      ))}
    </>
  );
}
function Sail() {
  return (
    <>
      <circle cx="127" cy="50" r="41" fill="#f8c679" />
      <path fill="#fff4d4" d="M87 7v73H31Q78 48 87 7m9 10 45 63h-45z" />
      <path
        fill="currentColor"
        d="M90 4v84H24l25 24h94l28-28H94V4zM0 93l53 16 91-6 56-23v60H0z"
      />
      <path fill="#fff4d4" d="M0 105l50 6-16 4zm69 13 113-8-35 7h-37l-25 7z" />
    </>
  );
}

const series = [
  ["#c6d9db", "#182f41", Fortress],
  ["#eda66d", "#41202a", Onegin],
  ["#211e2c", "#f6d49b", Spades],
  ["#e3dbb3", "#193a32", Fields],
  ["#aa342b", "#fff1d2", Theatre],
  ["#91afc8", "#1f314c", River],
  ["#bcb29e", "#332332", City],
  ["#c6c1ab", "#353e53", Mountains],
  ["#90af9e", "#173938", Fields],
  ["#e6c1ad", "#582637", Blossom],
  ["#7298a8", "#121d33", Sail],
  ["#e3ae8a", "#4a2831", City],
  ["#e9cc9d", "#533532", River],
  ["#cccedf", "#352e53", Blossom],
  ["#abbacb", "#25263d", Mountains],
] as const;
const illustrations: Record<string, number> = {
  "Капитанская дочка": 0,
  "Евгений Онегин": 1,
  "Пиковая дама": 2,
  "Мёртвые души": 3,
  Ревизор: 4,
  Шинель: 6,
  "Тарас Бульба": 12,
  "Герой нашего времени": 7,
  Мцыри: 14,
  Муму: 5,
  "Отцы и дети": 8,
  "Дворянское гнездо": 9,
  "Преступление и наказание": 6,
  "Вишнёвый сад": 9,
  Чайка: 10,
  "Гранатовый браслет": 13,
  "Дама с собачкой": 5,
  "Господин из Сан-Франциско": 10,
  "Мастер и Маргарита": 11,
  "Аленький цветочек": 9,
  "Горе от ума": 4,
  Гроза: 4,
  Бесприданница: 4,
};
export function saveTraffic() {
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  return Boolean(
    connection?.saveData ||
    connection?.effectiveType === "slow-2g" ||
    connection?.effectiveType === "2g",
  );
}

type CoverProps = Readonly<{ book: Book }>;
export function Cover({ book }: CoverProps) {
  const edition = displayedEdition(book);
  const [failed, setFailed] = useState<string>();
  const frame = useRef<HTMLDivElement>(null);
  const [waiting, wait] = useState(
    () => saveTraffic() && typeof IntersectionObserver !== "undefined",
  );
  useEffect(() => {
    const target = frame.current;
    if (!waiting || !target) return;
    // Native lazy loading may fetch several screens ahead even on slow connections.
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) wait(false);
      },
      { rootMargin: "120px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [waiting, edition?.isbn]);
  if (edition && edition.isbn !== failed) {
    return (
      <div ref={frame} className="cover printed" aria-hidden="true">
        {!waiting && (
          <img
            src={edition.front}
            data-isbn={edition.isbn}
            referrerPolicy="no-referrer"
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setFailed(edition.isbn)}
          />
        )}
      </div>
    );
  }
  return <Illustration book={book} />;
}

function Illustration({ book }: CoverProps) {
  const { title, author } = book;
  const index = Object.hasOwn(illustrations, title)
    ? illustrations[title]
    : 5 +
      (Array.from(title).reduce((n, c) => n + c.charCodeAt(0), 0) %
        (series.length - 5));
  const [backgroundColor, color, Art] = series[index];
  return (
    <div
      aria-hidden="true"
      className="cover illustrated"
      style={{ backgroundColor, color }}
    >
      <div className="print">
        <span>{author}</span>
        <strong
          style={{
            fontSize:
              title.length > 24
                ? "8.5cqw"
                : title.length > 14
                  ? "10.5cqw"
                  : "12.5cqw",
          }}
        >
          {title}
        </strong>
      </div>
      <svg viewBox="0 0 200 140">
        <Art />
      </svg>
    </div>
  );
}
