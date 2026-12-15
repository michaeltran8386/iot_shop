// S-10 Quên mật khẩu — Gửi yêu cầu đặt lại mật khẩu qua email đã đăng ký
import { Link } from "react-router-dom";
import { AuthForm } from "../components/AuthForm.jsx";

const FIELDS = [{ name: "email", label: "Email đã đăng ký" }];

export default function Screen() {
  return (
    <main className="auth-page" data-screen="S-10">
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
          <h2 className="auth-brand">{document.title}</h2>
          <p className="auth-aside-note">Khôi phục nhanh quyền truy cập vào các đồ án IOT102 và lịch sử phiên bản đã lưu.</p>
        </div>
      </aside>
    </main>
  );
}
