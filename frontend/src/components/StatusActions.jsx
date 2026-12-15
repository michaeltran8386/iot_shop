import { useState } from "react";
import { api, pathOf } from "../lib/api.js";
import { changed, moment as signature, slideOut } from "../lib/motion.js";
import { Modal } from "./Modal.jsx";
import { toast } from "./Toast.jsx";
const NO = /từ chối|hủy|loại|khóa|không/i;
/**
 * Buttons that move a record to its next state; moves that need a reason ask for it first.
 * Motion: in a queue (leave: true) the card slides right when approved, left when refused, and the next one rises;
 * elsewhere the status chip fades to its new colour. moment: the signature of the main flow, after the primary move.
 * @param {{table:string, row:Record<string, any>, moves:{to:string,label:string,reason?:boolean,primary?:boolean}[], done?:()=>void, column?:string, leave?:boolean, moment?:object}} p
 */
export function StatusActions({ table, row, moves, done, column = "status", leave = false, moment }) {
  const [ask, setAsk] = useState(null);
  const [reason, setReason] = useState("");
  const [at, setAt] = useState(null);
  const go = async (m, why, el = at) => {
    try {
      await api.patch(`${pathOf(table)}/${row.id}`, { [column]: m.to, reason: why });
      toast(`Đã chuyển sang "${m.to}"`);
      setAsk(null);
      setReason("");
      const card = el?.closest("[data-flip]");
      if (leave && card) await slideOut(card, NO.test(m.to) || m.reason ? -1 : 1);
      else changed(card?.querySelector(".chip"));
      if (m.primary && moment) signature(moment);
      done?.();
    } catch (e) {
      toast(e);
    }
  };
  const send = (e) => {
    e.preventDefault();
    go(ask, reason);
  };
  return (
    <>
      {moves.map((m) => (
        <button type="button" key={m.to} data-motion={leave ? (NO.test(m.to) ? "reject" : "approve") : "status"} className={`btn ${m.primary ? "primary" : "quiet"}`}
          onClick={(e) => (setAt(e.currentTarget), m.reason ? setAsk(m) : go(m, undefined, e.currentTarget))}>{m.label}</button>
      ))}
      {ask && (
        <Modal title={ask.label} onClose={() => setAsk(null)}>
          <form className="form" onSubmit={send}>
            <div className="field full"><label htmlFor="why">Lý do <b aria-hidden="true">*</b></label><textarea id="why" required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
            <div className="form-actions"><button type="submit" className="btn primary">{ask.label}</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}
