// S-09 Đăng ký — Sinh viên tự tạo tài khoản mới; máy chủ tự gán vai trò mặc định Sinh viên
import { Link } from "react-router-dom";
import { AuthForm } from "../components/AuthForm.jsx";
import { HolidayEffects } from "../components/HolidayEffects.jsx";
import { HolidayEmblem } from "../components/HolidayMotifs.jsx";
import { ThemeModeToggle } from "../components/ThemeModeToggle.jsx";
import { useTheme } from "../lib/theme.jsx";

const FIELDS = [
  { name: "full_name", label: "Họ tên" },
  { name: "email", label: "Email" },
  { name: "phone", label: "Số điện thoại", type: "tel" },
  { name: "password", label: "Mật khẩu – ít nhất 8 ký tự" },
  { name: "password2", label: "Nhập lại mật khẩu" },
];

export default function Screen() {
  const { effective } = useTheme();
  return (
    <main className="auth-page" data-screen="S-09">
      <ThemeModeToggle showLabel className="auth-theme-toggle" />
      <HolidayEffects kind={effective?.particle_kind} variant="portal" />
      <section className="auth-card">
        <h1 className="auth-title">Đăng ký</h1>
        <p className="muted">Tạo tài khoản Sinh viên IOT102 Studio (mặc định tối đa 5 đồ án hoạt động và 40 lượt chat AI/ngày).</p>
        <AuthForm kind="register" fields={FIELDS} submit="Tạo tài khoản" loginPath="/dang-nhap">
          <p className="auth-links">
            <Link className="auth-link" to="/dang-nhap">Đã có tài khoản? Đăng nhập</Link>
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
          <p className="auth-aside-note">Bắt đầu từ chủ đề mẫu và danh sách linh kiện trường phát để nhận hồ sơ mạch hoàn chỉnh trong vài phút.</p>
        </div>
      </aside>
    </main>
  );
}
