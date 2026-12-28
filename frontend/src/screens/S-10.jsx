// S-10 Quên mật khẩu — Gửi yêu cầu đặt lại mật khẩu qua email đã đăng ký (cùng giao diện Portal thống nhất)
import { Link } from "react-router-dom";
import { AuthForm } from "../components/AuthForm.jsx";
import { AuthPortalBg, BrandLogoMark } from "../components/AuthPortalChrome.jsx";
import { HolidayEffects } from "../components/HolidayEffects.jsx";
import { HolidayEmblem } from "../components/HolidayMotifs.jsx";
import { ThemeModeToggle } from "../components/ThemeModeToggle.jsx";
import { useTheme } from "../lib/theme.jsx";

const FIELDS = [{ name: "email", label: "Email đã đăng ký", placeholder: "ban@fpt.edu.vn" }];

export default function Screen() {
  const { effective } = useTheme();
  return (
    <main className="auth-portal" data-screen="S-10">
      <ThemeModeToggle showLabel className="auth-theme-toggle" />
      <HolidayEffects kind={effective?.particle_kind} variant="portal" />
      <AuthPortalBg />

      <div className="auth-portal-shell">
        <section className="auth-showcase" aria-label="Khôi phục tài khoản IOT102 Studio">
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
            Khôi phục quyền truy cập <span className="portal-hero-accent">đồ án IOT102 nhanh chóng.</span>
          </h2>
          <p className="portal-hero-sub portal-anim-3">
            Lấy lại liên kết đặt lại mật khẩu để tiếp tục làm việc với sơ đồ nối dây 2D, BOM linh kiện và code <code>.ino</code> đã lưu.
          </p>

          <div className="auth-hero-frame portal-anim-4">
            <img className="auth-hero-img" src="/iot102-hero.jpg" alt="Minh họa mạch ESP32 và cảm biến IOT102 Studio" />
          </div>

          <div className="portal-proof-row portal-anim-5">
            <span className="portal-proof-chip">Bảo toàn lịch sử đồ án</span>
            <span className="portal-proof-chip">Hỗ trợ đăng nhập Google FPT</span>
          </div>
        </section>

        <section className="auth-portal-card portal-card-enter" aria-label="Biểu mẫu quên mật khẩu">
          <div className="auth-mobile-brand">
            <BrandLogoMark motifKind={effective?.motif_kind} />
            <div>
              <strong>IOT102 Studio</strong>
              <small>{effective?.id && effective.id !== "default" ? effective.badge_vi : "FPT University Lab"}</small>
            </div>
          </div>

          <div className="auth-card-head">
            <h1 className="auth-title">Quên mật khẩu</h1>
            <p className="muted">Nhập email đã đăng ký IOT102 Studio để nhận liên kết đặt lại mật khẩu.</p>
          </div>

          <AuthForm kind="forgot" fields={FIELDS} submit="Gửi liên kết đặt lại" loginPath="/dang-nhap" />

          <div className="note" style={{ marginTop: "4px", display: "grid", gap: "6px", fontSize: "13px" }}>
            <strong>Lưu ý cho sinh viên FPT &amp; môi trường Lab:</strong>
            <ul style={{ margin: 0, paddingLeft: "18px", display: "grid", gap: "4px" }}>
              <li>
                Nếu bạn dùng email <code>@fpt.edu.vn</code>, bạn có thể đăng nhập ngay bằng nút <strong>Google</strong> ở trang{" "}
                <Link className="auth-link" to="/dang-nhap">
                  /dang-nhap
                </Link>{" "}
                mà không cần mật khẩu.
              </li>
              <li>
                Trong môi trường demo / phòng lab nội bộ chưa cấu hình máy chủ gửi mail SMTP bên ngoài, đường dẫn đặt lại mật khẩu dùng một
                lần sẽ được in trực tiếp ra <strong>Lab Server Console</strong> bởi giảng viên hoặc quản trị viên.
              </li>
            </ul>
          </div>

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
