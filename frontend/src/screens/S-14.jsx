// S-14 Duyệt MSSV — Quản trị viên đối chiếu minh chứng rồi quyết định MSSV trùng thuộc về ai (BR-18)
import { useEffect, useId, useState } from "react";
import { EvidenceImage } from "../components/EvidenceImage.jsx";
import { Modal } from "../components/Modal.jsx";
import { Empty, Failed, Loading } from "../components/States.jsx";
import { toast } from "../components/Toast.jsx";
import { api } from "../lib/api.js";
import { useGet } from "../lib/data.js";
import { datetime } from "../lib/format.js";

function Person({ title, who, code, children = null }) {
  return (
    <section className="claim-person">
      <h3>{title}</h3>
      {who ? (
        <dl className="facts">
          <div><dt>Họ tên</dt><dd>{who.full_name}</dd></div>
          <div><dt>Email</dt><dd className="mono">{who.email}</dd></div>
          <div><dt>Đăng nhập Google</dt><dd>{who.google ? "Có" : "Không, email chưa được xác minh"}</dd></div>
          <div>
            <dt>Mail FPT</dt>
            <dd>{who.mail_code === code ? <span className="tag status-ok">Khớp MSSV</span> : "Không có mail FPT khớp MSSV"}</dd>
          </div>
          {children}
          <div><dt>Tạo tài khoản</dt><dd>{datetime(who.created_at)}</dd></div>
        </dl>
      ) : <p className="muted">Không còn tài khoản nào giữ MSSV này.</p>}
    </section>
  );
}

