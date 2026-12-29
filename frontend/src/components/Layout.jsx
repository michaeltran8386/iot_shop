import { Suspense, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useGet } from "../lib/data.js";
import { datetime, initials } from "../lib/format.js";
import { swing } from "../lib/motion.js";
import { extractProjectIdFromPath, getLastProjectId, resolveStudentNavPath, setLastProjectId } from "../lib/project-context.js";
import { useTheme } from "../lib/theme.jsx";
import { useNarrow } from "./DataTable.jsx";
import { HolidayEffects } from "./HolidayEffects.jsx";
import { HolidayHeroBanner } from "./HolidayHeroBanner.jsx";
import { HolidayEmblem, HolidayHat, HolidayHeaderTrim } from "./HolidayMotifs.jsx";
import { HolidayBannerAmbient } from "./HolidayScenes.jsx";
import { HolidayThemeModal } from "./HolidayThemeModal.jsx";
import { Modal } from "./Modal.jsx";
import { ThemeModeToggle } from "./ThemeModeToggle.jsx";
import { Badge } from "./Motion.jsx";
import { OnboardingTour, launchOnboardingTour } from "./OnboardingTour.jsx";
import { Loading } from "./States.jsx";
import { Toasts } from "./Toast.jsx";

function Bell() {
  const [open, setOpen] = useState(false);
  const go = useNavigate();
  const ref = useRef(null);
  const { data, reload } = useGet("/me/notifications", ["notifications"]);
  const unread = data?.unread ?? 0;
  const before = useRef(unread);
  useEffect(() => {
    if (unread > before.current) swing(ref.current);
    before.current = unread;
  }, [unread]);
  const pick = async (n) => {
    if (!n.read_at) await api.post(`/me/notifications/${n.id}/read`).then(reload, () => {});
    setOpen(false);
    if (n.link) go(n.link);
  };
  return (
    <div className="bell">
      <button
        ref={ref}
        type="button"
        className="icon"
        data-motion="bell"
        aria-expanded={open}
        aria-label={`Thông báo, ${unread} chưa đọc`}
        onClick={() => setOpen(!open)}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0" />
        </svg>
        {unread ? <b>{unread}</b> : null}
      </button>
      {open && (
        <ul className="pop">
          {data?.items.map((n) => (
            <li key={n.id} className={n.read_at ? "" : "new"}>
              <button type="button" onClick={() => pick(n)}>
                <strong>{n.title}</strong>
                <span>{n.body}</span>
                <small>{datetime(n.created_at)}</small>
              </button>
            </li>
          ))}
          {!data?.items.length && <li className="muted pad">Chưa có thông báo nào dành cho bạn.</li>}
        </ul>
      )}
    </div>
  );
}

