// OnboardingTour.jsx — Spotlight Coachmark kiểu game: làm tối toàn màn hình, chỉ chiếu sáng nút/vùng thao tác chính cho tài khoản mới đăng ký hoặc khi bấm Xem tour
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { rise, shake } from "../lib/motion.js";

const PENDING_KEY = "iot102_tour_pending_uid";
const DONE_PREFIX = "iot102_tour_done_";
const START_EVENT = "iot102:start-tour";

const STEPS = [
  {
    id: "create-project",
    route: "/do-an-cua-toi",
    selectors: ['[data-tour="create-project"]'],
    badge: "Bước 1 / 6 · Khởi tạo",
    title: "Bấm nút này để tạo đồ án đầu tiên",
    body: "Mỗi sinh viên có tối đa 5 đồ án đang hoạt động. Bấm trực tiếp vào nút sáng + Tạo đồ án mới (hoặc bấm Tiếp theo) để khai báo mạch và đồ trường phát.",
    actionHint: "Nhấp thẳng vào nút đang sáng để chuyển bước tiếp theo!",
    advanceOnClick: true,
  },
  {
    id: "project-title",
    route: "/khai-bao-do-an",
    selectors: ['[data-tour="project-title"]'],
    badge: "Bước 2 / 6 · Chủ đề & Tên",
    title: "Chọn chủ đề IOT102 & Đặt tên đồ án",
    body: "Chọn nhanh chủ đề mẫu (Nhà thông minh, Sào phơi, Bãi đỗ xe...) hoặc tự thiết kế, nhập tên nhóm và chọn chế độ điều khiển Offline / Blynk / Supabase.",
    actionHint: "Gợi ý: Chọn chủ đề mẫu để tự động lọc sẵn bộ cảm biến khuyên dùng.",
  },
  {
    id: "mcu-picker",
    route: "/khai-bao-do-an",
    selectors: ['[data-tour="mcu-picker"]'],
    badge: "Bước 3 / 6 · Vi điều khiển",
    title: "Chọn đúng 1 mạch vi điều khiển chính",
    body: "Tick chọn mạch trường phát cho nhóm (ESP32 được khuyên dùng khi làm Blynk hoặc Supabase Web; Arduino Uno R3 chỉ dùng cho mạch Offline).",
    actionHint: "Hệ thống sẽ tự kiểm tra xung đột WiFi & chân GPIO cho mạch bạn chọn.",
  },
  {
    id: "owned-kit",
    route: "/khai-bao-do-an",
    selectors: ['[data-tour="owned-kit"]'],
    badge: "Bước 4 / 6 · Linh kiện sẵn có",
    title: "Khai báo đồ trường phát & Đồ dư ngoài kho",
    body: "Bấm dấu + ở các linh kiện bạn đang có sẵn trong hộp kit (hoặc thêm đồ dư khóa trước ở mục 6 bên dưới) để AI ưu tiên tái sử dụng 0đ.",
    actionHint: "Đồ có sẵn sẽ không bị tính vào chi phí mua thêm trong bảng BOM.",
  },
  {
    id: "submit-init",
    route: "/khai-bao-do-an",
    selectors: ['[data-tour="submit-init"]'],
    badge: "Bước 5 / 6 · Mở xưởng AI",
    title: "Lưu cấu hình & Bắt đầu chat AI",
    body: "Sau khi điền tên đồ án và linh kiện sẵn có, bấm nút sáng Lưu & Bắt đầu chat AI để mở khung làm việc 2 cột.",
    actionHint: "Đặt xong tên đồ án rồi mới bấm Lưu để chuyển sang bước Chat AI nhé.",
  },
  {
    id: "workbench-final",
    route: null,
    selectors: ['[data-tour="generate-solution"]', '[data-tour="nav-S-04"]'],
    badge: "Bước 6 / 6 · Chốt & Xuất hồ sơ",
    title: "Chat AI -> Chốt & Sinh Sơ đồ 2D + Code .ino",
    body: "Ở tab 3. Chat AI, bạn mô tả chức năng bằng tiếng Việt tự nhiên rồi bấm Chốt & Sinh giải pháp để nhận BOM, sơ đồ nối dây 2D có checklist và code Arduino .ino chuẩn chân.",
    actionHint: "Có thể mở lại hướng dẫn này bất kỳ lúc nào qua nút ? Hướng dẫn ở góc trên!",
  },
];

export function markPendingOnboardingTour(userId) {
  try {
    localStorage.setItem(PENDING_KEY, String(userId ?? "new"));
  } catch {
    // ignore storage errors
  }
}

