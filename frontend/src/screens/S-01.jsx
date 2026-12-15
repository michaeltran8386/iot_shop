// S-01 Đăng nhập — Đăng nhập bằng Google OAuth hoặc Email và mật khẩu để truy cập đồ án và hạn mức đúng theo vai trò từ máy chủ
import { useState } from "react";
import { Link } from "react-router-dom";
import { AuthForm } from "../components/AuthForm.jsx";

const DEMO_ACCOUNTS = [
  { role: "Sinh viên", email: "sinh-vien@demo.local", pass: "Demo@2026" },
  { role: "Quản trị viên", email: "quan-tri-vien@demo.local", pass: "Demo@2026" },
];

const FIELDS = [
  { name: "email", label: "Email" },
  { name: "password", label: "Mật khẩu" },
  { name: "remember", label: "Ghi nhớ đăng nhập" },
];

export default function Screen() {
  const [preset, setPreset] = useState(null);

  return (
    <main className="auth-page" data-screen="S-01">
      <section className="auth-card">
        <h1 className="auth-title">Đăng nhập</h1>
        <p className="muted">Đăng nhập IOT102 Studio để tư vấn thiết kế BOM, sơ đồ nối dây 2D và firmware .ino chuẩn chân.</p>
        <AuthForm kind="login" fields={FIELDS} submit="Đăng nhập" loginPath="/dang-nhap" preset={preset}>
          <p className="auth-links">
            <Link className="auth-link" to="/quen-mat-khau">Quên mật khẩu?</Link> · <Link className="auth-link" to="/dang-ky">Tạo tài khoản</Link>
          </p>
        </AuthForm>

        <section className="demo-accounts-box" aria-label="Tài khoản mẫu dùng thử">
          <p className="demo-accounts-title">Tài khoản mẫu dùng thử (mật khẩu: Demo@2026)</p>
          {DEMO_ACCOUNTS.map((acc) => (
            <div key={acc.email} className="demo-account-row">
              <div className="demo-account-info">
                <strong>{acc.role}</strong>
                <code>{acc.email}</code>
              </div>
              <button
                type="button"
                className="btn quiet"
                onClick={() => setPreset({ email: acc.email, password: acc.pass })}
              >
                Điền {acc.role}
              </button>
            </div>
          ))}
        </section>
      </section>

      <aside className="auth-aside">
        <div className="auth-hero-frame">
          <img
            className="auth-hero-img"
            src="/iot102-hero.jpg"
            alt="Minh họa mạch ESP32, breadboard nối dây chuẩn màu và cảm biến IOT102 Studio"
          />
        </div>
        <div className="auth-aside-copy">
          <h2 className="auth-brand">{document.title}</h2>
          <p className="auth-aside-note">
            Nền tảng hỗ trợ đồ án IOT102 Đại học FPT: ưu tiên linh kiện trường phát, Rule Engine chống sai chân và xuất code .ino đã kiểm định.
          </p>
          <div className="auth-aside-highlights">
            <div className="auth-highlight-pill">
              <strong>Tận dụng đồ sẵn có</strong>
              Tách BOM đồ trường phát 0đ và phần mua thêm
            </div>
            <div className="auth-highlight-pill">
              <strong>Rule Engine chống sai chân</strong>
              Kiểm WiFi 422, bus I2C/SPI và cảnh báo nguồn 5V
            </div>
            <div className="auth-highlight-pill">
              <strong>Hồ sơ mạch 4 phần</strong>
              Sơ đồ 2D SVG, Checklist, .ino &amp; Blynk/Supabase
            </div>
          </div>
        </div>
      </aside>
    </main>
  );
}
