// S-13 Khai báo MSSV — mỗi MSSV thuộc 1 tài khoản; MSSV đã có người dùng thì gửi báo cáo trùng kèm ảnh thẻ sinh viên (BR-17, BR-18)
import { useId, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { EVIDENCE_KINDS, EvidenceImage } from "../components/EvidenceImage.jsx";
import { toast } from "../components/Toast.jsx";
import { api, shrinkPicture, uploadTo } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useLive } from "../lib/data.js";
import { datetime } from "../lib/format.js";
import { shake } from "../lib/motion.js";

const MAX_FILES = 4;

function PickPicture({ kind, label, primary = false, busy, onPick }) {
  const id = useId();
  return (
    <div className="evidence-pick">
      <input
        id={id}
        className="evidence-input"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onPick(kind, file);
        }}
      />
      <label htmlFor={id} className={`btn ${primary ? "primary" : "quiet"}`}>{label}</label>
    </div>
  );
}

function DeclareForm({ student, taken, onTaken, onStudent }) {
  const [code, setCode] = useState(taken || student.suggested_code || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useRef(null);
  const inputId = useId();
  const refused = student.claim?.status === "Từ chối" ? student.claim : null;
  const fail = (e) => {
    setError(e.fields?.student_code ?? e.message);
    shake(form.current);
  };
  const run = async (path, value, done) => {
    setBusy(true);
    setError("");
    try {
      done((await api.post(path, { student_code: value })).student);
    } catch (e) {
      if (e.data?.code === "STUDENT_CODE_TAKEN") onTaken(value);
      else fail(e);
    } finally {
      setBusy(false);
    }
  };
  const save = (e) => {
    e.preventDefault();
    const value = code.replace(/\s+/g, "").toUpperCase();
    if (!/^[A-Z]{2}\d{6}$/.test(value)) return fail(new Error("MSSV gồm 2 chữ cái và 6 chữ số, ví dụ SE170001."));
    run("/v1/student/code", value, (s) => {
      onStudent(s);
      toast(`Đã lưu MSSV ${value}`);
    });
  };

  if (taken)
    return (
      <section className="panel student-code-panel" aria-labelledby="taken-title">
        <h2 id="taken-title">MSSV {taken} đã có tài khoản dùng</h2>
        <p>Nếu bạn gõ nhầm, hãy nhập lại. Nếu đây đúng là MSSV của bạn, hãy gửi báo cáo kèm ảnh thẻ sinh viên để Quản trị viên kiểm tra.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn primary" disabled={busy} onClick={() => run("/v1/student/claims", taken, onStudent)}>Đây là MSSV của tôi</button>
          <button type="button" className="btn quiet" disabled={busy} onClick={() => onTaken("")}>Nhập lại MSSV</button>
        </div>
      </section>
    );
  return (
    <form ref={form} className="panel student-code-panel" onSubmit={save} noValidate>
      {refused && (
        <div className="alert-banner warn" role="note">
          <strong>Báo cáo MSSV {refused.student_code} bị từ chối</strong>
          <span>{refused.decision_note}</span>
        </div>
      )}
      <div className="field">
        <label htmlFor={inputId}>Mã số sinh viên (MSSV) <b aria-hidden="true">*</b></label>
        <input
          id={inputId}
          className="mono"
          value={code}
          placeholder="SE170001"
          maxLength={12}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={Boolean(error)}
          aria-describedby={`${inputId}-help`}
          onChange={(e) => {
            setCode(e.target.value);
            setError("");
          }}
        />
        <small id={`${inputId}-help`} className={error ? "field-error" : "muted"} role={error ? "alert" : undefined}>
          {error || (student.suggested_code ? "Lấy từ mail FPT của bạn, hãy kiểm tra lại." : "Đúng như in trên thẻ sinh viên. MSSV chỉ khai báo một lần.")}
        </small>
      </div>
      <div className="form-actions">
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "Đang lưu…" : "Lưu MSSV"}</button>
      </div>
    </form>
  );
}

