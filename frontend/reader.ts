import { useEffect, useRef, useState, type FormEvent } from "react";
export type Book = {
  id: string;
  title: string;
  author: string;
  year: number;
  udk: string;
  copies: number;
  available: string[];
};
export type Hold = {
  id: number;
  title: string;
  author: string;
  book_code: string;
  state: "held" | "cancelled" | "issued" | "expired" | "returned";
  expires_at: string;
  requested_due_date: string | null;
  due_date: string | null;
};
export type Account = {
  login: string;
  reader_id: string;
  role: string;
  full_name: string;
};
// Static Pages cannot forward deep links to the Express router.
const pages = import.meta.env.MODE === "pages";
const api = pages ? "https://bibliouchet-api.vercel.app/api/v1/" : "/api/v1/";
export const ticketKey = pages ? "project_library:ticket" : "ticket";
export const home = pages ? "#/" : "/site/";
export const catalog = home + "catalog";
export const reservations = home + "reservations";
export const bookPrefix = home + "books/";
export const bookUrl = (book: Book) => bookPrefix + encodeURIComponent(book.id);
const locationPath = () => (pages ? location.hash || home : location.pathname);
export const isBookPath = (path: string) =>
  path.startsWith(bookPrefix) && !path.slice(bookPrefix.length).includes("/");
function currentPath() {
  const path = locationPath().replace(/\/$/, "");
  if (path === home.slice(0, -1)) return home;
  if (isBookPath(path)) {
    try {
      const id = decodeURIComponent(path.slice(bookPrefix.length));
      return bookPrefix + encodeURIComponent(id);
    } catch {
      // An incomplete percent escape is an invalid book link.
      return path;
    }
  }
  return path;
}

type Action =
  | { mode: "login"; book?: Book }
  | { mode: "register"; book?: Book }
  | { mode: "confirm"; book: Book }
  | { mode: "cancel"; hold: Hold };
async function request<T = void>(
  path: string,
  body?: object,
  token = sessionStorage.getItem(ticketKey),
): Promise<T> {
  const response = await fetch(api + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && token === sessionStorage.getItem(ticketKey))
      sessionStorage.removeItem(ticketKey);
    throw Error(data?.message || "Запрос не выполнен");
  }
  if (!data) throw Error("Библиотека временно недоступна");
  return data;
}

const message = (e: unknown) =>
  e instanceof Error && !(e instanceof TypeError)
    ? e.message
    : "Нет связи с библиотекой. Попробуйте ещё раз.";
const staffMessage =
  "Войдите с читательским билетом. Рабочее место библиотекаря доступно в 1С.";

