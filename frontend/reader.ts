import { localList, saveList } from "./books";
import {
  defaults,
  sharedSelection,
  selectionLink,
  type Finder,
} from "./catalogState";
import {
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
export type Book = {
  id: string;
  title: string;
  author: string;
  year: number;
  udk: string;
  copies: number;
  rating: number | null;
  votes: number;
  weekly_reservations: number;
  added_at: string | null;
  available: string[];
};
export type Hold = {
  id: number;
  title: string;
  author: string;
  book_code: string;
  state: "held" | "cancelled" | "issued" | "expired" | "returned";
  expires_at: string;
  return_date?: string | null;
  requested_due_date: string | null;
  due_date: string | null;
};
export type Loan = {
  loan_id: number;
  renewed: boolean;
  waiting_for_return?: boolean;
  edition: string | null;
  book_code: string;
  title: string;
  author: string;
  issue_date: string;
  due_date: string;
  return_date: string | null;
  reservation_id: number | null;
};
export type Reading = {
  goal: number;
  avatar: number;
  linked: boolean;
  telegram: boolean;
  shelves: { id: string; shelf: string; progress: number; date: string }[];
  reviews: { id: string; stars: number; body: string }[];
  waiting: { id: string; position: number }[];
};
const initial: Reading = {
  goal: 12,
  avatar: 0,
  linked: false,
  telegram: false,
  shelves: [],
  reviews: [],
  waiting: [],
};
type MyLibrary = { reading: Reading; favorites: string[]; loans: Loan[] };
const guestKey = "bibliouchet:guest-favorites";
const guestPrefix = guestKey + ":";
// Keep the original guest list readable. Independent per-book keys avoid
// replacing another tab's changes when storage events arrive out of order.
function guestFavorites() {
  const ids = new Set(localList(guestKey));
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(guestPrefix)) continue;
      const id = key.slice(guestPrefix.length);
      const flag = localStorage.getItem(key);
      if (flag === "1") ids.add(id);
      if (flag === "0") ids.delete(id);
    }
  } catch {
    // Storage is optional for guests.
  }
  return [...ids];
}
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
  if (pages && path.startsWith(catalog + "?")) return catalog;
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

type Verification =
  | { kind: "reserve"; copy: string; due: string }
  | { kind: "cancel"; id: number }
  | { kind: "wait"; edition: string };

type Action =
  | { mode: "verify"; target: Verification; title: string }
  | { mode: "login"; book?: Book }
  | { mode: "register"; book?: Book }
  | { mode: "confirm"; book: Book }
  | { mode: "cancel"; hold: Hold };
