// S-12 Tài khoản của tôi — Xem và cập nhật thông tin cá nhân, đổi mật khẩu (không thể tự đổi vai trò)
import { useRef, useState } from "react";
import { Input } from "../components/RecordForm.jsx";
import { toast } from "../components/Toast.jsx";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { changed, shake } from "../lib/motion.js";

const FIELDS = [
  { name: "full_name", label: "Họ tên", type: "text", required: true, maxLength: 80 },
  { name: "phone", label: "Số điện thoại", type: "phone" },
  { name: "current_password", label: "Mật khẩu hiện tại", type: "password" },
  { name: "password", label: "Mật khẩu mới – ít nhất 8 ký tự", type: "password" },
];

export default function Screen() {
  const { user, setMe } = useAuth();
  const [v, setV] = useState({ full_name: user.full_name, phone: user.phone ?? "" });
  const [errors, setErrors] = useState({});
  const [savedOk, setSavedOk] = useState(false);
  const formRef = useRef(null);

  const save = async (e) => {
    e.preventDefault();
    try {
      setMe(await api.patch("/auth/me", v));
      setV({ full_name: v.full_name, phone: v.phone });
      setErrors({});
      setSavedOk(true);
      changed(formRef.current);
      setTimeout(() => setSavedOk(false), 1400);
      toast("Đã lưu thông tin tài khoản");
    } catch (err) {
      setErrors(err.fields ?? {});
      shake(formRef.current);
      toast(err);
    }
  };

  return (
    <main className="page" data-screen="S-12">
      <header>
        <div>
          <h1>Tài khoản của tôi</h1>
          <p>Quản lý thông tin cá nhân và đổi mật khẩu tài khoản IOT102 Studio</p>
        </div>
      </header>
      <section className="panel">
        <dl className="facts">
          <div>
            <dt>Email</dt>
            <dd>{user.email}</dd>
          </div>
          <div>
            <dt>Vai trò</dt>
            <dd>{user.role}</dd>
          </div>
        </dl>
        <form ref={formRef} className="form" onSubmit={save} noValidate>
          {FIELDS.map((f) => (
            <Input
              key={f.name}
              f={f}
              value={v[f.name]}
              error={errors[f.name]}
              onChange={(x) => setV({ ...v, [f.name]: x })}
            />
          ))}
          <div className="form-actions">
            <button type="submit" data-motion="save" className={`btn primary${savedOk ? " done" : ""}`}>
              {savedOk ? "✓ Đã lưu" : "Lưu thay đổi"}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
