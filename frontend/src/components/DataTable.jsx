// Search, filters, sort, pages, CSV export; a table on wide screens, cards on phones. Every state has its own text.
// Motion: rows glide to their new place after sort/filter/delete (FLIP), a removed row folds away with "Hoàn tác" for 5 s,
// opening a row shares one view transition with the detail page.
import { useEffect, useRef, useState } from "react";
import { api, download, pathOf, query } from "../lib/api.js";
import { useList, useLookup } from "../lib/data.js";
import { show } from "../lib/format.js";
import { collapse, openWith, rise } from "../lib/motion.js";
import { MODEL } from "../model.gen.js";
import { Chip } from "./Chip.jsx";
import { CountUp, useFlip } from "./Motion.jsx";
import { Empty, Failed, Loading } from "./States.jsx";
import { toast } from "./Toast.jsx";

export function useNarrow(px = 640) {
  const q = `(max-width: ${px}px)`;
  const [v, set] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => set(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [q]);
  return v;
}
function Filter({ field, value, onChange, enumLabels = {} }) {
  const rows = useLookup(field.ref);
  const options = field.enum ? field.enum.map((x) => ({ id: x, label: enumLabels[field.name]?.[x] ?? x })) : rows;
  return (
    <label className="filter">
      <span>{field.label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Tất cả</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
const isNumber = (f) => ["int", "real", "money"].includes(f?.type) && !f.ref;
/**
 * @param {{table:string, columns:{name:string,label:string,render?:(row:any)=>any}[], filters?:string[], fixed?:object, actions?:(row:any, reload:()=>void)=>any, onOpen?:(row:any)=>void, empty:any, error?:any, size?:number, exportable?:boolean, removable?:boolean, counter?:string, enumLabels?:Record<string, Record<string, string>>}} p
 * filters: only columns with {values} or -> another table. fixed: conditions the user cannot change.
 * removable: show "Xóa" (archive) — the row folds away at once, the server is asked 5 s later unless "Hoàn tác" was pressed.
 * counter: a word after the live number of rows ("đang chờ") — it counts down as items are handled.
 */
export function DataTable({
  table,
  columns,
  filters = [],
  fixed = {},
  actions,
  onOpen,
  empty,
  error: errorText,
  size = 10,
  exportable = true,
  removable = false,
  counter,
  enumLabels = {},
}) {
  const meta = Object.fromEntries(MODEL[table].fields.map((f) => [f.name, f]));
  const [q, setQ] = useState("");
  const [f, setF] = useState({});
  const [sort, setSort] = useState("");
  const [page, setPage] = useState(1);
  const narrow = useNarrow();
  const { items: all, total, loading, error, data, reload } = useList(table, { ...f, ...fixed, q, sort, page, size });
  const [gone, setGone] = useState([]);
  const items = all.filter((r) => !gone.includes(r.id));
  const box = useRef(null);
  useFlip(box, [items.map((r) => r.id).join()]);
  const remove = async (r, el) => {
    await collapse(el);
    setGone((g) => [...g, r.id]);
    const later = setTimeout(
      () =>
        api.del(`${pathOf(table)}/${r.id}`).then(reload, (e) => {
          setGone((g) => g.filter((x) => x !== r.id));
          toast(e);
        }),
      5000,
    );
    toast(`Đã xóa ${MODEL[table].label.toLowerCase()} ${r.name ?? r.title ?? r.code ?? `#${r.id}`}`, {
      undo: () => {
        clearTimeout(later);
        setGone((g) => g.filter((x) => x !== r.id));
        requestAnimationFrame(() => rise(box.current?.querySelector(`[data-flip="${r.id}"]`)));
      },
    });
  };
  const open = (r, e) => openWith(e.currentTarget.closest("[data-flip]"), () => onOpen(r));
  const narrowDown = (fn) => {
    fn();
    setPage(1);
  };
  const cell = (c, r) => {
    if (c.render) return c.render(r);
    const m = meta[c.name] ?? c;
    return m.enum ? <Chip>{enumLabels[c.name]?.[r[c.name]] ?? show(m, r)}</Chip> : show(m, r);
  };
  const buttons = (r) => (
    <>
      {onOpen && (
        <button type="button" className="btn quiet" data-motion="open" onClick={(e) => open(r, e)}>
          Xem chi tiết
        </button>
      )}
      {actions?.(r, reload)}
      {removable && (
        <button type="button" className="btn quiet" data-motion="remove" onClick={(e) => remove(r, e.currentTarget.closest("[data-flip]"))}>
          Xóa
        </button>
      )}
    </>
  );
  const hasButtons = !!(actions || onOpen || removable);
  const pages = Math.max(1, Math.ceil(total / size));
  let body;
  if (error && !data)
    body = (
      <Failed error={error} retry={reload}>
        {errorText}
      </Failed>
    );
  else if (loading && !data) body = <Loading rows={6} />;
  else if (!items.length) body = <Empty>{empty}</Empty>;
  else if (narrow)
    body = (
      <ul className="cards" ref={box}>
        {items.map((r) => (
          <li key={r.id} data-flip={r.id}>
            {columns.map((c, i) => (
              <div key={c.name} className={i ? "" : "lead"}>
                <span>{c.label}</span>
                <b>{cell(c, r)}</b>
              </div>
            ))}
            {hasButtons && <div className="row-actions">{buttons(r)}</div>}
          </li>
        ))}
      </ul>
    );
  else
    body = (
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {columns.map((c) => (
                <th
                  key={c.name}
                  className={isNumber(meta[c.name]) ? "num" : ""}
                  aria-sort={sort === c.name ? "ascending" : sort === `-${c.name}` ? "descending" : "none"}
                >
                  {meta[c.name] ? (
                    <button type="button" onClick={() => setSort(sort === c.name ? `-${c.name}` : c.name)}>
                      {c.label}
                      <i aria-hidden="true">{sort === c.name ? " ↑" : sort === `-${c.name}` ? " ↓" : ""}</i>
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
              {hasButtons && (
                <th className="col-actions-sticky">
                  <span className="sr">Thao tác</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody ref={box}>
            {items.map((r) => (
              <tr key={r.id} data-flip={r.id}>
                {columns.map((c) => (
                  <td key={c.name} className={isNumber(meta[c.name]) ? "num" : ""}>
                    {cell(c, r)}
                  </td>
                ))}
                {hasButtons && (
                  <td className="col-actions-sticky">
                    <div className="row-actions">{buttons(r)}</div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  return (
    <section className="data" data-motion="flip">
      <div className="bar">
        {counter && data && (
          <b className="count" aria-live="polite">
            <CountUp value={total - gone.length} /> {counter}
          </b>
        )}
        <label className="filter search">
          <span>Tìm kiếm</span>
          <input
            type="search"
            value={q}
            onChange={(e) => narrowDown(() => setQ(e.target.value))}
            placeholder={`Tìm trong ${MODEL[table].label.toLowerCase()}`}
          />
        </label>
        {filters.map((n) => (
          <Filter
            key={n}
            field={meta[n]}
            value={f[n] ?? ""}
            onChange={(v) => narrowDown(() => setF({ ...f, [n]: v }))}
            enumLabels={enumLabels}
          />
        ))}
        <span className="grow" />
        {exportable && (
          <button
            type="button"
            className="btn quiet"
            onClick={() => download(`${pathOf(table)}/export.csv${query({ ...f, ...fixed, q })}`, `${table}.csv`).catch(toast)}
          >
            Tải CSV
          </button>
        )}
      </div>
      {body}
      {total > size && (
        <div className="pager">
          <span>{total} kết quả</span>
          <button type="button" className="btn quiet" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Trước
          </button>
          <span>
            Trang {page}/{pages}
          </span>
          <button type="button" className="btn quiet" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Sau
          </button>
        </div>
      )}
    </section>
  );
}
