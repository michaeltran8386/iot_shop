// login · register · forgot · reset · invite — talks to backend/src/auth.js
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { changed, shake } from "../lib/motion.js";
import { markPendingOnboardingTour } from "./OnboardingTour.jsx";

const PATH = { login: "login", register: "register", forgot: "forgot-password", reset: "reset-password", invite: "accept-invite" };
const isPassword = (n) => n.startsWith("password");
/** @param {{kind:"login"|"register"|"forgot"|"reset"|"invite", fields:{name:string,label:string,type?:string}[], submit:string, loginPath?:string, preset?:{email?:string,password?:string}|null, children?:any}} p */
export function AuthForm({ kind, fields, submit, loginPath = "/", preset = null, children }) {
  const { signIn } = useAuth();
  const go = useNavigate();
  const [sp] = useSearchParams();
  const [v, setV] = useState(/** @type {Record<string, any>} */ ({}));
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef(null);
  const remember = fields.some((f) => f.name === "remember");
  useEffect(() => {
    if (!preset) return;
    setV((prev) => ({ ...prev, ...preset }));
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
      } else setMsg({ text: r.message ?? "Đã đặt mật khẩu. Bạn có thể đăng nhập ngay.", link: r.dev_link, login: kind !== "forgot" });
    } catch (err) {
      shake(formRef.current);
      setMsg({ bad: true, text: err.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form ref={formRef} className="form auth" onSubmit={send}>
      {fields.map((f) => f.name === "remember" ? (
        <label className="check" key="remember"><input className="check-input" type="checkbox" checked={!!v.remember} onChange={(e) => setV({ ...v, remember: e.target.checked })} /> <span className="check-label">{f.label}</span></label>
      ) : (
        <div className="field full" key={f.name}>
          <label className="field-label" htmlFor={f.name}>{f.label} <b className="req" aria-hidden="true">*</b></label>
          <input className="field-input" id={f.name} type={f.type ?? (isPassword(f.name) ? "password" : f.name === "email" ? "email" : "text")} autoComplete={f.name === "email" ? "username" : isPassword(f.name) ? (kind === "login" ? "current-password" : "new-password") : "on"} required readOnly={kind === "invite" && f.name === "email"} minLength={isPassword(f.name) && kind !== "login" ? 8 : undefined} value={v[f.name] ?? ""} onChange={(e) => setV({ ...v, [f.name]: e.target.value })} />
        </div>
      ))}
      {msg && <p className={msg.bad ? "error" : "note"} role="alert">{msg.text} {msg.link && <a className="auth-link" href={msg.link}>Mở liên kết (bản thử)</a>} {msg.login && <a className="auth-link" href={loginPath}>Đăng nhập</a>}</p>}
      <button type="submit" data-motion="save" className="btn primary" disabled={busy}>{busy ? "Đang gửi…" : submit}</button>
      {children}
    </form>
  );
}
