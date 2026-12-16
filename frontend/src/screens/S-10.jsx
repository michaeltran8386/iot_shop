// S-10 Quên mật khẩu — Gửi yêu cầu đặt lại mật khẩu qua email đã đăng ký
import { Link } from "react-router-dom";
import { AuthForm } from "../components/AuthForm.jsx";
import { HolidayEffects } from "../components/HolidayEffects.jsx";
import { HolidayEmblem } from "../components/HolidayMotifs.jsx";
import { ThemeModeToggle } from "../components/ThemeModeToggle.jsx";
import { useTheme } from "../lib/theme.jsx";

const FIELDS = [{ name: "email", label: "Email đã đăng ký" }];

export default function Screen() {
  const { effective } = useTheme();
  return (
    <main className="auth-page" data-screen="S-10">
      <ThemeModeToggle showLabel className="auth-theme-toggle" />
      <HolidayEffects kind={effective?.particle_kind} variant="portal" />
      <section className="auth-card">
        <h1 className="auth-title">Quên mật khẩu</h1>
        <p className="muted">Nhập email đã đăng ký IOT102 Studio để nhận liên kết đặt lại mật khẩu.</p>
        <AuthForm kind="forgot" fields={FIELDS} submit="Gửi liên kết đặt lại" loginPath="/dang-nhap">
          <p className="auth-links">
            <Link className="auth-link" to="/dang-nhap">Quay lại đăng nhập</Link>
          </p>
        </AuthForm>
      </section>
      <aside className="auth-aside">
        <div className="auth-hero-frame">
          <img
            className="auth-hero-img"
            src="/iot102-hero.jpg"
            alt="Minh họa mạch ESP32 và cảm biến IOT102 Studio"
          />
        </div>
        <div className="auth-aside-copy">
          {effective?.banner_enabled && effective.id !== "default" && (
            <div className="holiday-portal-banner" style={{ marginBottom: "12px" }}>
              <span className="holiday-ribbon-icon" aria-hidden="true">
                <HolidayEmblem kind={effective.motif_kind} size={17} />
              </span>
              <div className="holiday-portal-banner-copy">
                <strong>{effective.greeting_title}</strong>
                <small>{effective.badge_vi}</small>
              </div>
            </div>
          )}
          <h2 className="auth-brand">{document.title}</h2>
          <p className="auth-aside-note">Khôi phục nhanh quyền truy cập vào các đồ án IOT102 và lịch sử phiên bản đã lưu.</p>
        </div>
      </aside>
    </main>
  );
}
