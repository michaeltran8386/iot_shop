// S-12 Tài khoản của tôi — Hồ sơ cá nhân, Hạn mức IOT102, Đổi mật khẩu, Quản lý phiên đăng nhập & Nhật ký hoạt động (không thể tự đổi vai trò)
import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Failed, Loading } from "../components/States.jsx";
import { toast } from "../components/Toast.jsx";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useGet } from "../lib/data.js";
import { date, datetime, initials } from "../lib/format.js";
import { changed, rise, shake } from "../lib/motion.js";

const TABLE_LABELS = {
  users: "Tài khoản",
  sessions: "Phiên đăng nhập",
  student_identities: "MSSV",
  student_code_claims: "Báo cáo trùng MSSV",
  projects: "Đồ án",
  iot_components: "Kho linh kiện",
  topic_templates: "Chủ đề mẫu",
  system_quotas: "Hạn mức hệ thống",
  unmet_component_requests: "Nhu cầu ngoài kho",
};

function MeterBar({ label, used, max, hint }) {
  const safeMax = Math.max(1, Number(max ?? 1));
  const safeUsed = Math.max(0, Number(used ?? 0));
  const pct = Math.min(100, Math.round((safeUsed / safeMax) * 100));
  const toneClass = pct >= 100 ? "is-full" : pct >= 80 ? "is-warn" : "";
  return (
    <div className="account-meter">
      <div className="account-meter-head">
        <span>{label}</span>
        <strong>
          {safeUsed}/{safeMax}
        </strong>
      </div>
      <div className="meter-track" aria-hidden="true">
        <div className={`meter-fill ${toneClass}`} style={{ transform: `scaleX(${pct / 100})` }} />
      </div>
      {hint && <small className="muted">{hint}</small>}
    </div>
  );
}

