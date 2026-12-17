// S-15 Giới thiệu — landing page công khai ở "/" cho khách chưa đăng nhập.
// Ẩn dụ: dây jumper cắm vào breadboard; một sợi dây đỏ tự vẽ dọc trang theo cuộn, đèn LED sáng ở mỗi phần.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ThemeModeToggle } from "../components/ThemeModeToggle.jsx";
import "./landing.css";

const REDUCED = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const FINE_POINTER = typeof window !== "undefined" && window.matchMedia?.("(pointer: fine)").matches;

/** CSS custom property for stagger delays (typed loosely: React has no type for custom properties). @param {number} i @returns {any} */
const v = (i) => ({ "--i": i });

const PARTS = ["ESP32 DevKit", "DHT11", "Servo SG90", "Rơ-le 5V", "LCD 1602 I2C", "RFID RC522", "MQ-2", "HC-SR04", "Blynk", "Supabase"];

const FAULTS = [
  { pin: "GPIO34–39 · ESP32", title: "Chân chỉ đọc", text: "Sáu chân này chỉ nhận tín hiệu vào. Cắm cột bàn phím hay rơ-le vào đó, mạch im lặng." },
  { pin: "D3 · D4 · D8 · ESP8266", title: "Chân khởi động", text: "Kéo sai mức lúc cấp điện là board không chạy chương trình, dù code đúng." },
  { pin: "5V / VIN", title: "Nguồn yếu", text: "Servo, rơ-le, LCD lấy điện từ board: chạy được lúc đầu, rồi yếu dần và tắt." },
  { pin: ".ino ≠ sơ đồ", title: "Code lệch dây", text: "Code khai báo một chân, sơ đồ vẽ một chân khác. Mất cả buổi lab để tìm." },
];

const STEPS = [
  { img: "khai-bao", alt: "Màn Khai báo đồ án: chọn chủ đề, mạch ESP32 và linh kiện sẵn có", title: "Khai báo", text: "Chọn chủ đề mẫu, một mạch vi điều khiển và tick linh kiện trường đã phát. Đồ có sẵn được tính 0 đ." },
  { img: "chat", alt: "Màn Chat AI: bảng phương án chốt bên trái, hội thoại với AI bên phải", title: "Chat với AI", text: "Kể bằng lời thường, ví dụ “trời mưa thì thu sào”. AI ghép thành chức năng, nhóm duyệt từng cái.", note: "Hội thoại minh họa" },
  { img: "so-do", alt: "Sơ đồ nối dây 2D qua breadboard, ghi rõ từng cổng của ESP32", title: "Sơ đồ nối dây", text: "Bộ máy gán chân vẽ sơ đồ breadboard 2D và checklist cắm dây, màu dây theo chuẩn." },
  { img: "bom", alt: "Bảng linh kiện: tách đồ có sẵn và đồ cần mua kèm giá tham khảo", title: "Biết trước tiền mua", text: "Tách đồ đã có với đồ cần mua, kèm giá tham khảo, trước khi ra chợ linh kiện." },
  { img: "code", alt: "Code .ino với hằng chân khớp sơ đồ và cấu hình Blynk", title: "Code .ino nạp được", text: "Code dùng đúng hằng chân trong sơ đồ, kèm cấu hình Blynk hoặc Supabase và hướng dẫn cài." },
];

const STATS = [
  { n: 3, unit: "", label: "dòng board của môn", sub: "Arduino Uno · ESP8266 · ESP32" },
  { n: 5, unit: "", label: "chủ đề mẫu", sub: "Nhà, sào phơi, bãi xe, vườn, thùng rác" },
  { n: 2, unit: "", label: "lần tự sửa code", sub: "Trượt kiểm tra thì dùng code mẫu đã kiểm chứng" },
  { n: 0, unit: " đ", label: "cho đồ nhóm đã có", sub: "Chỉ tính tiền món cần mua thêm" },
];

const GATE = ["Chân trong code khớp sơ đồ", "Virtual Pin khớp hướng dẫn Blynk", "loop() không chặn bằng delay", "Rơ-le nhả khi khởi động"];

/** Text that settles from random glyphs into the real word when it scrolls into view. */
function Decode({ text, className = "" }) {
  return (
    <span className={`lp-decode ${className}`} data-decode={text}>
      {text}
    </span>
  );
}

