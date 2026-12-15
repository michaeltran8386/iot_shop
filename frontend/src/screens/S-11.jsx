// S-11 Đặt lại mật khẩu — Thiết lập mật khẩu mới thông qua mã khôi phục hợp lệ
import { AuthForm } from "../components/AuthForm.jsx";

const FIELDS = [
  { name: "password", label: "Mật khẩu mới – ít nhất 8 ký tự" },
  { name: "password2", label: "Nhập lại mật khẩu mới" },
];

export default function Screen() {
  return (
    <main className="auth-page" data-screen="S-11">
      <section className="auth-card">
        <h1 className="auth-title">Đặt lại mật khẩu</h1>
        <p className="muted">Thiết lập mật khẩu mới có độ dài tối thiểu 8 ký tự cho tài khoản IOT102 Studio.</p>
        <AuthForm kind="reset" fields={FIELDS} submit="Lưu mật khẩu mới" loginPath="/dang-nhap" />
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
          <p className="auth-aside-note">Bảo mật tài khoản nhóm đồ án IOT102 với mật khẩu mới tối thiểu 8 ký tự.</p>
        </div>
      </aside>
    </main>
  );
}
