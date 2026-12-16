// login · register · forgot · reset · invite — talks to backend/src/auth.js
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { changed, shake } from "../lib/motion.js";
import { markPendingOnboardingTour } from "./OnboardingTour.jsx";

const PATH = { login: "login", register: "register", forgot: "forgot-password", reset: "reset-password", invite: "accept-invite" };
const isPassword = (n) => n.startsWith("password");

function EyeIcon({ visible }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {visible ? (
        <>
          <path d="M17.94 17.94A10.9 10.9 0 0 1 12 20c-7 0-11-8-11-8a21.8 21.8 0 0 1 5.06-5.94" />
          <path d="M9.9 4.24A9.1 9.1 0 0 1 12 4c7 0 11 8 11 8a21.7 21.7 0 0 1-2.16 3.19" />
          <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
          <line x1="1" y1="1" x2="23" y2="23" />
        </>
      ) : (
        <>
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
    </svg>
  );
}

/** @param {{kind:"login"|"register"|"forgot"|"reset"|"invite", fields:{name:string,label:string,type?:string,placeholder?:string}[], submit:string, loginPath?:string, preset?:{email?:string,password?:string,tick?:number}|null, rememberExtra?:any, children?:any}} p */
export function AuthForm({ kind, fields, submit, loginPath = "/", preset = null, rememberExtra = null, children }) {
  const { signIn } = useAuth();
  const go = useNavigate();
  const [sp] = useSearchParams();
  const [v, setV] = useState(/** @type {Record<string, any>} */ ({}));
  const [showPass, setShowPass] = useState(/** @type {Record<string, boolean>} */ ({}));
  const [prefillFlash, setPrefillFlash] = useState(false);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef(null);
  const remember = fields.some((f) => f.name === "remember");
  useEffect(() => {
    if (!preset) return;
    setV((prev) => ({ ...prev, email: preset.email ?? prev.email, password: preset.password ?? prev.password }));
    setPrefillFlash(true);
    const t = setTimeout(() => setPrefillFlash(false), 450);
    return () => clearTimeout(t);
  }, [preset]);
  // an invitation already knows who it is for
  useEffect(() => {
    if (kind === "invite") api.get(`/auth/invite-info?token=${encodeURIComponent(sp.get("token") ?? "")}`).then((r) => setV((x) => ({ ...r, ...x })), (err) => setMsg({ bad: true, text: err.message }));
  }, [kind, sp]);
  const send = async (e) => {
    e.preventDefault();
    if (v.password2 !== undefined && v.password !== v.password2) {
      shake(formRef.current);
      return setMsg({ bad: true, text: "Hai mật khẩu chưa giống nhau" });
    }
    setBusy(true);
    try {
      const r = await api.post(`/auth/${PATH[kind]}`, { ...v, token: sp.get("token") ?? undefined });
      changed(formRef.current);
      if (r.token) {
        if (kind === "register") markPendingOnboardingTour(r.user?.id);
        signIn(r, remember ? !!v.remember : true);
        go("/");
      } else setMsg({ text: r.message ?? "Đã đặt mật khẩu. Bạn có thể đăng nhập ngay.", login: kind !== "forgot" });
    } catch (err) {
      shake(formRef.current);
      setMsg({ bad: true, text: err.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form ref={formRef} className="form auth" onSubmit={send}>
      {fields.map((f) => {
        if (f.name === "remember") {
          return (
            <div className="auth-remember-row" key="remember">
              <label className="check">
                <input className="check-input" type="checkbox" checked={!!v.remember} onChange={(e) => setV({ ...v, remember: e.target.checked })} />
                <span className="check-label">{f.label}</span>
              </label>
              {rememberExtra}
            </div>
          );
        }
        const passField = isPassword(f.name);
        const inputType = passField ? (showPass[f.name] ? "text" : "password") : (f.type ?? (f.name === "email" ? "email" : "text"));
        return (
          <div className="field full" key={f.name}>
            <label className="field-label" htmlFor={f.name}>{f.label} <b className="req" aria-hidden="true">*</b></label>
            <div className={passField ? "auth-input-wrap" : undefined}>
              <input
                className={`field-input ${passField ? "has-eye" : ""} ${prefillFlash && (f.name === "email" || passField) ? "is-prefilled" : ""}`}
                id={f.name}
                type={inputType}
                placeholder={f.placeholder}
                autoComplete={f.name === "email" ? "username" : passField ? (kind === "login" ? "current-password" : "new-password") : "on"}
                required
                readOnly={kind === "invite" && f.name === "email"}
                minLength={passField && kind !== "login" ? 8 : undefined}
                value={v[f.name] ?? ""}
                onChange={(e) => setV({ ...v, [f.name]: e.target.value })}
              />
              {passField && (
                <button
                  type="button"
                  className="auth-eye-btn"
                  aria-label={showPass[f.name] ? `Ẩn ${f.label}` : `Hiện ${f.label}`}
                  aria-pressed={!!showPass[f.name]}
                  onClick={() => setShowPass((prev) => ({ ...prev, [f.name]: !prev[f.name] }))}
                >
                  <EyeIcon visible={!!showPass[f.name]} />
                </button>
              )}
            </div>
          </div>
        );
      })}
      {msg && <p className={msg.bad ? "error" : "note"} role="alert">{msg.text} {msg.login && <a className="auth-link" href={loginPath}>Đăng nhập</a>}</p>}
      <button type="submit" data-motion="save" className="btn primary auth-submit-btn" disabled={busy}>{busy ? "Đang gửi…" : submit}</button>
      {children}
    </form>
  );
}