function Loader({ onDone }) {
  const [phase, setPhase] = useState("charge");
  useEffect(() => {
    const started = performance.now();
    let alive = true;
    const hero = new Image();
    hero.src = "/landing/so-do.jpg";
    const ready = Promise.all([document.fonts?.ready ?? Promise.resolve(), hero.decode?.().catch(() => {}) ?? Promise.resolve()]);
    const cap = new Promise((r) => setTimeout(r, 1800));
    Promise.race([ready, cap]).then(() => {
      const wait = Math.max(0, 900 - (performance.now() - started));
      setTimeout(() => {
        if (!alive) return;
        setPhase("on");
        setTimeout(() => alive && setPhase("out"), 380);
        setTimeout(() => alive && onDone(), 1000);
      }, wait);
    });
    return () => {
      alive = false;
    };
  }, [onDone]);
  return (
    <div className={`lp-loader is-${phase}`} aria-hidden="true">
      <div className="lp-loader-board">
        <span className="lp-loader-label">{phase === "charge" ? "CẤP NGUỒN 5V…" : "ĐÃ LÊN NGUỒN"}</span>
        <span className="lp-loader-rail">
          <i />
        </span>
        <span className="lp-loader-led" />
      </div>
    </div>
  );
}

/** Jumper-plug cursor: a dot, a lagging ring and a short red wire trail. Desktop pointers only. */
function Cursor() {
  const dot = useRef(null);
  const ring = useRef(null);
  const canvas = useRef(null);
  useEffect(() => {
    const c = canvas.current;
    const ctx = c.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const size = () => {
      c.width = innerWidth * dpr;
      c.height = innerHeight * dpr;
    };
    size();
    let x = innerWidth / 2;
    let y = innerHeight / 2;
    let rx = x;
    let ry = y;
    let raf = 0;
    let idle = 0;
    const pts = [];
    const color = () => getComputedStyle(document.querySelector(".lp")).getPropertyValue("--lp-accent").trim() || "#d7263d";
    let wire = color();
    const tick = () => {
      rx += (x - rx) * 0.2;
      ry += (y - ry) * 0.2;
      if (dot.current) dot.current.style.transform = `translate(${x}px, ${y}px)`;
      if (ring.current) ring.current.style.transform = `translate(${rx}px, ${ry}px)`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      if (pts.length > 1) {
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (let i = 1; i < pts.length; i++) {
          ctx.strokeStyle = wire;
          ctx.globalAlpha = (i / pts.length) * 0.55;
          ctx.lineWidth = 1 + (i / pts.length) * 2.5;
          ctx.beginPath();
          ctx.moveTo(pts[i - 1][0], pts[i - 1][1]);
          ctx.lineTo(pts[i][0], pts[i][1]);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      if (idle++ > 6 && pts.length) pts.shift();
      const settled = Math.abs(x - rx) < 0.3 && Math.abs(y - ry) < 0.3 && !pts.length;
      raf = settled ? 0 : requestAnimationFrame(tick);
    };
    const wake = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const move = (e) => {
      x = e.clientX;
      y = e.clientY;
      idle = 0;
      pts.push([x, y]);
      if (pts.length > 16) pts.shift();
      const hot = e.target.closest?.("a, button, [data-cursor]");
      ring.current?.classList.toggle("is-hot", Boolean(hot));
      ring.current?.classList.add("is-live");
      dot.current?.classList.add("is-live");
      wake();
    };
    const theme = new MutationObserver(() => {
      wire = color();
    });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    addEventListener("pointermove", move, { passive: true });
    addEventListener("resize", size);
    return () => {
      cancelAnimationFrame(raf);
      theme.disconnect();
      removeEventListener("pointermove", move);
      removeEventListener("resize", size);
    };
  }, []);
  return (
    <>
      <canvas ref={canvas} className="lp-cursor-trail" />
      <span ref={ring} className="lp-cursor-ring" aria-hidden="true">
        <i />
      </span>
      <span ref={dot} className="lp-cursor-dot" aria-hidden="true" />
    </>
  );
}

/** All scroll-linked motion: reveals, LEDs, the page wire, counters, decoders, marquee skew, active step. */
function useLandingMotion(root, setStep) {
  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const cleanups = [];

    // reveal once
    const reveal = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add("is-in");
          reveal.unobserve(e.target);
          for (const d of e.target.querySelectorAll("[data-decode]")) decode(d);
          for (const n of e.target.querySelectorAll("[data-count]")) count(n);
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    for (const r of el.querySelectorAll("[data-reveal]")) reveal.observe(r);
    cleanups.push(() => reveal.disconnect());

    function decode(node) {
      const final = node.dataset.decode;
      if (REDUCED) return;
      const glyphs = "01#%&*+=<>/GPIO";
      const t0 = performance.now();
      const run = (t) => {
        const p = Math.min(1, (t - t0) / 900);
        node.textContent = [...final].map((ch, i) => (ch === " " || i / final.length < p ? ch : glyphs[(Math.random() * glyphs.length) | 0])).join("");
        if (p < 1) requestAnimationFrame(run);
      };
      requestAnimationFrame(run);
    }

    function count(node) {
      const target = Number(node.dataset.count);
      if (REDUCED || target === 0) return;
      const t0 = performance.now();
      const run = (t) => {
        const p = Math.min(1, (t - t0) / 1200);
        node.textContent = String(Math.round(target * (1 - (1 - p) ** 3)));
        if (p < 1) requestAnimationFrame(run);
      };
      requestAnimationFrame(run);
    }

    // active step in "Cách làm"
    const stepObs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setStep(Number(e.target.getAttribute("data-step")));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    for (const s of el.querySelectorAll("[data-step]")) stepObs.observe(s);
    cleanups.push(() => stepObs.disconnect());

    // the page wire: a path through every section LED, drawn up to 60% of the viewport
    const svg = el.querySelector(".lp-wire");
    const path = svg?.querySelector("path");
    let samples = [];
    let length = 0;
    const leds = [...el.querySelectorAll(".lp-led")];
    const layout = () => {
      if (!svg || !path) return;
      svg.style.height = "0px"; // measure the page without the wire itself
      const box = el.getBoundingClientRect();
      const top = box.top + scrollY;
      svg.setAttribute("viewBox", `0 0 ${box.width} ${el.scrollHeight}`);
      svg.style.height = `${el.scrollHeight}px`;
      const pts = leds.map((l) => {
        const r = l.getBoundingClientRect();
        return [r.left - box.left + r.width / 2, r.top + scrollY - top + r.height / 2];
      });
      if (pts.length < 2) return;
      // the wire runs down a left gutter and plugs into each LED, like a jumper into a breadboard hole
      const G = Math.max(14, Math.min(...pts.map((p) => p[0])) - 34);
      let d = `M ${G} ${pts[0][1] - 70}`;
      for (const [x, y] of pts) {
        d += ` L ${G} ${y - 46} C ${G} ${y - 12}, ${x - 26} ${y}, ${x - 7} ${y}`;
        d += ` C ${x - 26} ${y + 2}, ${G} ${y + 14}, ${G} ${y + 48}`;
      }
      path.setAttribute("d", d);
      length = path.getTotalLength();
      path.style.strokeDasharray = `${length}`;
      samples = [];
      for (let i = 0; i <= 240; i++) {
        const L = (length * i) / 240;
        samples.push([L, path.getPointAtLength(L).y]);
      }
      for (const [i, l] of leds.entries()) l.dataset.y = String(pts[i][1]);
      paint();
    };
    let ticking = false;
    let lastY = scrollY;
    let skew = 0;
    const band = el.querySelector(".lp-marquee");
    const paint = () => {
      ticking = false;
      const top = el.getBoundingClientRect().top + scrollY;
      const reach = scrollY + innerHeight * 0.62 - top;
      if (path && samples.length) {
        let L = 0;
        for (const [len, y] of samples) {
          if (y <= reach) L = len;
          else break;
        }
        path.style.strokeDashoffset = REDUCED ? "0" : String(length - L);
      }
      for (const l of leds) l.classList.toggle("is-on", REDUCED || Number(l.dataset.y) <= reach);
      if (band && !REDUCED) {
        const v = scrollY - lastY;
        skew += (Math.max(-6, Math.min(6, v * 0.25)) - skew) * 0.3;
        band.style.setProperty("--lp-skew", `${skew.toFixed(2)}deg`);
        if (Math.abs(skew) > 0.05) request();
      }
      lastY = scrollY;
    };
    const request = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(paint);
      }
    };
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(el);
    addEventListener("scroll", request, { passive: true });
    cleanups.push(() => {
      ro.disconnect();
      removeEventListener("scroll", request);
    });

    return () => {
      for (const c of cleanups) c();
    };
  }, [root, setStep]);
}

