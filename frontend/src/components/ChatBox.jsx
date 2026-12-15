import { useState } from "react";
import { api } from "../lib/api.js";
/** asks /api/ai/chat; shows where each answer comes from and whether a real model or the offline mode answered */
export function ChatBox({ suggestions = [], placeholder = "Hỏi về dữ liệu trong hệ thống" }) {
  const [log, setLog] = useState([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const say = (m) => setLog((l) => [...l, { ...m, id: crypto.randomUUID() }]);
  const ask = async (question) => {
    if (!question.trim() || busy) return;
    setQ("");
    setBusy(true);
    say({ who: "me", text: question });
    try {
      const r = await api.post("/ai/chat", { message: question });
      say({ who: r.in_scope ? "" : "off", text: r.answer, sources: r.sources, note: `${r.provider === "mock" ? "chế độ không cần khóa AI" : r.provider} · ${r.run_id}` });
    } catch (e) {
      say({ who: "off", text: e.message });
      setQ(question);
    } finally {
      setBusy(false);
    }
  };
  const send = (e) => {
    e.preventDefault();
    ask(q);
  };
  return (
    <section className="chat">
      <ol aria-live="polite">
        {!log.length && <li className="hint">Trợ lý chỉ đọc dữ liệu bạn được phép xem và không tự thay đổi gì.</li>}
        {log.map((m) => (
          <li key={m.id} className={m.who}>
            <p>{m.text}</p>
            {m.sources?.length > 0 && <small>Nguồn: {m.sources.map((s) => `${s.label} #${s.id}`).join(", ")}</small>}
            {m.note && <small>{m.note}</small>}
          </li>
        ))}
        {busy && <li className="hint">Đang tìm trong dữ liệu…</li>}
      </ol>
      {suggestions.length > 0 && <div className="hints">{suggestions.map((s) => <button type="button" className="btn quiet" key={s} onClick={() => ask(s)}>{s}</button>)}</div>}
      <form onSubmit={send}>
        <label className="sr" htmlFor="ask">Câu hỏi</label>
        <input id="ask" value={q} maxLength={500} placeholder={placeholder} onChange={(e) => setQ(e.target.value)} />
        <button type="submit" className="btn primary" disabled={busy}>Gửi</button>
      </form>
    </section>
  );
}
