// A queue to work through (approvals, requests): the list on the left, the open item on the right with its decision
// buttons. Deciding slides the item away (right = approved, left = refused), the next one rises into place and the count
// goes down. Oldest first. On phones the list sits above the item.
import { useEffect, useRef, useState } from "react";
import { useList } from "../lib/data.js";
import { show } from "../lib/format.js";
import { rise } from "../lib/motion.js";
import { MODEL } from "../model.gen.js";
import { Facts } from "./Facts.jsx";
import { CountUp, useFlip } from "./Motion.jsx";
import { Empty, Failed, Loading } from "./States.jsx";
import { StatusActions } from "./StatusActions.jsx";

/** @param {{table:string, columns:{name:string,label:string}[], fixed:object, moves:{to:string,label:string,reason?:boolean,primary?:boolean}[], column?:string, empty:any, error?:any, moment?:object, counter?:string}} p */
export function Inbox({ table, columns, fixed, moves, column = "status", empty, error: errorText, moment, counter = "đang chờ" }) {
  const { items, total, loading, error, data, reload } = useList(table, { ...fixed, sort: "id", size: 50 });
  const [pick, setPick] = useState(null);
  const list = useRef(null);
  const pane = useRef(null);
  const meta = Object.fromEntries(MODEL[table].fields.map((f) => [f.name, f]));
  const cur = items.find((r) => r.id === pick) ?? items[0];
  const curId = cur?.id;
  useFlip(list, [items.map((r) => r.id).join()]);
  useEffect(() => {
    if (curId) rise(pane.current);
  }, [curId]);
  if (error && !data) return <Failed error={error} retry={reload}>{errorText}</Failed>;
  if (loading && !data) return <Loading rows={4} />;
  if (!items.length) return <Empty>{empty}</Empty>;
  const [lead, ...rest] = columns;
  return (
    <div className="inbox" data-motion="queue">
      <p className="count" aria-live="polite"><b><CountUp value={total} /></b> {counter}</p>
      <ol ref={list} aria-label={`${MODEL[table].label} ${counter}`}>
        {items.map((r) => (
          <li key={r.id} data-flip={r.id}>
            <button type="button" aria-current={cur?.id === r.id} onClick={() => setPick(r.id)}>
              <b>{show(meta[lead.name] ?? lead, r)}</b>
              <small>{rest.slice(0, 2).map((c) => show(meta[c.name] ?? c, r)).join(" · ")}</small>
            </button>
          </li>
        ))}
      </ol>
      <section className="panel" ref={pane} data-flip={`open-${cur.id}`}>
        <Facts table={table} item={cur} />
        <div className="form-actions">
          <StatusActions table={table} row={cur} moves={moves} column={column} leave moment={moment} done={() => (setPick(null), reload())} />
        </div>
      </section>
    </div>
  );
}