function HelpDialog({ isStudent, canTour, onClose }) {
  return (
    <Modal title="Hướng dẫn sử dụng IOT102 Studio" onClose={onClose} wide>
      <div className="help-modal-body">
        {isStudent ? (
          <>
            <ol className="help-steps">
              <li>
                <strong>Bước 1 · Tạo hoặc mở đồ án</strong>
                <p>
                  Vào <em>Đồ án của tôi</em>, bấm <b>+ Tạo đồ án mới</b> (tối đa 5 đồ án đang hoạt động). Khi chạm trần 5/5, bấm{" "}
                  <b>Lưu trữ</b> để chuyển đồ án cũ sang tab <em>Đã lưu trữ</em> (vẫn xem lại hoặc khôi phục bất kỳ lúc nào).
                </p>
              </li>
              <li>
                <strong>Bước 2 · Chọn mạch &amp; Khai báo đồ trường phát</strong>
                <p>
                  Chọn 1 mạch chính (Uno R3 / ESP8266 / ESP32) và bấm <b>+</b> vào các cảm biến/module nhóm đã có. AI sẽ ưu tiên tái sử dụng
                  để giảm chi phí mua thêm về 0đ.
                </p>
              </li>
              <li>
                <strong>Bước 3 · Chat AI &amp; Duyệt Spec Card</strong>
                <p>
                  Mô tả chức năng theo mẫu <i>Cảm biến → Điều kiện → Thiết bị</i> (hoặc bấm chip gợi ý). Sau khi thấy đủ chức năng ở cột
                  phải, bấm <b>Chốt &amp; Sinh giải pháp</b>.
                </p>
              </li>
              <li>
                <strong>Bước 4 · Xem BOM, Sơ đồ 2D &amp; Tải Code .ino</strong>
                <p>
                  Chuyển giữa 4 tab kết quả: danh sách đồ cần mua thêm, sơ đồ nối dây 2D kèm checklist từng bước, code Arduino{" "}
                  <code>.ino</code> chuẩn chân GPIO, và hướng dẫn cài Blynk / Supabase.
                </p>
              </li>
            </ol>
            <section className="help-faq">
              <h3>Câu hỏi thường gặp</h3>
              <ul>
                <li>
                  <b>Quản lý / Lưu trữ đồ án ở đâu?</b> Tại màn <em>Đồ án của tôi</em>, bấm nút <b>Lưu trữ</b> ở dòng đồ án không cần nữa.
                  Đồ án sẽ chuyển qua tab <em>Đã lưu trữ</em> và nhường ngay 1 chỗ tạo mới.
                </li>
                <li>
                  <b>Tại sao Uno R3 bị chặn khi chọn Blynk / Supabase?</b> Arduino Uno R3 không có WiFi tích hợp nên không dùng được WiFi
                  trực tiếp. Hãy đổi sang ESP8266 / ESP32 hoặc chọn chế độ Offline.
                </li>
              </ul>
            </section>
          </>
        ) : (
          <ul className="help-steps">
            <li>
              <strong>Kho linh kiện (S-06)</strong>
              <p>
                Thêm/sửa linh kiện chuẩn IOT102 và thông số chân GPIO/điện áp. Dùng <em>Lưu trữ mềm</em> khi ngừng hỗ trợ linh kiện để giữ
                nguyên các hồ sơ cũ.
              </p>
            </li>
            <li>
              <strong>Chủ đề &amp; Quota (S-07)</strong>
              <p>
                Cập nhật chủ đề mẫu IOT102 và điều chỉnh giới hạn số đồ án hoạt động, lượt chat AI/ngày và số lần tái sinh cho toàn hệ
                thống.
              </p>
            </li>
            <li>
              <strong>Duyệt MSSV (S-14)</strong>
              <p>Khi hai tài khoản cùng khai một MSSV, đối chiếu ảnh thẻ sinh viên rồi chuyển MSSV hoặc từ chối kèm lý do.</p>
            </li>
            <li>
              <strong>Thống kê vận hành (S-08)</strong>
              <p>Theo dõi top linh kiện sinh viên phải mua thêm và các yêu cầu linh kiện ngoài kho để mở rộng danh mục.</p>
            </li>
          </ul>
        )}
        <div className="row-actions" style={{ justifyContent: "flex-end" }}>
          {canTour && (
            <button
              type="button"
              className="btn quiet"
              onClick={() => {
                onClose();
                launchOnboardingTour();
              }}
            >
              ▶ Chạy tour tương tác
            </button>
          )}
          <button type="button" className="btn primary" onClick={onClose}>
            Đã hiểu
          </button>
        </div>
      </div>
    </Modal>
  );
}

const Icon = ({ d }) =>
  d ? (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={d} />
    </svg>
  ) : null;

/**
 * shell (ux-access.json, chosen per role in the blueprint): sidebar · rail · inbox · cockpit · topnav · tabbar.
 * Phones: ≤ 5 menu items in a frame other than sidebar/topnav → a bottom tab bar; otherwise a drawer.
 * count: { "S-07": 3 } — a number badge on a menu item (cart, favourites); flyTo() aims at the item marked target.
 */
const BANNER_PREF_KEY = "iot102_holiday_banner_pref";
const PARTICLES_MUTED_KEY = "iot102_particles_muted";

function readBannerPref() {
  try {
    const saved = localStorage.getItem(BANNER_PREF_KEY);
    if (saved === "expanded" || saved === "collapsed") return saved;
  } catch {
    // ignore storage read error
  }
  return "collapsed";
}

function readParticlesMutedPref() {
  try {
    return localStorage.getItem(PARTICLES_MUTED_KEY);
  } catch {
    return null;
  }
}