export function launchOnboardingTour() {
  window.dispatchEvent(new CustomEvent(START_EVENT));
}

function findTargetElement(selectors) {
  for (const sel of selectors) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

export function OnboardingTour({ user }) {
  const go = useNavigate();
  const location = useLocation();
  const isStudent = user?.role === "Sinh viên";

  const [active, setActive] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState(null);
  const [popH, setPopH] = useState(250);

  const popoverRef = useRef(null);
  const step = STEPS[stepIdx] ?? STEPS[0];

  const finishTour = useCallback(() => {
    setActive(false);
    setRect(null);
    if (!user?.id) return;
    try {
      localStorage.removeItem(PENDING_KEY);
      localStorage.setItem(`${DONE_PREFIX}${user.id}`, "1");
    } catch {
      // ignore storage errors
    }
  }, [user?.id]);

  // Auto-trigger ONLY for freshly registered Sinh viên accounts
  useEffect(() => {
    if (!isStudent || !user?.id) return;
    try {
      const pending = localStorage.getItem(PENDING_KEY);
      const done = localStorage.getItem(`${DONE_PREFIX}${user.id}`);
      if (pending && pending === String(user.id) && !done) {
        localStorage.removeItem(PENDING_KEY);
        setStepIdx(0);
        setActive(true);
        if (location.pathname !== "/do-an-cua-toi") go("/do-an-cua-toi");
      }
    } catch {
      // ignore storage errors
    }
  }, [isStudent, user?.id, location.pathname, go]);

  // Allow any button (? Hướng dẫn or S-02 Mẹo nhanh) to replay interactive tour
  useEffect(() => {
    if (!isStudent) return undefined;
    const onStart = () => {
      setStepIdx(0);
      setActive(true);
      go("/do-an-cua-toi");
    };
    window.addEventListener(START_EVENT, onStart);
    return () => window.removeEventListener(START_EVENT, onStart);
  }, [isStudent, go]);

  // Navigate to step's route if needed when advancing/backing
  useEffect(() => {
    if (!active || !step.route) return;
    if (!location.pathname.startsWith(step.route)) {
      go(step.route);
    }
  }, [active, step.route, location.pathname, go]);

  // Track highlighted element geometry & handle click-through advance
  useEffect(() => {
    if (!active) return undefined;

    let cancelled = false;
    let boundEl = null;

    const measure = () => {
      if (cancelled) return false;
      const el = findTargetElement(step.selectors);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
      const ph = popoverRef.current?.getBoundingClientRect().height;
      if (ph && ph > 40) setPopH(Math.round(ph));
      return el;
    };

    if (popoverRef.current) rise(popoverRef.current);

    const onDirectClick = () => {
      if (step.advanceOnClick) {
        setStepIdx((i) => Math.min(STEPS.length - 1, i + 1));
      }
    };

    const ensureTarget = () => {
      const el = findTargetElement(step.selectors);
      if (!el) return false;
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
      requestAnimationFrame(() => measure());
      if (boundEl !== el) {
        if (boundEl) boundEl.removeEventListener("click", onDirectClick, true);
        el.addEventListener("click", onDirectClick, true);
        boundEl = el;
      }
      return true;
    };

    ensureTarget();
    const timer = setInterval(() => {
      if (!ensureTarget()) return;
      measure();
    }, 180);

    const onResizeOrScroll = () => measure();
    const onKey = (e) => {
      if (e.key === "Escape") finishTour();
    };
    window.addEventListener("resize", onResizeOrScroll);
    window.addEventListener("scroll", onResizeOrScroll, true);
    window.addEventListener("keydown", onKey);

    return () => {
      cancelled = true;
      clearInterval(timer);
      if (boundEl) boundEl.removeEventListener("click", onDirectClick, true);
      window.removeEventListener("resize", onResizeOrScroll);
      window.removeEventListener("scroll", onResizeOrScroll, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [active, step, finishTour]);

  if (!active || !isStudent || !rect) return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pad = 8;
  const hx = Math.max(4, Math.round(rect.left - pad));
  const hy = Math.max(4, Math.round(rect.top - pad));
  const hw = Math.max(24, Math.min(vw - hx - 4, Math.round(rect.width + pad * 2)));
  const hh = Math.max(24, Math.min(vh - hy - 4, Math.round(rect.height + pad * 2)));

  // Place coachmark popover cleanly using measured height so it never overlaps target or clips offscreen
  const popW = Math.min(360, vw - 24);
  const spaceBelow = vh - (hy + hh);
  const spaceAbove = hy;
  let px = Math.round(hx);
  if (px + popW > vw - 12) px = vw - popW - 12;
  if (px < 12) px = 12;

  let py = hy + hh + 14;
  let arrowDir = "up";
  if (spaceBelow >= popH + 18) {
    py = hy + hh + 14;
    arrowDir = "up";
  } else if (spaceAbove >= popH + 18) {
    py = hy - popH - 14;
    arrowDir = "down";
  } else if (spaceAbove >= spaceBelow) {
    py = Math.max(8, hy - popH - 14);
    arrowDir = hy - popH >= 4 ? "down" : "none";
  } else {
    py = Math.max(8, Math.min(vh - popH - 8, hy + hh + 14));
    arrowDir = "none";
  }

  const pointerLeft = Math.max(18, Math.min(popW - 38, Math.round(hx + hw / 2 - px - 11)));
  const nudgePopover = () => {
    shake(popoverRef.current);
  };

  return (
    <div className="tour-layer" aria-live="polite">
      {/* 4 dark-blocking edge shields leave the bright spotlight cutout clickable */}
      <div className="tour-shield" aria-hidden="true" style={{ top: 0, left: 0, right: 0, height: `${hy}px` }} onPointerDown={nudgePopover} />
      <div className="tour-shield" aria-hidden="true" style={{ top: `${hy + hh}px`, left: 0, right: 0, bottom: 0 }} onPointerDown={nudgePopover} />
      <div className="tour-shield" aria-hidden="true" style={{ top: `${hy}px`, left: 0, width: `${hx}px`, height: `${hh}px` }} onPointerDown={nudgePopover} />
      <div className="tour-shield" aria-hidden="true" style={{ top: `${hy}px`, left: `${hx + hw}px`, right: 0, height: `${hh}px` }} onPointerDown={nudgePopover} />

      {/* Game-style spotlight hole + glowing animated ring */}
      <div
        className="tour-spotlight"
        aria-hidden="true"
        style={{
          width: `${hw}px`,
          height: `${hh}px`,
          transform: `translate3d(${hx}px, ${hy}px, 0)`,
        }}
      >
        <span className="tour-halo-pulse" />
      </div>

      {/* Floating Coachmark Card */}
      <section
        ref={popoverRef}
        className="tour-popover"
        role="dialog"
        aria-label={step.title}
        style={{
          width: `${popW}px`,
          transform: `translate3d(${px}px, ${py}px, 0)`,
        }}
      >
        {arrowDir === "up" && (
          <svg
            className="tour-arrow tour-arrow-up"
            width="22"
            height="12"
            viewBox="0 0 22 12"
            aria-hidden="true"
            style={{ left: `${pointerLeft}px` }}
          >
            <path d="M1 12 L11 2 L21 12 Z" fill="var(--color-surface)" />
            <path d="M1 12 L11 2 L21 12" fill="none" stroke="#f59e0b" strokeWidth="2.2" strokeLinejoin="round" />
          </svg>
        )}
        {arrowDir === "down" && (
          <svg
            className="tour-arrow tour-arrow-down"
            width="22"
            height="12"
            viewBox="0 0 22 12"
            aria-hidden="true"
            style={{ left: `${pointerLeft}px` }}
          >
            <path d="M1 0 L11 10 L21 0 Z" fill="var(--color-surface)" />
            <path d="M1 0 L11 10 L21 0" fill="none" stroke="#f59e0b" strokeWidth="2.2" strokeLinejoin="round" />
          </svg>
        )}
        <div className="tour-head">
          <span className="tour-badge">{step.badge}</span>
          <button type="button" className="tour-close-x" aria-label="Đóng hướng dẫn" onClick={finishTour}>
            ✕
          </button>
        </div>
        <h3>{step.title}</h3>
        <p>{step.body}</p>
        <div className="tour-hint">
          <span className="tour-dot" aria-hidden="true" />
          <span>{step.actionHint}</span>
        </div>
        <div className="tour-actions">
          <button type="button" className="btn quiet sm" onClick={finishTour}>
            Bỏ qua
          </button>
          <div className="row-actions">
            {stepIdx > 0 && (
              <button type="button" className="btn quiet sm" onClick={() => setStepIdx((i) => Math.max(0, i - 1))}>
                ← Trước
              </button>
            )}
            <button
              type="button"
              className="btn primary sm"
              onClick={() => {
                if (stepIdx >= STEPS.length - 1) finishTour();
                else setStepIdx((i) => i + 1);
              }}
            >
              {stepIdx >= STEPS.length - 1 ? "Hoàn tất ✓" : "Tiếp theo →"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
