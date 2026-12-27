import { useEffect, useRef, useState } from "react";
import { BookOpen, Check, ChevronDown, Cpu, Snowflake } from "lucide-react";

const themes = [
  { id: "winter", label: "Зима", Icon: Snowflake },
  { id: "cyber", label: "Киберпанк", Icon: Cpu },
  { id: "classic", label: "Классика", Icon: BookOpen },
] as const;
type Theme = (typeof themes)[number];
const key = "bibliouchet:theme";

function savedTheme() {
  try {
    const saved = localStorage.getItem(key);
    return themes.find(({ id }) => id === saved) ?? themes[0];
  } catch {
    return themes[0];
  }
}

const initial = savedTheme();
document.documentElement.dataset.theme = initial.id;

export function ThemePicker() {
  const [theme, setTheme] = useState<Theme>(initial);
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function outside(e: Event) {
      if (!container.current?.contains(e.target as Node)) setOpen(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  function choose(next: Theme) {
    document.documentElement.dataset.theme = next.id;
    setTheme(next);
    setOpen(false);
    trigger.current?.focus();
    try {
      localStorage.setItem(key, next.id);
    } catch {
      // Private browsers can disallow persistence.
    }
  }

  return (
    <div className="theme-picker" ref={container}>
      <button
        className="theme-toggle"
        ref={trigger}
        aria-label={`Выбрать тему. Сейчас — ${theme.label}`}
        aria-controls="themes"
        aria-expanded={open}
        title="Выбрать тему"
        onClick={() => setOpen(!open)}
      >
        <theme.Icon aria-hidden />
        <span>{theme.label}</span>
        <ChevronDown aria-hidden />
      </button>
      <div
        id="themes"
        role="group"
        aria-label="Оформление сайта"
        hidden={!open}
      >
        {themes.map((option) => (
          <button
            key={option.id}
            aria-pressed={theme.id === option.id}
            onClick={() => choose(option)}
          >
            <option.Icon aria-hidden />
            {option.label}
            {theme.id === option.id && <Check aria-hidden />}
          </button>
        ))}
      </div>
    </div>
  );
}
