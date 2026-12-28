// S-01 Đăng nhập — Portal đăng nhập sinh động theo phong cách hiện đại (Brand Showcase tự động + Thẻ nổi + Interactive Preview)
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AuthForm } from "../components/AuthForm.jsx";
import { AuthPortalBg, BrandLogoMark } from "../components/AuthPortalChrome.jsx";
import { GoogleButton } from "../components/GoogleButton.jsx";
import { HolidayEffects } from "../components/HolidayEffects.jsx";
import { HolidayEmblem } from "../components/HolidayMotifs.jsx";
import { ThemeModeToggle } from "../components/ThemeModeToggle.jsx";
import { toast } from "../components/Toast.jsx";
import { api } from "../lib/api.js";
import { STUDENT_CODE_PATH, useAuth } from "../lib/auth.jsx";
import { useTheme } from "../lib/theme.jsx";
import access from "../ux-access.json";

const DEMO_PW = "Demo@2026";

const DEMO_ACCOUNTS = [
  {
    role: "Sinh viên",
    fullName: "Nguyễn Minh Khôi",
    initials: "NK",
    tone: "student",
    email: "sinh-vien@demo.local",
    pass: "Demo@2026",
  },
  {
    role: "Quản trị viên",
    fullName: "Lê Hoàng Nam",
    initials: "LN",
    tone: "admin",
    email: "quan-tri-vien@demo.local",
    pass: "Demo@2026",
  },
];

const FIELDS = [
  { name: "email", label: "Email FPT / Tài khoản", placeholder: "vd: khoi.nm@demo.local" },
  { name: "password", label: "Mật khẩu", placeholder: "Nhập mật khẩu của bạn" },
  { name: "remember", label: "Ghi nhớ đăng nhập" },
];

const SHOWCASE_SLIDES = [
  { id: "hardware", label: "1. Sơ đồ Breadboard 2D" },
  { id: "ai", label: "2. Chat AI chốt Spec Card" },
  { id: "code", label: "3. Code .ino & Blynk" },
];

