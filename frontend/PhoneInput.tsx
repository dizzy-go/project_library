import { useRef, useState, type ChangeEvent } from "react";

const digits = (value: string) => value.replace(/\D/g, "");

function format(local: string) {
  if (!local) return "";
  let text = "(" + local.slice(0, 3);
  if (local.length >= 3) text += ")";
  if (local.length > 3) text += " " + local.slice(3, 6);
  if (local.length > 6) text += "-" + local.slice(6, 8);
  if (local.length > 8) text += "-" + local.slice(8);
  return text;
}

export function PhoneInput() {
  const previous = useRef("");
  const [error, setError] = useState("");

  function change(event: ChangeEvent<HTMLInputElement>) {
    const field = event.currentTarget;
    const raw = field.value;
    const before = previous.current;
    const { inputType, data } = event.nativeEvent as InputEvent;
    const caret = field.selectionStart ?? raw.length;
    let number = digits(raw);
    let position = digits(raw.slice(0, caret)).length;

    // Backspace and Delete should cross a separator in a single keystroke.
    if (
      number === before &&
      (inputType === "deleteContentBackward" ||
        inputType === "deleteContentForward")
    ) {
      if (inputType === "deleteContentBackward") position--;
      if (position >= 0)
        number = number.slice(0, position) + number.slice(position + 1);
    }

    // A full number may arrive from paste, browser autofill or the keyboard.
    const withPlus = raw.trimStart().startsWith("+");
    let message = "";
    if (withPlus && number && !number.startsWith("7")) {
      message = "Используйте номер с кодом +7.";
    } else if (
      withPlus ||
      (/^[78]/.test(number) && number.length === 11) ||
      (/^[78]9$/.test(number) && before.length === 1)
    ) {
      number = number.slice(1);
      position--;
    }
    if (number.length > 10 || message) {
      // Ignore extra single keystrokes, but never silently truncate a pasted number.
      const extra =
        inputType === "insertText" &&
        data?.length === 1 &&
        before.length === 10;
      if (!extra && !message) message = "Введите 10 цифр после +7.";
      number = before;
      position = Math.min(before.length, position - 1);
    }
    previous.current = number;
    setError(message);
    field.setCustomValidity(
      message ||
        (number && number.length < 10 ? "Введите 10 цифр после +7." : ""),
    );
    const text = format(number);
    if (raw === text) return;
    field.value = text;
    // Keep the caret after the edited digit even when the mask adds brackets.
    let offset = 0;
    while (offset < text.length && position > 0) {
      if (/\d/.test(text[offset])) position--;
      offset++;
    }
    while (offset < text.length && !/\d/.test(text[offset])) offset++;
    field.setSelectionRange(offset, offset);
  }

  return (
    <label>
      Телефон
      <span className="phone-field">
        <span>+7</span>
        <input
          type="tel"
          name="phone"
          autoComplete="tel"
          inputMode="tel"
          placeholder="(___) ___-__-__"
          maxLength={32}
          onChange={change}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "phone-error" : undefined}
          required
        />
      </span>
      {error && (
        <small id="phone-error" aria-live="polite">
          {error}
        </small>
      )}
    </label>
  );
}
