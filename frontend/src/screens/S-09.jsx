// S-09 Đăng ký — Sinh viên tự tạo tài khoản mới; thống nhất bố cục Trái Showcase / Phải Biểu mẫu giống S-01
import { Link } from "react-router-dom";
import { AuthForm } from "../components/AuthForm.jsx";
import { AuthPortalBg, BrandLogoMark } from "../components/AuthPortalChrome.jsx";
import { GoogleButton } from "../components/GoogleButton.jsx";
import { HolidayEffects } from "../components/HolidayEffects.jsx";
import { HolidayEmblem } from "../components/HolidayMotifs.jsx";
import { ThemeModeToggle } from "../components/ThemeModeToggle.jsx";
import { useTheme } from "../lib/theme.jsx";

const FIELDS = [
  { name: "full_name", label: "Họ tên", placeholder: "Nguyễn Văn A" },
  { name: "student_code", label: "MSSV", placeholder: "SE170001" },
  { name: "email", label: "Email", placeholder: "ban@fpt.edu.vn" },
  { name: "phone", label: "Số điện thoại", type: "tel", placeholder: "0901234567" },
  { name: "password", label: "Mật khẩu", placeholder: "Ít nhất 8 ký tự, gồm cả chữ và số" },
  { name: "password2", label: "Nhập lại mật khẩu", placeholder: "Nhập lại mật khẩu vừa tạo" },
];

export default function Screen() {
  const { effective } = useTheme();
  return (
    <main className="auth-portal" data-screen="S-09">
      <ThemeModeToggle showLabel className="auth-theme-toggle" />
      <HolidayEffects kind={effective?.particle_kind} variant="portal" />
      <AuthPortalBg />

      <div className="auth-portal-shell">
        <section className="auth-showcase" aria-label="Giới thiệu IOT102 Studio">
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
            Bắt đầu đồ án IOT102 của nhóm bạn <span className="portal-hero-accent">chỉ trong vài phút.</span>
          </h2>
          <p className="portal-hero-sub portal-anim-3">
            Chọn chủ đề mẫu hoặc tự thiết kế, khai báo linh kiện trường phát sẵn có và nhận ngay sơ đồ cắm Breadboard 2D cùng code <code>.ino</code>.
          </p>

          <div className="auth-hero-frame portal-anim-4">
            <img
              className="auth-hero-img"
              src="/iot102-hero.jpg"
              alt="Minh họa mạch ESP32 và cảm biến IOT102 Studio"
            />
          </div>

          <div className="portal-proof-row portal-anim-5">
            <span className="portal-proof-chip">Tối đa 5 đồ án hoạt động</span>
            <span className="portal-proof-chip">40 lượt chat AI / ngày</span>
            <span className="portal-proof-chip">5 phiên bản mỗi đồ án</span>
          </div>
        </section>

        <section className="auth-portal-card portal-card-enter" aria-label="Biểu mẫu đăng ký tài khoản">
          <div className="auth-mobile-brand">
            <BrandLogoMark motifKind={effective?.motif_kind} />
            <div>
              <strong>IOT102 Studio</strong>
              <small>{effective?.id && effective.id !== "default" ? effective.badge_vi : "FPT University Lab"}</small>
            </div>
          </div>

          <div className="auth-card-head">
            <h1 className="auth-title">Đăng ký tài khoản</h1>
            <p className="muted">Tạo tài khoản Sinh viên mới để lưu đồ án và nhận hướng dẫn nối dây chi tiết.</p>
          </div>

          <GoogleButton text="signup_with" divider="hoặc đăng ký bằng email" />
          <AuthForm kind="register" fields={FIELDS} submit="Tạo tài khoản" loginPath="/dang-nhap" />

          <div className="auth-divider" aria-hidden="true">
            <span>hoặc</span>
          </div>

          <Link className="btn auth-register-cta" to="/dang-nhap">
            Đã có tài khoản? Quay lại Đăng nhập
          </Link>
        </section>
      </div>
    </main>
  );
}
