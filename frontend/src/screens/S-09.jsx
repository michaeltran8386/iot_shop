// S-09 Đăng ký — Sinh viên tự tạo tài khoản mới; máy chủ tự gán vai trò mặc định Sinh viên
import { Link } from "react-router-dom";
import { AuthForm } from "../components/AuthForm.jsx";

const FIELDS = [
  { name: "full_name", label: "Họ tên" },
  { name: "email", label: "Email" },
  { name: "phone", label: "Số điện thoại", type: "tel" },
  { name: "password", label: "Mật khẩu – ít nhất 8 ký tự" },
  { name: "password2", label: "Nhập lại mật khẩu" },
];

export default function Screen() {
  return (
    <main className="auth-page" data-screen="S-09">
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
          <h2 className="auth-brand">{document.title}</h2>
          <p className="auth-aside-note">Bắt đầu từ chủ đề mẫu và danh sách linh kiện trường phát để nhận hồ sơ mạch hoàn chỉnh trong vài phút.</p>
        </div>
      </aside>
    </main>
  );
}
