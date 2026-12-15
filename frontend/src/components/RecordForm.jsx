// A form drawn from the data model: labels, types, limits, allowed values and parent records are already known.
// The server checks the same rules again; its message appears under the input it belongs to and nothing typed is lost.
import { useEffect, useId, useRef, useState } from "react";
import { api, pathOf } from "../lib/api.js";
import { useLookup } from "../lib/data.js";
import { moment as signature, shake } from "../lib/motion.js";
import { MODEL } from "../model.gen.js";
import { FileUpload } from "./FileUpload.jsx";
import { toast } from "./Toast.jsx";

const TYPE = { int: "number", real: "number", money: "number", date: "date", time: "time", email: "email", phone: "tel", url: "url" };
const local = (v) => (v ? new Date(new Date(v).getTime() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : "");
function rangeText(f) {
  if (f.ref || (f.min === undefined && f.max === undefined)) return "";
  if (f.max === undefined || f.max >= 1e8) return ` (từ ${f.min ?? 0})`;
  return ` (${f.min ?? "…"}–${f.max})`;
}
export function Input({ f, value, onChange, error }) {
  const id = useId();
  const rows = useLookup(f.ref, f.role ? { of: f.role } : {});
  if (f.type === "bool") return <label className="check"><input type="checkbox" checked={!!Number(value)} onChange={(e) => onChange(e.target.checked ? 1 : 0)} /> {f.label}</label>;
  const p = { id, name: f.name, value: value ?? "", required: !!f.required, "aria-invalid": !!error, "aria-describedby": error ? `${id}e` : undefined, onChange: (e) => onChange(e.target.value) };
  let control;
  if (f.ref || f.enum)
    control = (
      <select {...p}>
        <option value="">— Chọn —</option>
        {(f.enum ? f.enum.map((x) => ({ id: x, label: x })) : rows).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    );
  else if (f.type === "longtext") control = <textarea rows={4} maxLength={f.maxLength ?? 5000} {...p} />;
  else if (f.type === "file") control = <FileUpload id={id} value={value} onChange={onChange} />;
  else if (f.type === "datetime") control = <input type="datetime-local" {...p} value={local(value)} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : "")} />;
  else control = <input type={TYPE[f.type] ?? "text"} min={f.min} max={f.max} step={f.type === "real" ? "any" : undefined} minLength={f.minLength} maxLength={f.maxLength} {...p} />;
  return (
    <div className={`field${["longtext", "file"].includes(f.type) ? " full" : ""}`}>
      <label htmlFor={id}>{f.label}{f.required && <b aria-hidden="true"> *</b>}<small>{rangeText(f)}</small></label>
      {control}
      {error && <p className="error" id={`${id}e`}>{error}</p>}
    </div>
  );
}
/**
 * fields: {name, label} (label as in the blueprint) or just the column name; `role` narrows a user picker to one role.
 * Motion: the button turns into a spinner, then "✓ Đã lưu"; a refused save shakes the first wrong input and puts the cursor there
 * (a conflict without a field shakes the whole form). moment: the signature of the main flow, once, after a successful save.
 * @param {{table:string, fields:(string|{name:string,label?:string})[], item?:Record<string, any>, initial?:Record<string, any>, fixed?:Record<string, any>, submit?:string, done?:(item:any)=>void, onCancel?:()=>void, children?:any, moment?:object}} p
 */
export function RecordForm({ table, fields, item, initial = {}, fixed = {}, submit = "Lưu", done, onCancel, children, moment }) {
  const meta = Object.fromEntries(MODEL[table].fields.map((f) => [f.name, f]));
  const list = fields.map((f) => (typeof f === "string" ? meta[f] : { ...meta[f.name], ...f })).filter((f) => f?.type);
  const blank = () => Object.fromEntries(list.map((f) => [f.name, item?.[f.name] ?? initial[f.name] ?? ""]));
  const [v, setV] = useState(blank);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);
  const [tries, setTries] = useState(0);
  const form = useRef(null);
  useEffect(() => {
    if (!tries) return;
    const bad = form.current?.querySelector("[aria-invalid=true]");
    shake(bad?.closest(".field") ?? form.current);
  }, [tries]);
  useEffect(() => {
    if (!ok) return;
    const t = setTimeout(() => setOk(false), 1400);
    return () => clearTimeout(t);
  }, [ok]);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const body = { ...v, ...fixed };
      const r = item ? await api.patch(`${pathOf(table)}/${item.id}`, body) : await api.post(pathOf(table), body);
      toast(item ? "Đã lưu thay đổi" : `Đã thêm ${MODEL[table].label.toLowerCase()}`);
      if (!item) setV(blank());
      setOk(true);
      if (moment) signature(moment);
      done?.(r.item);
    } catch (err) {
      setErrors(err.fields ?? {});
      setTries((n) => n + 1);
      toast(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form ref={form} className="form" onSubmit={save} noValidate>
      {list.map((f) => <Input key={f.name} f={f} value={v[f.name]} error={errors[f.name]} onChange={(x) => setV((o) => ({ ...o, [f.name]: x }))} />)}
      {children}
      <div className="form-actions">
        {onCancel && <button type="button" className="btn quiet" onClick={onCancel}>Hủy</button>}
        <button type="submit" data-motion="save" className={`btn primary${ok ? " done" : ""}`} disabled={busy} aria-live="polite">{busy ? <><i className="spin" aria-hidden="true" /> Đang lưu…</> : ok ? "✓ Đã lưu" : submit}</button>
      </div>
    </form>
  );
}
