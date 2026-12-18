// "Đăng nhập bằng Google": the button is drawn by Google's own script, the server checks the answer (POST /auth/google).
// Renders nothing when the server has no GOOGLE_CLIENT_ID, so the mail + password form stays the only way in.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api.js";
import { STUDENT_CODE_PATH, useAuth } from "../lib/auth.jsx";
import { useTheme } from "../lib/theme.jsx";
import { markPendingOnboardingTour } from "./OnboardingTour.jsx";

const SRC = "https://accounts.google.com/gsi/client";
let script = null;
function loadGoogle() {
  script ??= new Promise((ok, no) => {
    const s = Object.assign(document.createElement("script"), { src: SRC, async: true });
    s.onload = () => ok(/** @type {any} */ (window).google.accounts.id);
    s.onerror = () => {
      script = null; // the next visit may try again
      s.remove();
      no(new Error("Không tải được nút đăng nhập Google. Kiểm tra mạng hoặc tiện ích chặn quảng cáo, hoặc dùng email và mật khẩu."));
    };
    document.head.append(s);
  });
  return script;
}

/** @param {{text?: "signin_with"|"signup_with", divider?: string}} p */
export function GoogleButton({ text = "signin_with", divider = "hoặc dùng email" }) {
  const { signIn } = useAuth();
  const { resolvedColorMode } = useTheme();
  const go = useNavigate();
  const box = useRef(/** @type {HTMLDivElement | null} */ (null));
  const [clientId, setClientId] = useState(/** @type {string | null} */ (null));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const answer = useRef(/** @type {(r: {credential: string}) => void} */ (() => {}));
  answer.current = async ({ credential }) => {
    setBusy(true);
    setError("");
    try {
      const r = await api.post("/auth/google", { credential });
      if (r.is_new) markPendingOnboardingTour(r.user.id);
      signIn(r);
      go(r.student && !r.student.student_code ? STUDENT_CODE_PATH : "/");
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  useEffect(() => {
    api.get("/auth/config").then((r) => setClientId(r.google_client_id), () => {});
  }, []);
  useEffect(() => {
    if (!clientId) return undefined;
    let gone = false;
    loadGoogle().then(
      (id) => {
        if (gone || !box.current) return;
        id.initialize({ client_id: clientId, callback: (r) => answer.current(r) });
        box.current.replaceChildren();
        id.renderButton(box.current, { theme: resolvedColorMode === "dark" ? "filled_black" : "outline", size: "large", text, shape: "rectangular", logo_alignment: "center", locale: "vi", width: Math.min(400, Math.max(220, Math.floor(box.current.clientWidth))) });
      },
      (e) => !gone && setError(e.message),
    );
    return () => {
      gone = true;
    };
  }, [clientId, text, resolvedColorMode]);

  if (!clientId) return null;
  return (
    <div className="google-signin">
      <div ref={box} className="google-signin-btn" aria-busy={busy} />
      <small className="muted">Dùng mail FPT (@fpt.edu.vn) hoặc Gmail cá nhân.</small>
      {error && <p className="error" role="alert">{error}</p>}
      {divider && <div className="auth-divider" aria-hidden="true"><span>{divider}</span></div>}
    </div>
  );
}