function Decide({ claim, approve, onClose, onDone }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const id = useId();
  const send = async (e) => {
    e.preventDefault();
    if (!approve && note.trim().length < 3) return setError("Cần ghi lý do để sinh viên biết phải bổ sung gì.");
    setBusy(true);
    try {
      await api.post(`/v1/admin/student-claims/${claim.id}/decision`, { decision: approve ? "approve" : "reject", note });
      toast(approve ? `Đã chuyển MSSV ${claim.student_code} cho ${claim.claimant.full_name}` : "Đã từ chối báo cáo");
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Modal title={approve ? `Chuyển MSSV ${claim.student_code}?` : `Từ chối báo cáo ${claim.student_code}?`} onClose={onClose}>
      <form className="claim-decide" onSubmit={send} noValidate>
        <p>
          {approve
            ? <>MSSV sẽ gắn với <b>{claim.claimant.full_name}</b>{claim.holder && <>. <b>{claim.holder.full_name}</b> mất MSSV này, vẫn giữ đồ án cũ và phải khai báo lại trước khi tạo đồ án mới</>}.</>
            : "Tài khoản đang giữ MSSV không thay đổi. Sinh viên được gửi báo cáo lại."}
          {" "}Ảnh minh chứng sẽ bị xóa.
        </p>
        <div className="field">
          <label htmlFor={id}>{approve ? <>Ghi chú <small>(không bắt buộc)</small></> : <>Lý do từ chối <b aria-hidden="true">*</b></>}</label>
          <textarea id={id} rows={3} maxLength={500} value={note} aria-invalid={Boolean(error)} onChange={(e) => {
            setNote(e.target.value);
            setError("");
          }} />
          {error && <small className="field-error" role="alert">{error}</small>}
        </div>
        <div className="form-actions">
          <button type="submit" className={`btn ${approve ? "primary" : "danger-ghost"}`} disabled={busy}>{busy ? "Đang lưu…" : approve ? "Chuyển MSSV" : "Từ chối báo cáo"}</button>
          <button type="button" className="btn quiet" onClick={onClose}>Đóng</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Screen() {
  const [done, setDone] = useState(false);
  const [pick, setPick] = useState(/** @type {number | null} */ (null));
  const [ask, setAsk] = useState(/** @type {"approve" | "reject" | null} */ (null));
  const { data, error, loading, reload } = useGet(`/v1/admin/student-claims${done ? "?done=1" : ""}`, ["student_code_claims"]);
  const items = data?.items ?? [];
  const cur = items.find((c) => c.id === pick) ?? items[0];
  useEffect(() => {
    void done;
    setPick(null);
  }, [done]);
  const decided = () => {
    setAsk(null);
    setPick(null);
    reload();
  };
  return (
    <main className="page compact" data-screen="S-14">
      <header className="compact-header">
        <div>
          <h1>Duyệt MSSV</h1>
          <p>Hai tài khoản cùng khai một MSSV: đối chiếu thẻ sinh viên rồi quyết định MSSV thuộc về ai.</p>
        </div>
        <div className="seg-tabs" role="tablist" aria-label="Lọc báo cáo">
          <button type="button" role="tab" className="seg-tab" aria-selected={!done} onClick={() => setDone(false)}>Chờ duyệt</button>
          <button type="button" role="tab" className="seg-tab" aria-selected={done} onClick={() => setDone(true)}>Đã xử lý</button>
        </div>
      </header>
      {error && !data && <Failed error={error} retry={reload}>Không tải được danh sách báo cáo.</Failed>}
      {loading && !data && <Loading rows={4} />}
      {data && !cur && <Empty>{done ? "Chưa có báo cáo nào được xử lý." : "Không có báo cáo trùng MSSV nào đang chờ."}</Empty>}
      {cur && (
        <div className="inbox">
          <p className="count" aria-live="polite"><b>{items.length}</b> {done ? "đã xử lý" : "đang chờ"}</p>
          <ol aria-label="Báo cáo trùng MSSV">
            {items.map((c) => (
              <li key={c.id}>
                <button type="button" aria-current={c.id === cur.id} onClick={() => setPick(c.id)}>
                  <b className="mono">{c.student_code}</b>
                  <small>{c.claimant?.full_name} · {done ? c.status : datetime(c.submitted_at)}</small>
                </button>
              </li>
            ))}
          </ol>
          <section className="panel claim-detail" aria-label={`Báo cáo MSSV ${cur.student_code}`}>
            <div className="student-code-done">
              <strong className="mono">{cur.student_code}</strong>
              <span className={`tag ${cur.status === "Chấp nhận" ? "status-ok" : cur.status === "Từ chối" ? "status-danger" : "status-warn"}`}>{cur.status}</span>
            </div>
            {cur.reason && <p><b>Ghi chú của sinh viên:</b> {cur.reason}</p>}
            {done ? (
              <p className="muted">{cur.decided_by_name} xử lý lúc {datetime(cur.decided_at)}{cur.decision_note ? `: ${cur.decision_note}` : "."} Ảnh minh chứng đã xóa.</p>
            ) : cur.files.length ? (
              <div className="evidence-grid">{cur.files.map((f) => <EvidenceImage key={f.id} id={f.id} kind={f.kind} />)}</div>
            ) : <p className="muted">Không có ảnh: mail FPT của người báo cáo đã khớp MSSV.</p>}
            <div className="claim-people">
              <Person title="Người báo cáo" who={cur.claimant} code={cur.student_code} />
              <Person title={done ? "Người giữ lúc xử lý" : "Đang giữ MSSV"} who={cur.holder} code={cur.student_code}>
                {cur.holder?.source && <div><dt>Cách khai báo</dt><dd>{cur.holder.source}, {datetime(cur.holder.declared_at)}</dd></div>}
              </Person>
            </div>
            {!done && (
              <div className="form-actions">
                <button type="button" className="btn primary" onClick={() => setAsk("approve")}>Chuyển MSSV cho người báo cáo</button>
                <button type="button" className="btn danger-ghost" onClick={() => setAsk("reject")}>Từ chối</button>
              </div>
            )}
          </section>
        </div>
      )}
      {ask && cur && <Decide claim={cur} approve={ask === "approve"} onClose={() => setAsk(null)} onDone={decided} />}
    </main>
  );
}