function ShowcaseDeck({ slideId, autoPlay, paused, onPauseChange, onSelectSlide }) {
  return (
    <section
      className="showcase-wrap"
      aria-label="Trình diễn tương tác các tính năng IOT102 Studio"
      onMouseEnter={() => onPauseChange(true)}
      onMouseLeave={() => onPauseChange(false)}
    >
      <div className="showcase-tabs" role="tablist" aria-label="Xem nhanh các tính năng IOT102 Studio">
        {SHOWCASE_SLIDES.map((s) => {
          const isActive = slideId === s.id;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`showcase-tab-pill ${isActive ? "active" : ""} ${isActive && autoPlay && !paused ? "auto-tick" : ""}`}
              onClick={() => onSelectSlide(s.id)}
            >
              <span>{s.label}</span>
              {isActive && <i className="showcase-tab-progress" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      <div className="showcase-stage">
        <div className="showcase-backdrop-card" aria-hidden="true" />

        {slideId === "hardware" && (
          <div key="hardware" className="showcase-main-card">
            <div className="showcase-img-wrap">
              <img
                className="showcase-hero-img"
                src="/iot102-hero.jpg"
                alt="Minh họa mạch ESP32, breadboard nối dây chuẩn màu và cảm biến IOT102 Studio"
              />
              <span className="showcase-hero-sheen" aria-hidden="true" />
            </div>
            <div className="showcase-floating-top">
              <span className="showcase-status-dot" aria-hidden="true" />
              Kiểm tra chân · An toàn nguồn
            </div>
            <div className="showcase-floating-card">
              <div className="showcase-mini-head">
                <strong>Breadboard Trái / Phải + Nhãn cổng</strong>
                <span className="showcase-mini-chip">0/32 bước</span>
              </div>
              <div className="showcase-wire-row">
                <span className="showcase-wire-tag">
                  <i style={{ background: "#dc2626" }} />
                  +5V* Nguồn ngoài
                </span>
                <span className="showcase-wire-tag">
                  <i style={{ background: "#ea580c" }} />
                  +3V3
                </span>
                <span className="showcase-wire-tag">
                  <i style={{ background: "#171717" }} />
                  −GND chung
                </span>
                <span className="showcase-wire-tag">
                  <i style={{ background: "#16a34a" }} />
                  Rơ-le NO → Quạt
                </span>
              </div>
            </div>
          </div>
        )}

        {slideId === "ai" && (
          <div key="ai" className="showcase-main-card showcase-ui-panel">
            <div className="showcase-ui-header">
              <strong>Chat AI dẫn dắt &amp; Spec Card tự động</strong>
              <span className="showcase-mini-chip">Ưu tiên đồ 0đ</span>
            </div>
            <div className="showcase-chat-bubble user">
              &ldquo;Nhiệt độ DHT11 &gt; 32°C thì bật quạt qua Rơ-le, có khói MQ-2 thì hú còi Buzzer.&rdquo;
            </div>
            <div className="showcase-chat-bubble ai">
              <strong>AI IOT102:</strong> Đã chốt 2 chức năng trên <code>ESP8266</code>, tái sử dụng toàn bộ cảm biến trường phát và tự gắn{" "}
              <strong>Nguồn phụ 5V-2A</strong> an toàn.
            </div>
            <div className="showcase-spec-preview">
              <div className="showcase-spec-copy">
                <strong>Tận dụng đồ có sẵn</strong>
                <span>Tiết kiệm 269.000 đ · Chỉ mua thêm 35.000 đ</span>
              </div>
              <span className="showcase-ok-badge">Chốt phương án</span>
            </div>
          </div>
        )}

        {slideId === "code" && (
          <div key="code" className="showcase-main-card showcase-code-panel">
            <div className="showcase-code-head">
              <strong>smart_home_iot102.ino · ESP8266 NodeMCU</strong>
              <span className="showcase-ok-badge">Khớp chân sơ đồ 100%</span>
            </div>
            <pre className="showcase-code-pre">
              <code>{`#define PIN_MQ2_AO   A0
#define PIN_DHT11    D2
#define PIN_RELAY_1  D6
#define PIN_BUZZER   D7

void loop() {
  if (dht.readTemperature() > 32) {
    digitalWrite(PIN_RELAY_1, HIGH);
    Blynk.virtualWrite(V1, 1);
  }
}`}</code>
            </pre>
            <div className="showcase-code-foot">
              <span>Khớp 100% chân sơ đồ Breadboard</span>
              <span>Hỗ trợ Blynk &amp; Supabase</span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export default function Screen() {
  const { effective } = useTheme();
  const { signIn } = useAuth();
  const go = useNavigate();
  const [preset, setPreset] = useState(null);
  const [selectedDemo, setSelectedDemo] = useState(null);
  const [demoBusy, setDemoBusy] = useState(null);
  const [slideId, setSlideId] = useState("hardware");
  const [autoPlay, setAutoPlay] = useState(true);
  const [paused, setPaused] = useState(false);
  const showDemoAccounts = /** @type {any} */ (import.meta).env?.VITE_HIDE_DEMO_ACCOUNTS !== "1";

  useEffect(() => {
    if (!autoPlay || paused) return undefined;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return undefined;
    }
    const timer = setInterval(() => {
      setSlideId((cur) => {
        const idx = SHOWCASE_SLIDES.findIndex((s) => s.id === cur);
        return SHOWCASE_SLIDES[(idx + 1) % SHOWCASE_SLIDES.length].id;
      });
    }, 4500);
    return () => clearInterval(timer);
  }, [autoPlay, paused]);

  const handleSelectSlide = (id) => {
    setSlideId(id);
    setAutoPlay(false);
  };

  const handlePickDemo = (acc) => {
    setSelectedDemo(acc.email);
    setPreset({ email: acc.email, password: acc.pass, tick: Date.now() });
  };

  const handleQuickDemoLogin = async (acc) => {
    if (demoBusy) return;
    setDemoBusy(acc.email);
    setSelectedDemo(acc.email);
    try {
      const res = await api.post("/auth/login", { email: acc.email, password: acc.pass ?? DEMO_PW });
      signIn(res, true);
      const home = res.student && !res.student.student_code ? STUDENT_CODE_PATH : (access.roles[res.user?.role]?.home ?? "/");
      go(home);
    } catch (err) {
      toast(err);
    } finally {
      setDemoBusy(null);
    }
  };

  return (
    <main className="auth-portal" data-screen="S-01">
      <ThemeModeToggle showLabel className="auth-theme-toggle" />
      <HolidayEffects kind={effective?.particle_kind} variant="portal" />
      <AuthPortalBg />
      <div className="auth-portal-shell">
        <section className="auth-showcase" aria-label="Không gian thiết kế đồ án IOT102 Studio">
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
            Từ ý tưởng đến mạch chạy thật, <span className="portal-hero-accent">chuẩn chân ngay lần đầu.</span>
          </h2>
          <p className="portal-hero-sub portal-anim-3">
            Chat AI chốt chức năng theo bộ kit trường phát, sinh sơ đồ cắm Breadboard 2D từng chân và xuất code <code>.ino</code> sẵn sàng
            nạp mạch.
          </p>

          <div className="portal-anim-4">
            <ShowcaseDeck
              slideId={slideId}
              autoPlay={autoPlay}
              paused={paused}
              onPauseChange={setPaused}
              onSelectSlide={handleSelectSlide}
            />
          </div>

          <div className="portal-proof-row portal-anim-5">
            <span className="portal-proof-chip">3 dòng MCU chuẩn FPT</span>
            <span className="portal-proof-chip">Tách BOM 0đ &amp; mua thêm</span>
            <span className="portal-proof-chip">Sơ đồ Breadboard + .ino</span>
          </div>
        </section>

        <section className="auth-portal-card portal-card-enter" aria-label="Biểu mẫu đăng nhập">
          <div className="auth-mobile-brand">
            <BrandLogoMark motifKind={effective?.motif_kind} />
            <div>
              <strong>IOT102 Studio</strong>
              <small>{effective?.id && effective.id !== "default" ? effective.badge_vi : "FPT University Lab"}</small>
            </div>
          </div>

          <div className="auth-card-head">
            <h1 className="auth-title">Đăng nhập</h1>
            <p className="muted">Vào không gian đồ án IOT102 của nhóm bạn.</p>
          </div>

          <AuthForm
            kind="login"
            fields={FIELDS}
            submit="Đăng nhập"
            loginPath="/dang-nhap"
            preset={preset}
            rememberExtra={
              <Link className="auth-link auth-inline-link" to="/quen-mat-khau">
                Quên mật khẩu?
              </Link>
            }
          />

          <div className="auth-divider" aria-hidden="true">
            <span>hoặc</span>
          </div>

          <GoogleButton divider="" />

          <Link className="btn auth-register-cta" to="/dang-ky">
            Tạo tài khoản Sinh viên mới
          </Link>

          {showDemoAccounts && (
            <section className="demo-profile-box demo-strip" aria-label="Đăng nhập nhanh bằng tài khoản mẫu">
              <div className="demo-profile-head">
                <span>Đăng nhập nhanh 1 chạm (test đồng đội)</span>
                <code>MK: {DEMO_PW}</code>
              </div>
              <div className="demo-profile-grid">
                {DEMO_ACCOUNTS.map((acc) => {
                  const isSelected = selectedDemo === acc.email;
                  const isLoggingIn = demoBusy === acc.email;
                  return (
                    <div key={acc.email} className={`demo-profile-tile ${isSelected ? "selected" : ""}`}>
                      <span className={`demo-avatar ${acc.tone}`} aria-hidden="true">
                        {acc.initials}
                      </span>
                      <span className="demo-tile-meta">
                        <strong>{acc.fullName}</strong>
                        <span className="demo-tile-role">{acc.role}</span>
                        <code>{acc.email}</code>
                      </span>
                      <div className="row-actions" style={{ gap: "6px" }}>
                        <button type="button" className="btn quiet sm" disabled={Boolean(demoBusy)} onClick={() => handlePickDemo(acc)}>
                          {isSelected ? "Đã điền" : "Điền"}
                        </button>
                        <button
                          type="button"
                          className="btn primary sm"
                          disabled={Boolean(demoBusy)}
                          onClick={() => handleQuickDemoLogin(acc)}
                        >
                          {isLoggingIn ? "Đang vào..." : "Vào ngay"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </section>
      </div>
    </main>
  );
}
