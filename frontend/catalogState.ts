export const defaults = {
  query: "",
  genre: "",
  author: "",
  year: "",
  view: "",
  personal: "",
  stock: false,
  favorites: false,
  sort: "catalog",
  list: false,
  expanded: false,
};
export type Finder = typeof defaults;
const fields = ["query", "author", "genre", "year", "view"] as const;
const order = ["catalog", "author", "year", "rating", "title"];
const marker = (catalog: string) =>
  catalog.startsWith("#") ? catalog + "?" : "#filters?";

// Only explicit public filters go into a shared link. Fragments stay out of HTTP requests.
export function selectionLink(catalog: string, finder: Finder) {
  const params = new URLSearchParams();
  for (const key of fields)
    if (finder[key].trim()) params.set(key, finder[key].trim());
  if (finder.stock) params.set("stock", "1");
  if (finder.list) params.set("list", "1");
  if (finder.sort !== defaults.sort) params.set("sort", finder.sort);
  const base = new URL(catalog, location.origin + location.pathname);
  if (params.size) base.hash = marker(catalog) + params;
  return base.href;
}

export function sharedSelection(catalog: string): Finder | undefined {
  const start = marker(catalog);
  if (!location.hash.startsWith(start)) return;
  const params = new URLSearchParams(location.hash.slice(start.length));
  const result = { ...defaults };
  for (const key of fields) {
    const value = params.get(key)?.trim();
    if (value && value.length <= 180 && !/[\u0000-\u001f]/.test(value))
      result[key] = value;
  }
  const sort = params.get("sort");
  if (sort && order.includes(sort)) result.sort = sort;
  result.stock = params.get("stock") === "1";
  result.list = params.get("list") === "1";
  return result;
}
