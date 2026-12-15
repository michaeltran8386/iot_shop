// Day × hour calendar. Free cells can be booked, taken cells show what is there; the server has the last word on clashes.
import { useState } from "react";
import { useList } from "../lib/data.js";
import { today } from "../lib/format.js";
import { useNarrow } from "./DataTable.jsx";
import { Failed, Loading } from "./States.jsx";
import { ripple } from "../lib/motion.js";

const add = (d, n) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 864e5).toISOString().slice(0, 10);
const DAY = new Intl.DateTimeFormat("vi-VN", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });
const hm = (v) => new Date(v).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
const two = (n) => String(n).padStart(2, "0");
const clock = (m) => `${two(Math.floor(m / 60))}:${two(m % 60)}`;
const iso = (d, m) => new Date(`${d}T${clock(m)}:00+07:00`).toISOString();
/**
 * @param {{table:string, start?:string, end?:string, hours?:[number,number], step?:number, title:(row:object)=>string, className?:(row:object)=>string, fixed?:object, onSlot?:(startIso:string,endIso:string)=>void, onOpen?:(row:object)=>void, error?:any}} p
 */
export function Calendar({ table, start = "starts_at", end = "ends_at", hours = [6, 18], step = 60, title, className = () => "", fixed = {}, onSlot, onOpen, error: errorText }) {
  const [from, setFrom] = useState(today());
  const narrow = useNarrow(760);
  const days = Array.from({ length: narrow ? 1 : 7 }, (_, i) => add(from, i));
  const { items, loading, error, data, reload } = useList(table, { ...fixed, [`${start}_from`]: add(days[0], -1), [`${start}_to`]: add(days.at(-1), 1), size: 200, sort: start });
  const slots = Array.from({ length: ((hours[1] - hours[0]) * 60) / step }, (_, i) => hours[0] * 60 + i * step);
  const now = new Date().toISOString();
  const cell = (d, m) => {
    const a = iso(d, m);
    const b = iso(d, m + step);
    const here = items.filter((r) => r[start] < b && (r[end] ?? r[start]) > a);
    return (
      <div key={`${d}-${m}`} className="slot">
        {here.map((r) => <button type="button" key={r.id} className={`event ${className(r)}`} onClick={() => onOpen?.(r)}><b>{hm(r[start])}</b> {title(r)}</button>)}
        {!here.length && onSlot && b > now && <button type="button" className="free" aria-label={`Đặt ${DAY.format(new Date(d))} lúc ${hm(a)}`} data-motion="slot" onClick={(e) => (ripple(e.currentTarget, e), onSlot(a, b))}>+</button>}
      </div>
    );
  };
  if (error && !data) return <Failed error={error} retry={reload}>{errorText}</Failed>;
  return (
    <section className="calendar">
      <div className="bar">
        <button type="button" className="btn quiet" onClick={() => setFrom(add(from, -days.length))}>{narrow ? "Hôm trước" : "Tuần trước"}</button>
        <label className="filter"><span>Từ ngày</span><input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
        <button type="button" className="btn quiet" onClick={() => setFrom(add(from, days.length))}>{narrow ? "Hôm sau" : "Tuần sau"}</button>
      </div>
      {loading && !data ? <Loading rows={6} /> : (
        <div className="cal" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` }}>
          <span />
          {days.map((d) => <b key={d} className={d === today() ? "now" : ""}>{DAY.format(new Date(d))}</b>)}
          {slots.flatMap((m) => [<small key={m}>{clock(m)}</small>, ...days.map((d) => cell(d, m))])}
        </div>
      )}
    </section>
  );
}