function ReportForm({ student, onStudent }) {
  const { claim } = student;
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const reasonId = useId();
  const proven = student.suggested_code === claim.student_code;
  const hasCard = claim.files.some((f) => f.kind === "card");
  const full = claim.files.length >= MAX_FILES;
  const act = async (what, fn) => {
    setBusy(what);
    setError("");
    try {
      onStudent((await fn()).student);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  };
  const add = (kind, file) => act("file", async () => uploadTo(`/v1/student/claims/${claim.id}/files?kind=${kind}`, await shrinkPicture(file)));
  return (
    <section className="panel student-code-panel" aria-labelledby="report-title">
      <h2 id="report-title">Báo cáo trùng MSSV {claim.student_code}</h2>
      <p>
        {proven
          ? "Mail FPT của bạn khớp với MSSV này nên không bắt buộc gửi ảnh."
          : "Chụp mặt trước thẻ sinh viên, thấy rõ họ tên và MSSV. Thêm lịch học chỉ khi ảnh thẻ khó đọc."}
      </p>
      {claim.files.length > 0 && (
        <div className="evidence-grid">
          {claim.files.map((f) => (
            <EvidenceImage key={f.id} id={f.id} kind={f.kind}>
              <button type="button" className="btn quiet sm" disabled={Boolean(busy)} aria-label={`Xóa ảnh ${EVIDENCE_KINDS[f.kind]}`} onClick={() => act("file", () => api.del(`/v1/student/claims/${claim.id}/files/${f.id}`))}>Xóa</button>
            </EvidenceImage>
          ))}
        </div>
      )}
      {!full && (
        <div className="row-actions evidence-picks">
          <PickPicture kind="card" label={hasCard ? "+ Ảnh thẻ khác" : "+ Ảnh thẻ sinh viên"} primary={!hasCard && !proven} busy={Boolean(busy)} onPick={add} />
          <PickPicture kind="schedule" label="+ Ảnh lịch học" busy={Boolean(busy)} onPick={add} />
          <PickPicture kind="other" label="+ Ảnh khác" busy={Boolean(busy)} onPick={add} />
        </div>
      )}
      <small className="muted" aria-live="polite">{busy === "file" ? "Đang xử lý ảnh…" : `${claim.files.length}/${MAX_FILES} ảnh. Chỉ bạn và Quản trị viên xem được; ảnh bị xóa ngay khi báo cáo được xử lý.`}</small>
      <div className="field">
        <label htmlFor={reasonId}>Ghi chú cho Quản trị viên <small>(không bắt buộc)</small></label>
        <textarea id={reasonId} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="btn primary" disabled={Boolean(busy) || (!hasCard && !proven)} onClick={() => act("send", () => api.post(`/v1/student/claims/${claim.id}/submit`, { reason }))}>{busy === "send" ? "Đang gửi…" : "Gửi báo cáo"}</button>
        <button type="button" className="btn quiet" disabled={Boolean(busy)} onClick={() => act("cancel", () => api.post(`/v1/student/claims/${claim.id}/cancel`))}>Hủy, nhập lại MSSV</button>
      </div>
    </section>
  );
}

export default function Screen() {
  const { student, setStudent } = useAuth();
  const go = useNavigate();
  const { state } = useLocation();
  const [taken, setTaken] = useState(state?.taken ?? "");
  const [busy, setBusy] = useState(false);
  // the admin's decision shows up without reloading
  useLive(["student_code_claims"], () => api.get("/v1/student/identity").then((r) => setStudent(r.student), () => {}));
  if (!student) return null;
  const { claim } = student;
  const cancel = async () => {
    setBusy(true);
    await api.post(`/v1/student/claims/${claim.id}/cancel`).then((r) => setStudent(r.student), toast);
    setBusy(false);
  };
  let body;
  if (student.student_code)
    body = (
      <section className="panel student-code-panel">
        <div className="student-code-done">
          <strong className="mono">{student.student_code}</strong>
          <span className="tag status-ok">{student.source}</span>
        </div>
        <p>MSSV đã gắn với tài khoản của bạn. Nếu khai sai, hãy liên hệ Quản trị viên.</p>
        <div className="form-actions">
          <button type="button" className="btn primary" onClick={() => go("/khai-bao-do-an")}>Tạo đồ án</button>
          <Link className="btn quiet" to="/do-an-cua-toi">Về Đồ án của tôi</Link>
        </div>
      </section>
    );
  else if (claim?.status === "Chờ duyệt")
    body = (
      <section className="panel student-code-panel" aria-live="polite">
        <div className="student-code-done">
          <strong className="mono">{claim.student_code}</strong>
          <span className="tag status-warn">Chờ duyệt</span>
        </div>
        <p>Đã gửi báo cáo lúc {datetime(claim.submitted_at)} với {claim.files.length} ảnh. Bạn sẽ nhận thông báo ở chuông góc trên khi có kết quả, và tạo được đồ án sau khi báo cáo được chấp nhận.</p>
        <div className="form-actions">
          <button type="button" className="btn quiet" disabled={busy} onClick={cancel}>Hủy báo cáo</button>
        </div>
      </section>
    );
  else if (claim?.status === "Nháp") body = <ReportForm student={student} onStudent={setStudent} />;
  else
    body = (
      <DeclareForm
        key={taken}
        student={student}
        taken={taken}
        onTaken={setTaken}
        onStudent={(s) => {
          setTaken("");
          setStudent(s);
        }}
      />
    );
  return (
    <main className="page compact" data-screen="S-13">
      <header className="compact-header">
        <div>
          <h1>Khai báo MSSV</h1>
          <p>Mỗi MSSV gắn với một tài khoản. Cần có MSSV để tạo đồ án.</p>
        </div>
      </header>
      {body}
    </main>
  );
}
