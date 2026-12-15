import { show } from "../lib/format.js";
import { MODEL } from "../model.gen.js";
import { Chip } from "./Chip.jsx";
/** label → value pairs of one record. names: columns to show (default: all that people may read) */
export function Facts({ table, item, names = undefined }) {
  const list = MODEL[table].fields.filter((f) => (names ? names.includes(f.name) : !f.server && !["json", "file"].includes(f.type)));
  return <dl className="facts">{list.map((f) => <div key={f.name}><dt>{f.label}</dt><dd>{f.enum ? <Chip>{show(f, item)}</Chip> : show(f, item)}</dd></div>)}</dl>;
}