const expiredMessage = "Сессия истекла. Войдите снова.";
const expired = "bibliouchet:session-expired";
export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function request<T = void>(
  path: string,
  body?: object,
  token = sessionStorage.getItem(ticketKey),
  passive = false,
): Promise<T> {
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(), 15000);
  try {
    const response = await fetch(api + path, {
      signal: control.signal,
      method: body ? "POST" : "GET",
      headers: {
        ...(token && passive && !body ? { "X-Biblio-Background": "1" } : {}),
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (response.status === 204) return undefined as T;
    if (
      response.status === 401 &&
      token &&
      token === sessionStorage.getItem(ticketKey)
    ) {
      sessionStorage.removeItem(ticketKey);
      window.dispatchEvent(new Event(expired));
    }
    const data = await response.json().catch((e) => {
      if (control.signal.aborted) throw e;
      return null;
    });
    if (!response.ok) {
      throw new RequestError(
        response.status,
        response.status >= 500
          ? body
            ? "Сайт временно недоступен. Проверьте результат перед повтором."
            : "Сайт временно недоступен. Обновите страницу позже."
          : data?.message || "Запрос не выполнен",
      );
    }
    if (!data) throw Error("Библиотека временно недоступна");
    return data;
  } catch (e) {
    if (control.signal.aborted)
      throw Error(
        body
          ? "Сервер не ответил вовремя. Проверьте результат перед повтором."
          : "Сервер не ответил вовремя. Повторите загрузку.",
      );
    if (body && e instanceof TypeError)
      throw Error("Связь прервалась. Проверьте результат перед повтором.");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

const uncertain = (e: unknown) =>
  !(e instanceof RequestError) || e.status >= 500 || e.status === 408;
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
  const [reading, profile] = useState(initial);
  const [feedback, tell] = useState("");
  const [pending, sending] = useState(false);
  const changing = useRef(false);
  async function update(
    body: Record<string, unknown>,
    path = "reader/reading",
    ok = "Сохранено",
    reconcile?: (library: MyLibrary) => string | undefined,
  ) {
    if (changing.current) return false;
    const session = sessionStorage.getItem(ticketKey);
    changing.current = true;
    sending(true);
    tell("");
    try {
      await request(path, body);
      if (session !== sessionStorage.getItem(ticketKey)) return false;
      await refresh();
      if (session !== sessionStorage.getItem(ticketKey)) return false;
      tell(ok);
      return true;
    } catch (e) {
      if (session !== sessionStorage.getItem(ticketKey)) return false;
      if (uncertain(e) || (e instanceof RequestError && e.status === 409)) {
        const updated = await refresh();
        if (session !== sessionStorage.getItem(ticketKey)) return false;
        const confirmed = updated && reconcile?.(updated);
        if (confirmed) {
          tell(confirmed);
          return true;
        }
        if (
          body.kind === "wait" &&
          updated?.reading &&
          updated.reading.waiting.some((w) => w.id === body.book_code) ===
            body.join
        ) {
          tell(ok);
          return true;
        }
      }
      tell(message(e));
      return false;
    } finally {
      changing.current = false;
      sending(false);
    }
  }
  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => tell(""), 3200);
    return () => clearTimeout(t);
  }, [feedback]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [guest, setGuest] = useState(guestFavorites);
  const [saved, setSaved] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const pendingSave = useRef(false);
  const revision = useRef(0);
  const restoringAccount = !me && Boolean(sessionStorage.getItem(ticketKey));
  const favorites = me || restoringAccount ? saved : guest;
  const guestInMemory = useRef(false);
  const [recent, setRecent] = useState<string[]>([]);
  const recentKey = "bibliouchet:recent:" + (me?.reader_id ?? "guest");
  const [finder, setFinder] = useState<Finder>(
    () => (currentPath() === catalog && sharedSelection(catalog)) || defaults,
  );
  const visits = useRef(new Map<number, { finder: Finder; book: string }>());
  const serial = useRef(Date.now());
  const skipGuest = useRef("");
  const focusBook = useRef("");
  function findBooks(filter: Partial<Finder> = {}) {
    setFinder({ ...defaults, list: finder.list, ...filter });
    go(catalog);
  }
  useLayoutEffect(() => {
    if (path !== catalog || !books || !focusBook.current) return;
    const url = focusBook.current;
    focusBook.current = "";
    const link = Array.from(
      document.querySelectorAll<HTMLAnchorElement>(".shelf h3 a"),
    ).find((a) => a.getAttribute("href") === url);
    link?.focus({ preventScroll: true });
  }, [path, books, finder]);
  useEffect(() => {
    if (path !== catalog) return;
    const shared = sharedSelection(catalog);
    if (
      shared &&
      selectionLink(catalog, shared) !== selectionLink(catalog, finder)
    ) {
      history.replaceState(history.state, "", catalog);
    }
  }, [path, finder]);
  function returnToCatalog() {
    const key = history.state?.fromCatalog;
    if (!visits.current.has(key)) return false;
    history.back();
    return true;
  }
  useEffect(() => {
    function syncLocal(event: StorageEvent) {
      if (event.storageArea !== localStorage) return;
      if (
        (event.key === guestKey ||
          event.key === null ||
          event.key.startsWith(guestPrefix)) &&
        !guestInMemory.current
      )
        setGuest(guestFavorites());
      if (!restoringAccount && (event.key === recentKey || event.key === null))
        setRecent(localList(recentKey));
    }
    window.addEventListener("storage", syncLocal);
    return () => window.removeEventListener("storage", syncLocal);
  }, [recentKey, restoringAccount]);
  // Background catalog refreshes are not visits, even with a book open in another tab.
  const viewedId = books?.find((b) => bookUrl(b) === path)?.id;
  useEffect(() => {
    if (restoringAccount) return;
    const previous = localList(recentKey);
    if (skipGuest.current !== path) skipGuest.current = "";
    if (!viewedId || (!me && skipGuest.current === path)) {
      setRecent(previous);
      return;
    }
    const next = [viewedId, ...previous.filter((id) => id !== viewedId)].slice(
      0,
      5,
    );
    saveList(recentKey, next);
    setRecent(next);
  }, [recentKey, path, viewedId, restoringAccount]);
  function clearRecent() {
    saveList(recentKey, []);
    setRecent([]);
  }
  async function toggleFavorite(book: Book) {
    if (pendingSave.current || restoringAccount) return;
    const add = !favorites.includes(book.id);
    if (!me) {
      if (sessionStorage.getItem(ticketKey)) return;
      const key = guestPrefix + book.id;
      try {
        if (add) localStorage.setItem(key, "1");
        else if (localList(guestKey).includes(book.id))
          localStorage.setItem(key, "0");
        else localStorage.removeItem(key);
      } catch {
        guestInMemory.current = true;
      }
      setGuest((previous) => {
        const rest = previous.filter((id) => id !== book.id);
        return add ? [book.id, ...rest] : rest;
      });
      return;
    }
    const session = sessionStorage.getItem(ticketKey);
    if (!session) return;
    const rev = ++revision.current;
    pendingSave.current = true;
    setSaving(true);
    try {
      const data = await request<{ favorites: string[] }>("reader/favorites", {
        book_code: book.id,
        saved: add,
      });
      if (rev === revision.current) setSaved(data.favorites);
    } catch (e) {
      if (rev !== revision.current) return;
      if (uncertain(e)) {
        // A lost response can follow a committed save. Read once, never replay the write.
        const latest = await request<Pick<MyLibrary, "favorites">>(
          "reader/library",
          undefined,
          session,
          true,
        ).catch(() => undefined);
        if (
          rev !== revision.current ||
          session !== sessionStorage.getItem(ticketKey)
        )
          return;
        if (latest) {
          setSaved(latest.favorites);
          tell(
            latest.favorites.includes(book.id) !== add
              ? "Изменение не подтверждено. Показано текущее избранное."
              : add
                ? "Книга в избранном"
                : "Книга убрана из избранного",
          );
          return;
        }
      }
      setError(message(e));
    } finally {
      if (rev === revision.current) {
        revision.current++;
        pendingSave.current = false;
        setSaving(false);
      }
    }
  }
  const selected = action && "book" in action ? action.book : undefined;
  const current = selected && books?.find((b) => b.id === selected.id);
  const reserved = (b: Book) =>
    holds?.some(
      (h) => h.state === "held" && h.title === b.title && h.author === b.author,
    );
  const borrowed = (b: Book) =>
    loans.find((l) => !l.return_date && l.edition === b.id);
  const activeCount =
    (holds?.filter((h) => h.state === "held").length ?? 0) +
    loans.filter((l) => !l.return_date).length;
  function clearAccount() {
    visits.current.clear();
    focusBook.current = "";
    skipGuest.current = currentPath();
    revision.current++;
    pendingSave.current = false;
    setSaving(false);
    setSaved([]);
    setFinder(defaults);
    setLoans([]);
    profile(initial);
    setRecent([]);
    setMe(null);
    setHolds(null);
    setNotice(null);
  }
  const lastRefresh = useRef(0);
  const fetching = useRef(0);
  function refresh() {
    return load(false);
  }
  async function load(passive: boolean) {
    // Background ticks must not supersede a slow manual refresh or a post-action read.
    if (passive && fetching.current) return;
    const restoring = Boolean(sessionStorage.getItem(ticketKey));
    const n = ++version.current;
    fetching.current = n;
    lastRefresh.current = 0;
    try {
      const catalog = await request<{ items: Book[] }>(
        "catalog",
        undefined,
        null,
      );
      if (n !== version.current) return;
      setBooks(catalog.items);
      const token = sessionStorage.getItem(ticketKey);
      let updated: MyLibrary | undefined;
      if (token) {
        const user = await request<Account>(
          "auth/me",
          undefined,
          token,
          passive,
        );
        if (n !== version.current) return;
        if (user.role !== "reader") {
          sessionStorage.removeItem(ticketKey);
          throw Error(staffMessage);
        }
        const rev = revision.current;
        const [data, library] = await Promise.all([
          request<{ items: Hold[] }>("reservations", undefined, token, passive),
          request<MyLibrary>("reader/library", undefined, token, passive),
        ]);
        if (n !== version.current) return;
        setMe(user);
        setHolds(data.items);
        setLoans(library.loans);
        updated = library;
        profile(library.reading ?? initial);
        if (rev === revision.current && !pendingSave.current)
          setSaved(library.favorites);
      }
      lastRefresh.current = Date.now();
      setError((prev) =>
        !token && passive && prev === expiredMessage ? prev : "",
      );
      return updated;
    } catch (e) {
      if (n !== version.current) return;
      if (restoring && !sessionStorage.getItem(ticketKey)) {
        clearAccount();
        setAction((a) =>
          a?.mode === "login" || a?.mode === "register" ? a : null,
        );
      }
      setError(message(e));
    } finally {
      if (fetching.current === n) fetching.current = 0;
    }
  }
  useEffect(() => {
    // A ticket, Telegram or background request may expire independently.
    const expire = () => {
      version.current++;
      lastRefresh.current = 0;
      clearAccount();
      setAction(null);
      tell("");
      setError(expiredMessage);
    };
    window.addEventListener(expired, expire);
    void refresh();
    const update = () => {
      if (!document.hidden) void load(true);
    };
    const timer = setInterval(update, 20000);
    window.addEventListener("focus", update);
    window.addEventListener("online", update);
    return () => {
      version.current++;
      clearInterval(timer);
      window.removeEventListener("focus", update);
      window.removeEventListener("online", update);
      window.removeEventListener(expired, expire);
    };
  }, []);
  function open(next: Action | null) {
    setFormError("");
    setAction(next);
  }
  function navigate(url: string) {
    tell("");
    if (url !== currentPath()) {
      // Keep searches and personal filters in this tab's memory only.
      const state = { ...history.state, top: window.scrollY };
      let next = null;
      if (currentPath() === catalog) {
        const id = ++serial.current;
        if (visits.current.size >= 40)
          visits.current.delete(visits.current.keys().next().value!);
        visits.current.set(id, { finder, book: isBookPath(url) ? url : "" });
        state.visit = id;
        if (isBookPath(url)) next = { fromCatalog: id };
      }
      history.replaceState(state, "");
      history.pushState(next, "", url);
      setPath(currentPath());
    }
    window.scrollTo(0, 0);
    document.querySelector("main")?.focus({ preventScroll: true });
  }
  useEffect(() => {
    const previous = history.scrollRestoration;
    history.scrollRestoration = "manual";
    function back(event: PopStateEvent) {
      tell("");
      const target = currentPath();
      const saved =
        target === catalog ? visits.current.get(event.state?.visit) : undefined;
      if (target === catalog) {
        setFinder(saved?.finder ?? sharedSelection(catalog) ?? defaults);
        focusBook.current = saved?.book ?? "";
      }
      setPath(target);
      open(null);
      setNotice(null);
      requestAnimationFrame(() => {
        if (currentPath() !== target) return;
        window.scrollTo(
          0,
          target === catalog && !saved ? 0 : (event.state?.top ?? 0),
        );
        const link = document.activeElement;
        if (saved?.book && link?.matches(".shelf h3 a")) {
          const box = link.getBoundingClientRect();
          if (box.top < 80 || box.bottom > innerHeight)
            link.scrollIntoView({ block: "center" });
        }
      });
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
    else if (url === reservations || Date.now() - lastRefresh.current > 5000)
      void refresh();
  }
  function reserve(book: Book) {
    if (reserved(book) || borrowed(book)) go(reservations);
    else open({ mode: me ? "confirm" : "login", book });
  }
  // Reconcile ambiguous writes only against this reader's refreshed account.
  // Never substitute another available copy or resubmit a write on reconnect.
  useEffect(() => {
    if (busy || action?.mode !== "verify" || !me || !holds) return;
    const { target } = action;
    if (target.kind === "wait") {
      if (!reading.waiting.some((w) => w.id === target.edition)) return;
    } else {
      const match = holds.find((h) =>
        target.kind === "cancel"
          ? h.id === target.id && h.state === "cancelled"
          : h.state === "held" &&
            h.book_code === target.copy &&
            h.requested_due_date === target.due,
      );
      if (!match) return;
      setNotice({ id: match.id, state: match.state });
    }
    open(null);
    navigate(reservations);
    if (target.kind === "wait") tell("Вы в листе ожидания");
  }, [busy, action, me, holds, reading.waiting]);
  const cancelId =
    action?.mode === "cancel"
      ? action.hold.id
      : action?.mode === "verify" && action.target.kind === "cancel"
        ? action.target.id
        : undefined;
  const changedHold =
    cancelId === undefined
      ? undefined
      : holds?.find(
          (h) =>
            h.id === cancelId &&
            h.state !== "held" &&
            !(action?.mode === "verify" && h.state === "cancelled"),
        );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !action) return;
    if (changedHold) {
      open(null);
      return;
    }
    setBusy(true);
    setFormError("");
    setNotice(null);
    let target: Verification | undefined;
    try {
      // The finally block refreshes the account, including on manual rechecks.
      if (action.mode === "verify") return;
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
        visits.current.clear();
        setFinder((prev) => ({ ...prev, personal: "", favorites: false }));
        setRecent([]);
        sessionStorage.setItem(ticketKey, user.token);
        setMe(user);
        if (action.mode === "register" && !action.book) {
          navigate(reservations);
        }
        open(action.book ? { mode: "confirm", book: action.book } : null);
      } else if (action.mode === "confirm") {
        if (!current || !me) return;
        if (reserved(current) || borrowed(current)) {
          open(null);
          navigate(reservations);
          return;
        }
        const form = new FormData(event.currentTarget);
        if (!current.available.length) {
          if (!reading.waiting.some((w) => w.id === current.id)) {
            if (!form.has("wait")) return;
            target = { kind: "wait", edition: current.id };
            await request("reader/reading", {
              kind: "wait",
              book_code: current.id,
              join: true,
            });
          }
          open(null);
          navigate(reservations);
          if (target) tell("Вы в листе ожидания");
          return;
        }
        if (!form.has("due_date")) return;
        target = {
          kind: "reserve",
          copy: current.available[0],
          due: String(form.get("due_date")),
        };
        const h = await request<{ id: number }>("reservations", {
          book_code: target.copy,
          due_date: target.due,
        });
        setNotice({ id: h.id, state: "held" });
        navigate(reservations);
        open(null);
      } else {
        target = { kind: "cancel", id: action.hold.id };
        await request("reservations/" + action.hold.id + "/cancel", {});
        setNotice({ id: action.hold.id, state: "cancelled" });
        open(null);
      }
    } catch (e) {
      if (
        !sessionStorage.getItem(ticketKey) &&
        action.mode !== "login" &&
        action.mode !== "register"
      ) {
        clearAccount();
        open({ mode: "login", book: current });
      } else if (
        (action.mode === "cancel" || action.mode === "confirm") &&
        target &&
        uncertain(e)
      ) {
        const verify: Action = {
          mode: "verify",
          target,
          title:
            action.mode === "cancel" ? action.hold.title : action.book.title,
        };
        setAction((previous) => (previous === action ? verify : previous));
        return;
      }
      setFormError(message(e));
    } finally {
      await refresh();
      setBusy(false);
    }
  }
  async function logout() {
    setBusy(true);
    const token = sessionStorage.getItem(ticketKey);
    version.current++;
    sessionStorage.removeItem(ticketKey);
    clearAccount();
    setError("");
    tell("");
    if (mine) navigate(catalog);
    try {
      if (token) await request("auth/logout", {}, token);
    } catch {
      setError(
        "Вы вышли на этом устройстве. Сервер не подтвердил завершение сеанса.",
      );
    } finally {
      setBusy(false);
    }
  }
  return {
    books,
    holds,
    reading,
    feedback,
    pending,
    update,
    finder,
    setFinder,
    findBooks,
    returnToCatalog,
    loans,
    favorites,
    saving: saving || restoringAccount,
    toggleFavorite,
    recent,
    clearRecent,
    me,
    mine,
    path,
    busy,
    error,
    sessionExpired: error === expiredMessage,
    formError,
    notice,
    action,
    changedHold,
    current,
    selected,
    open,
    go,
    reserve,
    reserved,
    borrowed,
    activeCount,
    refresh,
    submit,
    logout,
  };
}
export type Reader = ReturnType<typeof useReader>;