export default function Screen() {
  const { user, student, setMe, signOut } = useAuth();
  const go = useNavigate();
  const isStudent = user.role === "Sinh viên";

  const { data: overview, loading: ovLoading, error: ovErr, reload: reloadOv } = useGet("/v1/me/overview", ["projects", "chat_messages", "users"]);
  const { data: sessData, loading: sessLoading, reload: reloadSess } = useGet("/auth/sessions", ["sessions", "users"]);

  const [profile, setProfile] = useState({ full_name: user.full_name ?? "", phone: user.phone ?? "" });
  const [profileErrors, setProfileErrors] = useState(/** @type {Record<string, string>} */ ({}));
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

  const [pw, setPw] = useState({
    current_password: "",
    password: "",
    confirm_password: "",
    revoke_other_sessions: true,
  });
  const [showPw, setShowPw] = useState(false);
  const [pwErrors, setPwErrors] = useState(/** @type {Record<string, string>} */ ({}));
  const [pwBusy, setPwBusy] = useState(false);
  const [pwSaved, setPwSaved] = useState(false);

  const [secTab, setSecTab] = useState("sessions");
  const [revokeBusy, setRevokeBusy] = useState(false);

  const profileFormRef = useRef(null);
  const pwFormRef = useRef(null);
  const secListRef = useRef(null);

  useEffect(() => {
    void secTab;
    if (secListRef.current) rise(secListRef.current);
  }, [secTab]);

  const fullNameId = useId();
  const phoneId = useId();
  const curPwId = useId();
  const newPwId = useId();
  const confirmPwId = useId();

  useEffect(() => {
    setProfile({ full_name: user.full_name ?? "", phone: user.phone ?? "" });
  }, [user.full_name, user.phone]);

  const quotas = overview?.quotas ?? {
    limits: { max_active_projects: 5, max_generations_per_project: 5, max_daily_chat_messages: 40 },
    usage: { active_projects: 0, daily_chat_messages: 0 },
  };
  const stats = overview?.stats ?? { total_projects: 0, active_projects: 0, generated_projects: 0, archived_projects: 0 };
  const activity = overview?.recent_activity ?? [];
  const sessions = sessData?.items ?? [];
  const otherSessionCount = sessions.filter((s) => !s.is_current).length;

  const hasLen = pw.password.length >= 8;
  const hasLetterAndDigit = /\d/.test(pw.password) && /\p{L}/u.test(pw.password);
  const matchesConfirm = Boolean(pw.password) && pw.password === pw.confirm_password;

  const saveProfile = async (e) => {
    e.preventDefault();
    const trimmedName = String(profile.full_name ?? "").trim();
    if (trimmedName.length < 2) {
      setProfileErrors({ full_name: "Họ tên cần ít nhất 2 ký tự" });
      shake(profileFormRef.current);
      return;
    }
    setProfileBusy(true);
    try {
      const updated = await api.patch("/auth/me", {
        full_name: trimmedName,
        phone: String(profile.phone ?? "").trim(),
      });
      setMe(updated);
      setProfileErrors({});
      setProfileSaved(true);
      changed(profileFormRef.current);
      setTimeout(() => setProfileSaved(false), 1500);
      toast("Đã lưu thông tin cá nhân");
      await reloadOv();
    } catch (err) {
      setProfileErrors(err.fields ?? {});
      shake(profileFormRef.current);
      toast(err);
    } finally {
      setProfileBusy(false);
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    const localErr = {};
    if (!pw.current_password) localErr.current_password = "Vui lòng nhập mật khẩu hiện tại";
    if (!hasLen || !hasLetterAndDigit) localErr.password = "Mật khẩu mới cần ít nhất 8 ký tự, gồm cả chữ và số";
    if (pw.password !== pw.confirm_password) localErr.confirm_password = "Xác nhận mật khẩu mới chưa khớp";
    if (Object.keys(localErr).length > 0) {
      setPwErrors(localErr);
      shake(pwFormRef.current);
      return;
    }

    setPwBusy(true);
    try {
      const updated = await api.patch("/auth/me", pw);
      setMe(updated);
      setPw({
        current_password: "",
        password: "",
        confirm_password: "",
        revoke_other_sessions: pw.revoke_other_sessions,
      });
      setPwErrors({});
      setPwSaved(true);
      changed(pwFormRef.current);
      setTimeout(() => setPwSaved(false), 1600);
      toast(pw.revoke_other_sessions ? "Đã đổi mật khẩu và đăng xuất các thiết bị khác" : "Đã cập nhật mật khẩu mới");
      await Promise.all([reloadSess(), reloadOv()]);
    } catch (err) {
      setPwErrors(err.fields ?? {});
      shake(pwFormRef.current);
      toast(err);
    } finally {
      setPwBusy(false);
    }
  };

  const revokeOtherSessions = async () => {
    setRevokeBusy(true);
    try {
      const res = await api.post("/auth/sessions/revoke-others", {});
      toast(`Đã đăng xuất ${res.revoked_count ?? 0} phiên đăng nhập khác`);
      await Promise.all([reloadSess(), reloadOv()]);
    } catch (err) {
      toast(err);
    } finally {
      setRevokeBusy(false);
    }
  };

  return (
    <main className="page compact" data-screen="S-12">
      <header className="compact-header">
        <div>
          <h1>Tài khoản của tôi</h1>
          <p>Hồ sơ cá nhân, hạn mức IOT102, bảo mật mật khẩu &amp; phiên đăng nhập</p>
        </div>
        <div className="row-actions">
          <button
            type="button"
            className="btn quiet sm"
            onClick={() => go(isStudent ? "/do-an-cua-toi" : "/thong-ke-van-hanh")}
          >
            {isStudent ? "Về Đồ án của tôi" : "Về Thống kê vận hành"}
          </button>
          <button type="button" className="btn danger-ghost sm" onClick={signOut}>
            Đăng xuất phiên này
          </button>
        </div>
      </header>

      {/* Khối tổng quan định danh tài khoản */}
      <section className="panel account-hero" aria-label="Thông tin định danh tài khoản">
        <div className="account-identity">
          <div className="account-avatar" aria-hidden="true">
            {initials(user.full_name)}
          </div>
          <div className="account-id-meta">
            <div className="account-name-row">
              <strong>{user.full_name}</strong>
              <span className="tag status-info">{user.role}</span>
              <span className="tag status-ok">{user.status ?? "Đang hoạt động"}</span>
            </div>
            <span className="muted mono">{user.email}</span>
          </div>
        </div>
        <dl className="account-quick-facts">
          <div>
            <dt>Ngày tham gia</dt>
            <dd>{date(user.created_at)}</dd>
          </div>
          <div>
            <dt>Đăng nhập gần nhất</dt>
            <dd>{datetime(user.last_login_at)}</dd>
          </div>
          <div>
            <dt>Số điện thoại</dt>
            <dd>{user.phone || "Chưa cập nhật"}</dd>
          </div>
          {student && (
            <div>
              <dt>MSSV</dt>
              <dd>
                {student.student_code ?? (
                  <button type="button" className="btn quiet sm" onClick={() => go("/khai-bao-mssv")}>
                    {student.claim?.status === "Chờ duyệt" ? "Đang chờ duyệt" : "Khai báo MSSV"}
                  </button>
                )}
              </dd>
            </div>
          )}
        </dl>
      </section>

      <div className="account-grid">
        {/* CỘT TRÁI: THÔNG TIN CÁ NHÂN + HẠN MỨC */}
        <div className="account-col">
          <section className="panel account-card">
            <div className="fn-head">
              <h2>Thông tin cá nhân</h2>
              <span className="muted" style={{ fontSize: "13px" }}>
                Vai trò do hệ thống cấp cố định
              </span>
            </div>
            <form ref={profileFormRef} className="account-form" onSubmit={saveProfile} noValidate>
              <div className="field">
                <label htmlFor={fullNameId}>
                  Họ và tên <b aria-hidden="true">*</b>
                </label>
                <input
                  id={fullNameId}
                  type="text"
                  maxLength={80}
                  required
                  value={profile.full_name}
                  aria-invalid={Boolean(profileErrors.full_name)}
                  onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
                />
                {profileErrors.full_name && <p className="error">{profileErrors.full_name}</p>}
              </div>

              <div className="field">
                <label htmlFor={phoneId}>Số điện thoại liên hệ</label>
                <input
                  id={phoneId}
                  type="tel"
                  placeholder="VD: 0912 345 678"
                  value={profile.phone}
                  aria-invalid={Boolean(profileErrors.phone)}
                  onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                />
                {profileErrors.phone && <p className="error">{profileErrors.phone}</p>}
              </div>

              <div className="account-readonly-row">
                <div>
                  <span className="muted">Email đăng nhập</span>
                  <div className="mono">{user.email}</div>
                </div>
                <div>
                  <span className="muted">Quyền tài khoản</span>
                  <div>{user.role}</div>
                </div>
              </div>

              <div className="form-actions">
                <button
                  type="submit"
                  data-motion="save"
                  className={`btn primary sm${profileSaved ? " done" : ""}`}
                  disabled={profileBusy}
                >
                  {profileBusy ? "Đang lưu..." : profileSaved ? "✓ Đã lưu hồ sơ" : "Lưu thông tin cá nhân"}
                </button>
              </div>
            </form>
          </section>

          <section className="panel account-card">
            <div className="fn-head">
              <h2>{isStudent ? "Hạn mức & Tiến độ IOT102" : "Hạn mức hệ thống đang áp dụng"}</h2>
              {isStudent && (
                <button type="button" className="btn quiet sm" onClick={() => go("/khai-bao-do-an")}>
                  + Tạo đồ án mới
                </button>
              )}
            </div>

            {ovLoading && !overview && <Loading rows={3} />}
            {ovErr && <Failed error={ovErr} retry={reloadOv}>Không tải được thống kê tài khoản.</Failed>}

            {overview &&
              (isStudent ? (
                <div className="account-meters">
                  <MeterBar
                    label="Đồ án đang hoạt động"
                    used={quotas.usage.active_projects}
                    max={quotas.limits.max_active_projects}
                    hint="Khi chạm trần, bạn có thể lưu trữ bớt đồ án cũ ở mục Đồ án của tôi để tạo mới."
                  />
                  <MeterBar
                    label="Lượt chat AI trong ngày (giờ VN)"
                    used={quotas.usage.daily_chat_messages}
                    max={quotas.limits.max_daily_chat_messages}
                    hint={`Mỗi đồ án được sinh tối đa ${quotas.limits.max_generations_per_project} phiên bản hồ sơ.`}
                  />
                  <div className="account-stats-strip">
                    <span className="tag">
                      Tổng đồ án: <strong>{stats.total_projects}</strong>
                    </span>
                    <span className="tag status-ok">
                      Đã sinh giải pháp: <strong>{stats.generated_projects}</strong>
                    </span>
                    <span className="tag status-muted">
                      Đã lưu trữ: <strong>{stats.archived_projects}</strong>
                    </span>
                  </div>
                </div>
              ) : (
                <div className="account-meters">
                  <div className="account-stats-strip">
                    <span className="tag">
                      Trần đồ án / SV: <strong>{quotas.limits.max_active_projects}</strong>
                    </span>
                    <span className="tag status-info">
                      Tái sinh / đồ án: <strong>{quotas.limits.max_generations_per_project}</strong>
                    </span>
                    <span className="tag status-ok">
                      Chat AI / ngày: <strong>{quotas.limits.max_daily_chat_messages}</strong>
                    </span>
                  </div>
                  <div className="row-actions">
                    <button type="button" className="btn quiet sm" onClick={() => go("/chu-de-quota")}>
                      Mở Chủ đề &amp; Quota
                    </button>
                    <button type="button" className="btn quiet sm" onClick={() => go("/kho-linh-kien")}>
                      Mở Kho linh kiện
                    </button>
                  </div>
                </div>
              ))}
          </section>
        </div>

        {/* CỘT PHẢI: BẢO MẬT ĐỔI MẬT KHẨU + PHIÊN ĐĂNG NHẬP & NHẬT KÝ */}
        <div className="account-col">
          {user.has_password ? (
            <section className="panel account-card">
              <div className="fn-head">
                <h2>Bảo mật &amp; Đổi mật khẩu</h2>
                <button
                  type="button"
                  className="btn quiet sm"
                  onClick={() => setShowPw((v) => !v)}
                >
                  {showPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                </button>
              </div>
              <form ref={pwFormRef} className="account-form" onSubmit={changePassword} noValidate>
                <div className="field">
                  <label htmlFor={curPwId}>
                    Mật khẩu hiện tại <b aria-hidden="true">*</b>
                  </label>
                  <input
                    id={curPwId}
                    type={showPw ? "text" : "password"}
                    autoComplete="current-password"
                    value={pw.current_password}
                    aria-invalid={Boolean(pwErrors.current_password)}
                    onChange={(e) => setPw({ ...pw, current_password: e.target.value })}
                  />
                  {pwErrors.current_password && <p className="error">{pwErrors.current_password}</p>}
                </div>

                <div className="account-pw-pair">
                  <div className="field">
                    <label htmlFor={newPwId}>
                      Mật khẩu mới <b aria-hidden="true">*</b>
                    </label>
                    <input
                      id={newPwId}
                      type={showPw ? "text" : "password"}
                      autoComplete="new-password"
                      value={pw.password}
                      aria-invalid={Boolean(pwErrors.password)}
                      onChange={(e) => setPw({ ...pw, password: e.target.value })}
                    />
                    {pwErrors.password && <p className="error">{pwErrors.password}</p>}
                  </div>

                  <div className="field">
                    <label htmlFor={confirmPwId}>
                      Xác nhận mật khẩu mới <b aria-hidden="true">*</b>
                    </label>
                    <input
                      id={confirmPwId}
                      type={showPw ? "text" : "password"}
                      autoComplete="new-password"
                      value={pw.confirm_password}
                      aria-invalid={Boolean(pwErrors.confirm_password)}
                      onChange={(e) => setPw({ ...pw, confirm_password: e.target.value })}
                    />
                    {pwErrors.confirm_password && <p className="error">{pwErrors.confirm_password}</p>}
                  </div>
                </div>

                <div className="pw-rules-row" aria-live="polite">
                  <span className={`tag ${hasLen ? "status-ok" : "status-muted"}`}>
                    {hasLen ? "✓" : "•"} Ít nhất 8 ký tự
                  </span>
                  <span className={`tag ${hasLetterAndDigit ? "status-ok" : "status-muted"}`}>
                    {hasLetterAndDigit ? "✓" : "•"} Gồm cả chữ và số
                  </span>
                  <span className={`tag ${matchesConfirm ? "status-ok" : "status-muted"}`}>
                    {matchesConfirm ? "✓" : "•"} Xác nhận khớp
                  </span>
                </div>

                <label className="check account-check">
                  <input
                    type="checkbox"
                    checked={pw.revoke_other_sessions}
                    onChange={(e) => setPw({ ...pw, revoke_other_sessions: e.target.checked })}
                  />
                  <span>Đăng xuất các thiết bị/tab khác sau khi đổi mật khẩu</span>
                </label>

                <div className="form-actions">
                  <button
                    type="submit"
                    data-motion="save"
                    className={`btn primary sm${pwSaved ? " done" : ""}`}
                    disabled={pwBusy}
                  >
                    {pwBusy ? "Đang cập nhật..." : pwSaved ? "✓ Đã đổi mật khẩu" : "Cập nhật mật khẩu"}
                  </button>
                </div>
              </form>
            </section>
          ) : (
            <section className="panel account-card">
              <h2>Đăng nhập bằng Google</h2>
              <p className="muted">Tài khoản này không dùng mật khẩu riêng. Bạn đăng nhập bằng tài khoản Google {user.email}.</p>
            </section>
          )}

          <section className="panel account-card">
            <div className="fn-head">
              <div className="seg-tabs" role="tablist" aria-label="Phiên và nhật ký tài khoản">
                <button
                  type="button"
                  role="tab"
                  className="seg-tab"
                  aria-selected={secTab === "sessions"}
                  onClick={() => setSecTab("sessions")}
                >
                  Phiên đăng nhập ({sessions.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  className="seg-tab"
                  aria-selected={secTab === "activity"}
                  onClick={() => setSecTab("activity")}
                >
                  Hoạt động gần đây ({activity.length})
                </button>
              </div>
              {secTab === "sessions" && otherSessionCount > 0 && (
                <button
                  type="button"
                  className="btn danger-ghost sm"
                  disabled={revokeBusy}
                  onClick={revokeOtherSessions}
                >
                  {revokeBusy ? "Đang xử lý..." : `Đăng xuất ${otherSessionCount} phiên khác`}
                </button>
              )}
            </div>

            <div ref={secListRef} className="account-list-box">
              {secTab === "sessions" && (
                <>
                  {sessLoading && !sessData && <Loading rows={2} />}
                  {sessions.length === 0 ? (
                    <p className="muted" style={{ margin: 0 }}>
                      Không có phiên đăng nhập đang mở nào được ghi nhận.
                    </p>
                  ) : (
                    <ul className="account-sessions-list">
                      {sessions.map((s) => (
                        <li key={s.id} className={s.is_current ? "current" : ""}>
                          <div>
                            <div className="fn-head" style={{ justifyContent: "flex-start" }}>
                              <strong>{s.is_current ? "Phiên hiện tại đang dùng" : `Phiên #${s.id}`}</strong>
                              {s.is_current && <span className="tag status-ok">Đang mở</span>}
                            </div>
                            <small className="muted account-item-meta">
                              Đăng nhập: {datetime(s.created_at)} · Hết hạn: {datetime(s.expires_at)}
                            </small>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}

              {secTab === "activity" &&
                (activity.length === 0 ? (
                  <p className="muted" style={{ margin: 0 }}>
                    Chưa có thao tác tài khoản nào được ghi nhận gần đây.
                  </p>
                ) : (
                  <ul className="account-activity-list">
                    {activity.map((ev) => (
                      <li key={ev.id}>
                        <div>
                          <strong>{ev.action}</strong>
                          <small className="muted account-item-meta">
                            {TABLE_LABELS[ev.table_name] ?? ev.table_name}
                            {ev.record_id ? ` #${ev.record_id}` : ""} · {datetime(ev.created_at)}
                          </small>
                        </div>
                        <span className={`tag ${ev.result === "Thành công" ? "status-ok" : "status-warn"}`}>
                          {ev.result}
                        </span>
                      </li>
                    ))}
                  </ul>
                ))}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