export function Layout({ nav, shell = "sidebar", count = undefined }) {
  const { user, student, signOut } = useAuth();
  const { effective, isPreviewing } = useTheme();
  const location = useLocation();
  const isMobile = useNarrow(767);
  const [open, setOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [bannerState, setBannerState] = useState(readBannerPref);
  const [particlePref, setParticlePref] = useState(readParticlesMutedPref);
  const [lastProjectId, setLastProjectIdState] = useState(getLastProjectId);

  useEffect(() => {
    const fromUrl = extractProjectIdFromPath(location.pathname);
    if (fromUrl) {
      setLastProjectId(fromUrl);
      setLastProjectIdState(fromUrl);
    }
  }, [location.pathname]);

  useEffect(() => {
    const onCtx = (e) => {
      const nextId = e?.detail?.id ?? getLastProjectId();
      setLastProjectIdState(nextId ?? null);
    };
    window.addEventListener("iot102:project-context", onCtx);
    return () => window.removeEventListener("iot102:project-context", onCtx);
  }, []);

  const setPersistedBanner = (next) => {
    setBannerState(next);
    try {
      localStorage.setItem(BANNER_PREF_KEY, next);
    } catch {
      // ignore storage write error
    }
  };
  const isInlineTop = shell === "topnav";
  const bottom = !["sidebar", "topnav"].includes(shell) && nav.length <= 5;
  const short = ["rail", "inbox"].includes(shell) || bottom;
  const isStudent = user.role === "Sinh viên";
  const isAdmin = user.role === "Quản trị viên";
  const hasHolidayBanner = Boolean(effective?.banner_enabled && effective.id !== "default");
  const hasParticles = Boolean(effective?.particle_kind && effective.particle_kind !== "none");
  const isWorkspaceRoute = location.pathname.startsWith("/chat-ai-spec-card") || location.pathname.startsWith("/ho-so-mach-noi-day");
  const particlesMuted = isWorkspaceRoute ? particlePref !== "0" : particlePref === "1";

  const toggleParticles = () => {
    const next = particlesMuted ? "0" : "1";
    setParticlePref(next);
    try {
      localStorage.setItem(PARTICLES_MUTED_KEY, next);
    } catch {
      // ignore storage write error
    }
  };
  // Working screens default to compact 1-line ribbon unless user explicitly expands on desktop (>= 768px)
  const showFullBanner = hasHolidayBanner && !isMobile && bannerState === "expanded";

  const renderNav = (extraClass = "") => (
    <nav className={`side${extraClass ? ` ${extraClass}` : ""}${open ? " open" : ""}`} aria-label="Menu chính">
      {nav.map((n, idx) => {
        const prefix = isStudent && idx < 4 ? `${idx + 1}. ` : "";
        const fullLabel = `${prefix}${n.name}`;
        const compactLabel = `${prefix}${n.short ?? n.name}`;
        const targetPath = isStudent ? resolveStudentNavPath(n, location.pathname, lastProjectId) : n.path;
        return (
          <NavLink
            key={n.id}
            to={targetPath}
            title={short || isInlineTop ? n.name : undefined}
            data-tour={`nav-${n.id}`}
            data-fly-target={n.target || undefined}
            onClick={() => setOpen(false)}
          >
            <Icon d={n.icon} />
            {isInlineTop ? (
              <>
                <span className="nav-label-compact">{compactLabel}</span>
                <span className="nav-label-full">{fullLabel}</span>
              </>
            ) : (
              <span>{short ? compactLabel : fullLabel}</span>
            )}
            {n.target && <Badge n={count?.[n.id]} label={`${count?.[n.id] ?? 0} mục`} />}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="shell" data-shell={shell} data-bottom={bottom || undefined}>
      <HolidayEffects kind={particlesMuted ? "none" : effective?.particle_kind} variant="workspace" muted={particlesMuted} />
      <a className="skip" href="#main">
        Tới nội dung chính
      </a>
      <header className={`top${isInlineTop ? " top-unified" : ""}`}>
        {/* Khu vực 1: Thương hiệu & nhận diện Studio */}
        <div className="top-zone-brand">
          <button type="button" className="icon menu" aria-expanded={open} aria-label="Menu" onClick={() => setOpen(!open)}>
            ☰
          </button>
          <span className="top-brand-mark" aria-hidden="true">
            <HolidayEmblem kind={effective?.motif_kind} size={16} />
            <HolidayHat kind={effective?.motif_kind} />
          </span>
          <strong className="brand" title="IOT102 Studio">
            <span className="brand-full">IOT102 Studio</span>
            <span className="brand-compact">IOT102</span>
          </strong>
          <span className="top-brand-tag">FPT Lab</span>
          {effective?.id && effective.id !== "default" && (
            <span className="holiday-header-badge" title={effective.name_vi}>
              {effective.badge_vi}
            </span>
          )}
        </div>

        {/* Khu vực 2: Thanh điều hướng chính đóng khung ở giữa */}
        {isInlineTop ? (
          <>
            <div className="top-zone-nav">{renderNav("top-inline-nav")}</div>
            <span className="top-mobile-grow" />
          </>
        ) : (
          <span className="grow" />
        )}

        {/* Khu vực 3: Tiện ích hỗ trợ & cụm tài khoản tách biệt rõ ràng */}
        <div className="top-actions">
          <div className="top-utility-group">
            {isAdmin && (
              <button
                type="button"
                className="holiday-admin-trigger"
                title="Tùy chỉnh giao diện theo ngày lễ"
                onClick={() => setThemeOpen(true)}
              >
                <HolidayEmblem kind={effective?.motif_kind} size={15} />
                <span className="holiday-admin-label">
                  {isPreviewing ? `Xem thử: ${effective?.short_vi}` : (effective?.short_vi ?? "Giao diện")}
                </span>
              </button>
            )}
            {hasParticles && (
              <button
                type="button"
                className="btn quiet sm particle-toggle-btn"
                aria-pressed={!particlesMuted}
                aria-label="Hiệu ứng lễ hội"
                title={particlesMuted ? "Bật hiệu ứng lễ hội" : "Tắt hiệu ứng lễ hội"}
                onClick={toggleParticles}
              >
                ✦<span className="particle-toggle-label">{particlesMuted ? " Bật hiệu ứng" : " Tắt hiệu ứng"}</span>
              </button>
            )}
            <ThemeModeToggle />
            <button
              type="button"
              className="btn quiet help-btn"
              data-tour="help-btn"
              aria-label="Hướng dẫn"
              title="Hướng dẫn"
              onClick={() => setHelpOpen(true)}
            >
              ?<span className="help-btn-label"> Hướng dẫn</span>
            </button>
            <Bell />
          </div>
          <span className="top-sep" aria-hidden="true" />
          <div className="top-account-group">
            <span className="top-avatar" aria-hidden="true">
              {initials(user.full_name)}
              <HolidayHat kind={effective?.motif_kind} />
            </span>
            <span className="who">
              <b>{user.full_name}</b>
              <small>{user.role}</small>
            </span>
            {user.id && (
              <button type="button" className="btn quiet danger-ghost sm" onClick={signOut}>
                Đăng xuất
              </button>
            )}
          </div>
        </div>
        <HolidayHeaderTrim kind={effective?.motif_kind} />
      </header>
      {!isInlineTop && renderNav()}
      <div className="content" id="main">
        {hasHolidayBanner && showFullBanner && (
          <div className="holiday-hero-wrap">
            <HolidayHeroBanner effective={effective} still={particlesMuted} onCollapse={() => setPersistedBanner("collapsed")} />
          </div>
        )}
        {hasHolidayBanner && !showFullBanner && (
          <section className={`holiday-ribbon ${particlesMuted ? "is-still" : ""}`} aria-label={`Chủ đề ${effective.name_vi}`}>
            <HolidayBannerAmbient kind={effective.motif_kind} />
            <div className="holiday-ribbon-main">
              <span className="holiday-ribbon-icon" aria-hidden="true">
                <HolidayEmblem kind={effective.motif_kind} size={22} />
              </span>
              <div className="holiday-ribbon-copy">
                <strong>{effective.countdown_label || effective.greeting_title}</strong>
                <span>{effective.badge_vi}</span>
              </div>
            </div>
            {!isMobile && (
              <button
                type="button"
                className="holiday-ribbon-close"
                onClick={() => setPersistedBanner("expanded")}
                aria-label="Mở banner lễ hội"
              >
                Mở banner
              </button>
            )}
          </section>
        )}
        <Suspense fallback={<Loading />}>
          <Outlet />
        </Suspense>
      </div>
      {helpOpen && <HelpDialog isStudent={isStudent} canTour={Boolean(student?.student_code)} onClose={() => setHelpOpen(false)} />}
      {themeOpen && isAdmin && <HolidayThemeModal onClose={() => setThemeOpen(false)} />}
      {student?.student_code && <OnboardingTour user={user} />}
      <Toasts />
    </div>
  );
}
