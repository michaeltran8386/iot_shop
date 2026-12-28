// S-11 Đặt lại mật khẩu — Thiết lập mật khẩu mới thông qua mã khôi phục hợp lệ (cùng giao diện Portal thống nhất)
import { Link } from "react-router-dom";
import { AuthForm } from "../components/AuthForm.jsx";
import { AuthPortalBg, BrandLogoMark } from "../components/AuthPortalChrome.jsx";
import { HolidayEffects } from "../components/HolidayEffects.jsx";
import { HolidayEmblem } from "../components/HolidayMotifs.jsx";
import { ThemeModeToggle } from "../components/ThemeModeToggle.jsx";
import { useTheme } from "../lib/theme.jsx";

const FIELDS = [
  { name: "password", label: "Mật khẩu mới – ít nhất 8 ký tự", placeholder: "Ít nhất 8 ký tự, gồm chữ và số" },
  { name: "password2", label: "Nhập lại mật khẩu mới", placeholder: "Nhập lại mật khẩu mới" },
];

export default function Screen() {
  const { effective } = useTheme();
  return (
    <main className="auth-portal" data-screen="S-11">
      <ThemeModeToggle showLabel className="auth-theme-toggle" />
      <HolidayEffects kind={effective?.particle_kind} variant="portal" />
      <AuthPortalBg />

      <div className="auth-portal-shell">
        <section className="auth-showcase" aria-label="Thiết lập mật khẩu mới IOT102 Studio">
          <div className="portal-brand-row portal-anim-1">
            <BrandLogoMark motifKind={effective?.motif_kind} />
            <div className="portal-brand-text">
              <strong className="portal-brand-name">IOT102 Studio</strong>
              <span className="portal-brand-pill">FPT University Lab</span>
              {effective?.id && effective.id !== "default" && (
                <span className="holiday-header-badge">
                  <HolidayEmblem kind={effective.motif_kind} size={14} />
                  {effective.badge_vi}
                </span>
              )}
            </div>
          </div>

          <h2 className="portal-hero-title portal-anim-2">
            Đặt lại mật khẩu mới, <span className="portal-hero-accent">bảo vệ tài khoản nhóm.</span>
          </h2>
          <p className="portal-hero-sub portal-anim-3">
            Mật khẩu mới tối thiểu 8 ký tự gồm cả chữ cái và chữ số để bảo vệ toàn bộ hồ sơ mạch và lịch sử phiên bản của nhóm.
          </p>

          <div className="auth-hero-frame portal-anim-4">
            <img className="auth-hero-img" src="/iot102-hero.jpg" alt="Minh họa mạch ESP32 và cảm biến IOT102 Studio" />
          </div>

          <div className="portal-proof-row portal-anim-5">
            <span className="portal-proof-chip">Tối thiểu 8 ký tự</span>
            <span className="portal-proof-chip">Gồm chữ cái &amp; chữ số</span>
          </div>
        </section>

        <section className="auth-portal-card portal-card-enter" aria-label="Biểu mẫu đặt lại mật khẩu">
          <div className="auth-mobile-brand">
            <BrandLogoMark motifKind={effective?.motif_kind} />
            <div>
              <strong>IOT102 Studio</strong>
              <small>{effective?.id && effective.id !== "default" ? effective.badge_vi : "FPT University Lab"}</small>
            </div>
          </div>

          <div className="auth-card-head">
            <h1 className="auth-title">Đặt lại mật khẩu</h1>
            <p className="muted">Thiết lập mật khẩu mới có độ dài tối thiểu 8 ký tự cho tài khoản IOT102 Studio.</p>
          </div>

          <AuthForm kind="reset" fields={FIELDS} submit="Lưu mật khẩu mới" loginPath="/dang-nhap" />

          <div className="auth-divider" aria-hidden="true">
            <span>hoặc</span>
          </div>

          <Link className="btn auth-register-cta" to="/dang-nhap">
            Quay lại Đăng nhập
          </Link>
        </section>
      </div>
    </main>
  );
}