export function useReader() {
  const [books, setBooks] = useState<Book[] | null>(null);
  const [holds, setHolds] = useState<Hold[] | null>(null);
  const [me, setMe] = useState<Account | null>(null);
  const [path, setPath] = useState(currentPath);
  const mine = path === reservations;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState<Pick<Hold, "id" | "state"> | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const version = useRef(0);
  const selected = action && action.mode !== "cancel" ? action.book : undefined;
  const current = selected && books?.find((b) => b.id === selected.id);
  const reserved = (b: Book) =>
    holds?.some(
      (h) => h.state === "held" && h.title === b.title && h.author === b.author,
    );
  function clearAccount() {
    setMe(null);
    setHolds(null);
    setNotice(null);
  }
  async function refresh() {
    const n = ++version.current;
    try {
      const catalog = await request<{ items: Book[] }>("catalog");
      if (n !== version.current) return;
      setBooks(catalog.items);
      if (sessionStorage.getItem(ticketKey)) {
        const user = await request<Account>("auth/me");
        if (n !== version.current) return;
        if (user.role !== "reader") {
          sessionStorage.removeItem(ticketKey);
          throw Error(staffMessage);
        }
        const data = await request<{ items: Hold[] }>("reservations");
        if (n !== version.current) return;
        setMe(user);
        setHolds(data.items);
      }
      setError("");
    } catch (e) {
      if (n !== version.current) return;
      if (!sessionStorage.getItem(ticketKey)) {
        clearAccount();
        setAction((a) =>
          a?.mode === "login" || a?.mode === "register" ? a : null,
        );
      }
      setError(message(e));
    }
  }
  useEffect(() => {
    void refresh();
    const update = () => void refresh();
    const timer = setInterval(update, 20000);
    window.addEventListener("focus", update);
    return () => {
      version.current++;
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);
  function open(next: Action | null) {
    setFormError("");
    setAction(next);
  }
  function navigate(url: string) {
    if (url !== locationPath()) {
      history.replaceState({ top: window.scrollY }, "");
      history.pushState(null, "", url);
      setPath(currentPath());
    }
    window.scrollTo(0, 0);
    document.querySelector("main")?.focus({ preventScroll: true });
  }
  useEffect(() => {
    const previous = history.scrollRestoration;
    history.scrollRestoration = "manual";
    function back(event: PopStateEvent) {
      setPath(currentPath());
      open(null);
      setNotice(null);
      requestAnimationFrame(() => window.scrollTo(0, event.state?.top ?? 0));
    }
    window.addEventListener("popstate", back);
    return () => {
      window.removeEventListener("popstate", back);
      history.scrollRestoration = previous;
    };
  }, []);
  function go(url: string) {
    navigate(url);
    setNotice(null);
    if (url === reservations && !me && !sessionStorage.getItem(ticketKey))
      open({ mode: "login" });
    else void refresh();
  }
  function reserve(book: Book) {
    if (reserved(book)) go(reservations);
    else open({ mode: me ? "confirm" : "login", book });
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !action) return;
    setBusy(true);
    setFormError("");
    setNotice(null);
    try {
      if (action.mode === "login" || action.mode === "register") {
        const form = Object.fromEntries(new FormData(event.currentTarget));
        if (action.mode === "register") {
          form.phone = "+7" + String(form.phone).replace(/\D/g, "");
        }
        const user = await request<Account & { token: string }>(
          "auth/" + action.mode,
          form,
        );
        if (user.role !== "reader") {
          await request("auth/logout", {}, user.token);
          throw Error(staffMessage);
        }
        version.current++;
        sessionStorage.setItem(ticketKey, user.token);
        setMe(user);
        if (action.mode === "register" && !action.book) {
          navigate(reservations);
        }
        open(action.book ? { mode: "confirm", book: action.book } : null);
      } else if (action.mode === "confirm") {
        if (!current || !me) return;
        if (reserved(current)) {
          open(null);
          go(reservations);
          return;
        }
        if (!current.available.length) return;
        const form = new FormData(event.currentTarget);
        const h = await request<{ id: number }>("reservations", {
          book_code: current.available[0],
          due_date: form.get("due_date"),
        });
        setNotice({ id: h.id, state: "held" });
        navigate(reservations);
        open(null);
      } else {
        await request("reservations/" + action.hold.id + "/cancel", {});
        setNotice({ id: action.hold.id, state: "cancelled" });
        open(null);
      }
    } catch (e) {
      if (!sessionStorage.getItem(ticketKey)) {
        clearAccount();
        if (action.mode !== "login" && action.mode !== "register")
          open({ mode: "login", book: current });
      }
      setFormError(message(e));
    } finally {
      await refresh();
      setBusy(false);
    }
  }
  async function logout() {
    setBusy(true);
    try {
      await request("auth/logout", {});
    } catch (e) {
      setError(message(e));
    } finally {
      version.current++;
      sessionStorage.removeItem(ticketKey);
      clearAccount();
      if (mine) navigate(catalog);
      setBusy(false);
    }
  }
  return {
    books,
    holds,
    me,
    mine,
    path,
    busy,
    error,
    formError,
    notice,
    action,
    current,
    selected,
    open,
    go,
    reserve,
    reserved,
    refresh,
    submit,
    logout,
  };
}
export type Reader = ReturnType<typeof useReader>;
