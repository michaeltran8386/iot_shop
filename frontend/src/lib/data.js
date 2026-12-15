// useList / useItem load data and refresh by themselves when the table changes on the server (asked every 4 s).
import { useCallback, useEffect, useRef, useState } from "react";
import { api, pathOf, query, token } from "./api.js";

const listeners = new Set();
let since = Date.now();
let timer = null;
async function poll() {
  if (document.hidden || !token.get()) return;
  const r = await api.get(`/changes?since=${since}`).catch(() => null);
  if (!r) return;
  since = r.now;
  for (const l of listeners) if (l.tables.some((t) => r.tables.includes(t))) l.run();
}
/** runs fn when one of the tables changed on the server: someone else's edit shows up without reloading */
export function useLive(tables, fn) {
  const ref = useRef(fn);
  ref.current = fn;
  const key = tables.join();
  useEffect(() => {
    const l = { tables: key.split(","), run: () => ref.current() };
    listeners.add(l);
    timer ??= setInterval(poll, 4000);
    return () => {
      listeners.delete(l);
      if (!listeners.size) {
        clearInterval(timer);
        timer = null;
      }
    };
  }, [key]);
}
export function useGet(path, tables = []) {
  const [s, set] = useState({ data: null, error: null, loading: true });
  const load = useCallback(() => {
    if (!path) return Promise.resolve();
    return api.get(path).then((data) => set({ data, error: null, loading: false }), (error) => set((o) => ({ ...o, error, loading: false })));
  }, [path]);
  useEffect(() => {
    set((o) => ({ ...o, loading: true }));
    load();
  }, [load]);
  useLive(tables, load);
  return { ...s, reload: load };
}
export function useList(table, params = {}) {
  const r = useGet(`${pathOf(table)}${query(params)}`, [table]);
  return { ...r, items: r.data?.items ?? [], total: r.data?.total ?? 0 };
}
export function useItem(table, id) {
  const r = useGet(id ? `${pathOf(table)}/${id}` : null, [table]);
  return { ...r, item: r.data?.item ?? null };
}
const cache = new Map();
/** id + label of the rows a form or filter may point to */
export function useLookup(table, params = {}) {
  const key = table ? `/lookup/${table}${query(params)}` : "";
  const [items, set] = useState(cache.get(key) ?? []);
  useEffect(() => {
    if (!key) return;
    api.get(key).then((r) => {
      cache.set(key, r.items);
      set(r.items);
    }, () => {});
  }, [key]);
  return items;
}