export default function Screen() {
  const root = useRef(null);
  const [step, setStep] = useState(0);
  const [loaded, setLoaded] = useState(() => REDUCED || sessionStorage.getItem("lp_powered") === "1");
  useLandingMotion(root, setStep);

  useEffect(() => {
    document.title = "IOT102 Studio · Từ ý tưởng đến mạch chạy";
  }, []);

  const finishLoader = () => {
    sessionStorage.setItem("lp_powered", "1");
    setLoaded(true);
  };

  return (
    <div ref={root} className={`lp${loaded ? " is-ready" : ""}${FINE_POINTER && !REDUCED ? " has-cursor" : ""}`}>
      {!loaded && <Loader onDone={finishLoader} />}
      {FINE_POINTER && !REDUCED && <Cursor />}
      <svg className="lp-wire" aria-hidden="true" preserveAspectRatio="none">
        <path />
      </svg>

      <header className="lp-nav">
        <Link to="/" className="lp-brand" aria-label="IOT102 Studio, trang giới thiệu">
          <span className="lp-brand-mark" aria-hidden="true">
            <i />
          </span>
          IOT102 Studio
        </Link>
        <nav className="lp-nav-links" aria-label="Các phần của trang">
          <a href="#van-de">Vấn đề</a>
          <a href="#cach-lam">Cách làm</a>
          <a href="#nguyen-tac">Nguyên tắc</a>
        </nav>
        <div className="lp-nav-actions">
          <ThemeModeToggle className="lp-theme" />
          <Link to="/dang-nhap" className="lp-btn ghost sm">
            Đăng nhập
          </Link>
          <Link to="/dang-ky" className="lp-btn sm lp-hide-xs">
            Bắt đầu
          </Link>
        </div>
      </header>

      <main>
        <section className="lp-hero" aria-labelledby="lp-title">
          <span className="lp-rails" aria-hidden="true" />
          <div className="lp-hero-copy">
            <p className="lp-eyebrow">
              <span className="lp-led is-on" /> IOT102 · Đại học FPT · Đồ án tổng kết
            </p>
            <h1 id="lp-title" className="lp-display">
              {["TỪ Ý TƯỞNG", "ĐẾN MẠCH CHẠY", "NGAY LẦN", "CẮM ĐẦU."].map((line, i) => (
                <span key={line} className="lp-line" style={v(i)}>
                  <span className={i === 1 ? "lp-hot" : undefined}>{line}</span>
                </span>
              ))}
            </h1>
            <p className="lp-lead">
              Kể ý tưởng đồ án cho AI. IOT102 Studio trả về sơ đồ nối dây, danh sách linh kiện và code <code>.ino</code> khớp từng chân cắm.
            </p>
            <div className="lp-cta">
              <Link to="/dang-ky" className="lp-btn">
                Bắt đầu đồ án <span className="lp-arrow" aria-hidden="true">→</span>
              </Link>
              <a href="#cach-lam" className="lp-btn ghost">
                Xem cách hoạt động
              </a>
            </div>
            <p className="lp-mono lp-boards">ESP32 · ESP8266 · Arduino Uno · Blynk · Supabase</p>
          </div>
          <figure className="lp-hero-shot">
            <div className="lp-frame">
              <span className="lp-frame-bar" aria-hidden="true">
                <span className="lp-dots" />
                <b>Hồ sơ mạch &amp; Nối dây</b>
              </span>
              <img src="/landing/so-do.jpg" width="799" height="496" alt="Sơ đồ nối dây 2D do IOT102 Studio sinh ra cho mạch ESP32" />
            </div>
            <ul className="lp-pins" aria-label="Một vài chân đã gán trong sơ đồ">
              <li className="lp-pin-a" style={v(0)}>
                <Decode text="MQ-2.AO → GPIO34" />
              </li>
              <li className="lp-pin-b" style={v(1)}>
                <Decode text="DHT11.DATA → GPIO4" />
              </li>
              <li className="lp-pin-c" style={v(2)}>
                <Decode text="SERVO.PWM → GPIO32" />
              </li>
            </ul>
          </figure>
        </section>

        <div className="lp-marquee" aria-hidden="true">
          <div className="lp-marquee-track">
            {[0, 1].map((k) => (
              <span key={k} className="lp-marquee-run">
                {PARTS.map((p, i) => (
                  <span key={p} className={i % 2 ? "lp-outline" : undefined}>
                    {p}
                    <i className="lp-marquee-dot" />
                  </span>
                ))}
              </span>
            ))}
          </div>
        </div>

        <section id="van-de" className="lp-section" aria-labelledby="lp-problem">
          <div className="lp-head" data-reveal>
            <p className="lp-eyebrow">
              <span className="lp-led" /> Vấn đề
            </p>
            <h2 id="lp-problem" className="lp-display lp-h2">
              Mạch không chạy vì <span className="lp-hot">những lỗi rất nhỏ.</span>
            </h2>
            <p className="lp-lead">Đồ án IOT102 hiếm khi hỏng vì ý tưởng. Nó hỏng ở một sợi dây cắm sai, một chân không dùng được, hay một module lấy nhầm nguồn.</p>
          </div>
          <ol className="lp-faults">
            {FAULTS.map((f, i) => (
              <li key={f.title} className="lp-card" data-reveal style={v(i)}>
                <span className="lp-fault-led" aria-hidden="true" />
                <span className="lp-mono lp-pin-tag">
                  <Decode text={f.pin} />
                </span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="cach-lam" className="lp-section lp-how" aria-labelledby="lp-how">
          <div className="lp-head" data-reveal>
            <p className="lp-eyebrow">
              <span className="lp-led" /> Cách làm
            </p>
            <h2 id="lp-how" className="lp-display lp-h2">
              Năm bước, <span className="lp-hot">một bộ hồ sơ.</span>
            </h2>
          </div>
          <div className="lp-how-grid">
            <div className="lp-how-stage" aria-hidden="true">
              <div className="lp-frame">
                <span className="lp-frame-bar">
                  <span className="lp-dots" />
                  <b>{STEPS[step].title}</b>
                </span>
                <div className="lp-stage-shots">
                  {STEPS.map((s, i) => (
                    <img key={s.img} src={`/landing/${s.img}.jpg`} width="800" height="500" alt="" loading="lazy" className={i === step ? "is-on" : undefined} />
                  ))}
                  {STEPS[step].note && <span className="lp-stage-note">{STEPS[step].note}</span>}
                </div>
              </div>
              <span className="lp-stage-count lp-mono">
                0{step + 1} / 0{STEPS.length}
              </span>
            </div>
            <ol className="lp-steps">
              {STEPS.map((s, i) => (
                <li key={s.title} data-step={i} className={`lp-step${i === step ? " is-active" : ""}`}>
                  <span className="lp-step-no lp-mono">0{i + 1}</span>
                  <div>
                    <h3>{s.title}</h3>
                    <p>{s.text}</p>
                    <figure className="lp-step-shot lp-frame">
                      <img src={`/landing/${s.img}.jpg`} width="800" height="500" alt={s.alt} loading="lazy" />
                      {s.note && <figcaption>{s.note}</figcaption>}
                    </figure>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="lp-section lp-stats" aria-label="Con số của IOT102 Studio">
          <span className="lp-led lp-led-inline" aria-hidden="true" />
          <ul>
            {STATS.map((s, i) => (
              <li key={s.label} data-reveal style={v(i)}>
                <strong className="lp-display">
                  <span data-count={s.n}>{s.n}</span>
                  {s.unit && <span className="lp-unit">{s.unit}</span>}
                </strong>
                <span className="lp-stat-label">{s.label}</span>
                <small>{s.sub}</small>
              </li>
            ))}
          </ul>
        </section>

        <section id="nguyen-tac" className="lp-section lp-dark" aria-labelledby="lp-rule">
          <div className="lp-head" data-reveal>
            <p className="lp-eyebrow">
              <span className="lp-led" /> Nguyên tắc
            </p>
            <h2 id="lp-rule" className="lp-display lp-h2">
              Máy chọn chân. AI giải thích. <span className="lp-hot">Nhóm bạn chốt.</span>
            </h2>
          </div>
          <div className="lp-trio">
            <article className="lp-card" data-reveal style={v(0)}>
              <span className="lp-mono lp-pin-tag">BỘ MÁY QUY TẮC · TẤT ĐỊNH</span>
              <h3>Gán chân, kiểm nguồn, tính tiền</h3>
              <p>Cùng một khai báo luôn ra cùng một sơ đồ. Mỗi board có test riêng cho chân boot, chân chỉ đọc và nguồn 5V.</p>
            </article>
            <article className="lp-card" data-reveal style={v(1)}>
              <span className="lp-mono lp-pin-tag">AI · GEMINI</span>
              <h3>Hiểu ý tưởng, viết code, giải thích lỗi</h3>
              <p>Trò chuyện bằng tiếng Việt. AI không được tự thêm linh kiện ngoài kho hay tự gán chân khác sơ đồ.</p>
            </article>
            <article className="lp-card" data-reveal style={v(2)}>
              <span className="lp-mono lp-pin-tag">NHÓM BẠN · QUYẾT ĐỊNH</span>
              <h3>Duyệt từng chức năng</h3>
              <p>Chỉ chức năng đã chốt mới được đưa vào hồ sơ. Mỗi đồ án có 5 lần sinh để thử phương án khác.</p>
            </article>
          </div>
          <div className="lp-gate" data-reveal>
            <div className="lp-gate-node">
              <span className="lp-mono">AI viết</span>
              <b>code .ino</b>
            </div>
            <span className="lp-gate-wire" aria-hidden="true" />
            <div className="lp-gate-node lp-gate-check">
              <span className="lp-mono">Cổng kiểm tra</span>
              <ul>
                {GATE.map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </div>
            <span className="lp-gate-wire" aria-hidden="true" />
            <div className="lp-gate-node">
              <span className="lp-mono">Đạt → hồ sơ</span>
              <b>Trượt 2 lần → code mẫu</b>
            </div>
          </div>
        </section>

        <section className="lp-section lp-power" aria-labelledby="lp-power">
          <div className="lp-head" data-reveal>
            <p className="lp-eyebrow">
              <span className="lp-led" /> An toàn điện
            </p>
            <h2 id="lp-power" className="lp-display lp-h2">
              Module 5V luôn có <span className="lp-hot">nguồn riêng.</span>
            </h2>
            <p className="lp-lead">Servo, rơ-le, LCD không lấy điện từ chân VIN của board. Studio tự thêm nguồn phụ 5V-2A vào danh sách mua và nhắc nối chung GND.</p>
          </div>
          <svg className="lp-power-svg" viewBox="0 0 720 260" role="img" aria-label="Nguồn phụ 5V-2A cấp cho Servo, Rơ-le và LCD; dây GND nối chung với ESP32" data-reveal>
            <rect x="20" y="90" width="150" height="80" rx="10" className="lp-ps-box" />
            <text x="95" y="126" className="lp-ps-t">NGUỒN PHỤ</text>
            <text x="95" y="148" className="lp-ps-s">5V · 2A</text>
            <rect x="550" y="96" width="150" height="68" rx="10" className="lp-ps-box lp-ps-mcu" />
            <text x="625" y="126" className="lp-ps-t">ESP32</text>
            <text x="625" y="146" className="lp-ps-s">3V3 logic</text>
            {[
              { name: "Servo", y: 40 },
              { name: "Rơ-le", y: 120 },
              { name: "LCD", y: 200 },
            ].map(({ name, y }) => (
              <g key={name}>
                <rect x="330" y={y - 18} width="110" height="36" rx="8" className="lp-ps-box" />
                <text x="385" y={y + 5} className="lp-ps-m">
                  {name}
                </text>
                <path d={`M170 115 C 250 115, 250 ${y - 6}, 330 ${y - 6}`} className="lp-ps-v" pathLength="1" />
                <path d={`M170 145 C 260 145, 260 ${y + 8}, 330 ${y + 8}`} className="lp-ps-g" pathLength="1" />
              </g>
            ))}
            <path d="M170 150 C 360 250, 470 250, 550 150" className="lp-ps-g lp-ps-common" pathLength="1" />
            <text x="360" y="252" className="lp-ps-s">GND chung</text>
          </svg>
        </section>

        <section className="lp-final" aria-labelledby="lp-final">
          <span className="lp-led lp-led-inline" aria-hidden="true" />
          <h2 id="lp-final" className="lp-display" data-reveal>
            Cắm sợi dây <span className="lp-hot">đầu tiên.</span>
          </h2>
          <p className="lp-lead" data-reveal>
            Tạo tài khoản, khai báo MSSV và bắt đầu đồ án trong vài phút.
          </p>
          <div className="lp-cta" data-reveal>
            <Link to="/dang-ky" className="lp-btn">
              Tạo tài khoản sinh viên <span className="lp-arrow" aria-hidden="true">→</span>
            </Link>
            <Link to="/dang-nhap" className="lp-btn ghost">
              Đăng nhập
            </Link>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <span>IOT102 Studio · Đồ án môn IOT102, Đại học FPT</span>
        <span className="lp-mono">ESP32 · ESP8266 · UNO</span>
      </footer>
    </div>
  );
}
