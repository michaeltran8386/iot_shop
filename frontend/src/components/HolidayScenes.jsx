// Illustrated banner scenes and the ambient layer that drifts behind the banner copy.
// Every moving part is its own <g className="hm-..."> group; the motion itself lives in themes.css so that
// prefers-reduced-motion and the "Tắt hiệu ứng" switch leave a complete still picture.
import { BAT, BLOSSOM_PETAL, FIVE, pineSnow, pineTier, starPath, useSvgIds } from "./holidayArt.js";

/** @typedef {{ id: (name: string) => string, url: (name: string) => string }} Ids */

const cssVars = (/** @type {Record<string, string | number>} */ vars) => /** @type {any} */ (vars);

/** Colours spread evenly along a gradient. */
const evenly = (/** @type {string[]} */ colors) => colors.map((color, i) => ({ color, at: i / (colors.length - 1) }));

/** @param {{ id: string, stops: string[], x2?: string, y2?: string }} props */
function Lin({ id, stops, x2 = "0", y2 = "1" }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2={x2} y2={y2}>
      {evenly(stops).map((s) => (
        <stop key={s.at} offset={s.at} stopColor={s.color} />
      ))}
    </linearGradient>
  );
}

/** @param {{ id: string, stops: string[], cx?: string, cy?: string, r?: string }} props */
function Rad({ id, stops, cx = "36%", cy = "30%", r = "75%" }) {
  return (
    <radialGradient id={id} cx={cx} cy={cy} r={r}>
      {evenly(stops).map((s) => (
        <stop key={s.at} offset={s.at} stopColor={s.color} />
      ))}
    </radialGradient>
  );
}

/** Soft light that fades to nothing. @param {{ id: string, color: string, peak?: number }} props */
function Glow({ id, color, peak = 0.7 }) {
  return (
    <radialGradient id={id}>
      <stop offset="0" stopColor={color} stopOpacity={peak} />
      <stop offset="0.45" stopColor={color} stopOpacity={peak * 0.35} />
      <stop offset="1" stopColor={color} stopOpacity="0" />
    </radialGradient>
  );
}

const BURST = Array.from({ length: 12 }, (_, i) => i * 30);

/** @param {{ x: number, y: number, r: number, color: string, tip: string, delay: number }} props */
function Firework({ x, y, r, color, tip, delay }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="hm-burst" style={cssVars({ "--d": delay })}>
        {BURST.map((a, i) => {
          const len = i % 2 ? r * 0.72 : r;
          return (
            <g key={a} transform={`rotate(${a})`}>
              <path d={`M0 ${-r * 0.26}L0.9 ${-len * 0.9}L0 ${-len}L-0.9 ${-len * 0.9}Z`} fill={color} />
              <circle cy={-len - 1.4} r={i % 2 ? 0.9 : 1.4} fill={tip} />
            </g>
          );
        })}
        <circle r="1.6" fill={tip} />
      </g>
    </g>
  );
}

/** @param {{ x: number, y: number, s: number, r?: number, fill: string }} props */
function Blossom({ x, y, s, r = 0, fill }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
      {FIVE.map((a) => (
        <path key={a} d={BLOSSOM_PETAL} transform={`rotate(${a})`} fill={fill} stroke="#c98208" strokeWidth="0.35" />
      ))}
      {FIVE.map((a) => (
        <g key={a} transform={`rotate(${a + 36})`}>
          <path d="M0 0L-0.7-3.4M0 0L0.8-3.8" stroke="#b45309" strokeWidth="0.4" />
          <circle cx="-0.7" cy="-3.6" r="0.55" fill="#b91c1c" />
          <circle cx="0.8" cy="-4" r="0.55" fill="#b91c1c" />
        </g>
      ))}
      <circle r="1.2" fill="#c81e1e" />
    </g>
  );
}

/** Ribbed silk lantern hanging from (x, 0). @param {{ g: Ids, x: number, y: number, rx: number, ry: number, delay: number }} props */
function SilkLantern({ g, x, y, rx, ry, delay }) {
  return (
    <g className="hm-sway" style={cssVars({ "--d": delay })}>
      <path d={`M${x} 0V${y - ry}`} stroke="#fcd34d" strokeWidth="1.2" />
      <circle className="hm-glow" cx={x} cy={y} r={rx * 2} fill={g.url("lglow")} style={cssVars({ "--d": delay })} />
      <ellipse cx={x} cy={y} rx={rx} ry={ry} fill={g.url("silk")} />
      {[0.72, 0.38].map((k) => (
        <ellipse key={k} cx={x} cy={y} rx={rx * k} ry={ry} fill="none" stroke="#fca5a5" strokeOpacity="0.55" strokeWidth="0.7" />
      ))}
      <path d={`M${x} ${y - ry}V${y + ry}`} stroke="#fca5a5" strokeOpacity="0.5" strokeWidth="0.7" />
      <path d={starPath(x, y, rx * 0.42, rx * 0.17)} fill="#fcd34d" opacity="0.9" />
      <rect x={x - rx * 0.5} y={y - ry - 2.4} width={rx} height="4.4" rx="1.4" fill={g.url("gold")} />
      <rect x={x - rx * 0.5} y={y + ry - 2} width={rx} height="4.4" rx="1.4" fill={g.url("gold")} />
      <path
        d={`M${x} ${y + ry + 2}v5M${x - 2.4} ${y + ry + 8}v9M${x} ${y + ry + 8}v12M${x + 2.4} ${y + ry + 8}v9`}
        stroke="#f6b93b"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <circle cx={x} cy={y + ry + 7} r="2.3" fill="#fbbf24" />
    </g>
  );
}

/** @param {{ x: number, y: number, s: number, fill: string }} props */
function Cloud({ x, y, s, fill }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M4 16C-3 16-2 7 5 7.4C6 1 16-1 19.6 4.6C24 0.6 32 3 31.6 9C37.6 8.6 38.4 16 32.4 16Z"
      fill={fill}
    />
  );
}

/** @param {{ g: Ids, x: number, y: number, s: number }} props */
function Pumpkin({ g, x, y, s }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cy="24" rx="33" ry="4.5" fill="#0b0418" opacity="0.5" />
      <path d="M-4-20C-2.6-26-4-31-9-34.6L.6-38C5-33 4.6-26 5-20Z" fill={g.url("stem")} />
      <path d="M2-31C10-37 17-33 16.4-28.4C16-25.4 12.4-26.4 13.4-28.8" fill="none" stroke="#6b9a3c" strokeWidth="1.5" strokeLinecap="round" />
      {[
        { cx: -21, rx: 13, ry: 19 },
        { cx: 21, rx: 13, ry: 19 },
        { cx: -11.5, rx: 13, ry: 22 },
        { cx: 11.5, rx: 13, ry: 22 },
        { cx: 0, rx: 11.5, ry: 23 },
      ].map((l) => (
        <ellipse key={l.cx} cx={l.cx} cy="1" rx={l.rx} ry={l.ry} fill={g.url("pump")} />
      ))}
      <path
        d="M-19-2L-10.4-12.4L-5-1.6ZM19-2L10.4-12.4L5-1.6ZM-2.8 3.6L0-1L2.8 3.6ZM-22 6.4C-8 11.6 8 11.6 22 6.4C19.6 13.6 15.4 17.6 10.6 19.4L8.6 14.6L4 20.6H-1.4L-3.6 15.4L-8.4 19.8C-14.6 17.8-19.8 13.6-22 6.4Z"
        fill="#5b1c02"
        transform="translate(-0.9 -0.9)"
      />
      <path
        className="hm-flicker"
        d="M-19-2L-10.4-12.4L-5-1.6ZM19-2L10.4-12.4L5-1.6ZM-2.8 3.6L0-1L2.8 3.6ZM-22 6.4C-8 11.6 8 11.6 22 6.4C19.6 13.6 15.4 17.6 10.6 19.4L8.6 14.6L4 20.6H-1.4L-3.6 15.4L-8.4 19.8C-14.6 17.8-19.8 13.6-22 6.4Z"
        fill={g.url("flame")}
      />
    </g>
  );
}

/** @param {{ g: Ids, x: number, y: number, s: number, fill: string }} props */
function Rose({ g, x, y, s, fill }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <circle r="8" fill={g.url(fill)} />
      <path d="M-8 0C-7 5-3 8 1 7.8C-3 6-5 3-4.6-1C-6-1.4-7.4-1-8 0ZM8-1C8 4 5 7.4 1 7.8C4 5 5.4 2 4.6-2C6-2.4 7.4-2 8-1Z" fill="#000000" opacity="0.14" />
      <path
        d="M-4.6-1C-4-5 2-6.4 4.4-3C6.4 1 2.6 5.4-1 4.2C-3.6 3-3-.8-.4-1.4C1.8-1.6 2.6.8 1 1.8"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.55"
        strokeWidth="1"
        strokeLinecap="round"
      />
    </g>
  );
}

const PALM_FRONDS = [
  { a: -168, s: 1 },
  { a: -140, s: 0.95 },
  { a: -108, s: 0.8 },
  { a: -72, s: 0.82 },
  { a: -40, s: 0.98 },
  { a: -8, s: 1.02 },
  { a: 24, s: 0.8 },
  { a: 156, s: 0.8 },
];

/** @type {Record<string, (g: Ids) => import("react").ReactNode>} */
const SCENES = {
  christmas: (g) => (
    <>
      <defs>
        <Glow id={g.id("warm")} color="#fde68a" peak={0.5} />
        <Glow id={g.id("sglow")} color="#fff3a8" peak={0.95} />
        <Lin id={g.id("pine")} x2="1" y2="0.25" stops={["#4cc479", "#1f8a47", "#0b4526"]} />
        <Lin id={g.id("far")} stops={["#2c6b4a", "#1c4a35"]} />
        <Lin id={g.id("trunk")} x2="1" y2="0" stops={["#a8693a", "#4f2a12"]} />
        <Lin id={g.id("ground")} stops={["#ffffff", "#dcebf5", "#a9c6da"]} />
        <Rad id={g.id("snow")} cx="34%" cy="26%" r="82%" stops={["#ffffff", "#f3f9fd", "#c3d6e6", "#93b0c8"]} />
        <Rad id={g.id("red")} stops={["#fecaca", "#ef4444", "#991b1b"]} />
        <Rad id={g.id("gold")} stops={["#fffbd6", "#facc15", "#a16207"]} />
        <Rad id={g.id("blue")} stops={["#dbeafe", "#3b82f6", "#1e3a8a"]} />
        <Lin id={g.id("felt")} x2="1" y2="0.5" stops={["#f87171", "#d41f1f", "#8f1414"]} />
        <Lin id={g.id("boxr")} x2="1" y2="0.4" stops={["#ef4444", "#a51414"]} />
        <Lin id={g.id("boxb")} x2="1" y2="0.4" stops={["#60a5fa", "#1d4ed8"]} />
        <Lin id={g.id("rib")} x2="1" y2="0" stops={["#fef08a", "#eab308"]} />
      </defs>
      <ellipse className="hm-glow" cx="156" cy="70" rx="80" ry="68" fill={g.url("warm")} />
      {[
        { x: 28, w: 13, t: 74 },
        { x: 106, w: 12, t: 78 },
        { x: 219, w: 14, t: 70 },
      ].map((p) => (
        <g key={p.x} opacity="0.85">
          <path d={pineTier(p.x, p.t + 16, p.w, 122)} fill={g.url("far")} />
          <path d={pineTier(p.x, p.t, p.w * 0.74, 104)} fill={g.url("far")} />
        </g>
      ))}
      <path d="M2 128C40 108 82 112 122 116S206 108 238 126C222 138 24 140 2 128Z" fill={g.url("ground")} />
      <ellipse cx="156" cy="121" rx="38" ry="4.5" fill="#6d8fa8" opacity="0.45" />
      <g>
        <rect x="150" y="104" width="12" height="17" rx="2" fill={g.url("trunk")} />
        <path d={pineTier(156, 66, 42, 108, 7)} fill={g.url("pine")} />
        <path d={pineSnow(156, 42, 108, 7)} fill="none" stroke="#f4fbff" strokeWidth="2.6" strokeLinecap="round" />
        <path d={pineTier(156, 46, 34, 84, 6)} fill={g.url("pine")} />
        <path d={pineSnow(156, 34, 84, 6)} fill="none" stroke="#f4fbff" strokeWidth="2.4" strokeLinecap="round" />
        <path d={pineTier(156, 28, 26, 62)} fill={g.url("pine")} />
        <path d={pineSnow(156, 26, 62)} fill="none" stroke="#f4fbff" strokeWidth="2.2" strokeLinecap="round" />
        <path d={pineTier(156, 15, 16, 41, 4)} fill={g.url("pine")} />
        <path d={pineSnow(156, 16, 41, 4)} fill="none" stroke="#f4fbff" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M146 37Q158 45 168 37M138 58Q156 69 176 57M130 79Q156 93 184 78M124 101Q156 116 190 100" fill="none" stroke="#fcd34d" strokeWidth="1.1" />
        {[
          { x: 151, y: 34, f: "red" },
          { x: 163, y: 49, f: "blue" },
          { x: 146, y: 56, f: "gold" },
          { x: 172, y: 70, f: "red" },
          { x: 152, y: 75, f: "blue" },
          { x: 137, y: 74, f: "red" },
          { x: 182, y: 93, f: "gold" },
          { x: 162, y: 97, f: "red" },
          { x: 143, y: 95, f: "gold" },
          { x: 128, y: 100, f: "blue" },
        ].map((o) => (
          <circle key={`${o.x}-${o.y}`} cx={o.x} cy={o.y} r="3.3" fill={g.url(o.f)} />
        ))}
        {[
          { x: 158, y: 42, d: 0 },
          { x: 148, y: 63, d: 2 },
          { x: 168, y: 61, d: 4 },
          { x: 142, y: 85, d: 1 },
          { x: 172, y: 83, d: 3 },
          { x: 152, y: 107, d: 5 },
          { x: 174, y: 105, d: 2 },
        ].map((l) => (
          <g key={`${l.x}-${l.y}`} className="hm-twinkle" style={cssVars({ "--d": l.d })}>
            <circle cx={l.x} cy={l.y} r="4.6" fill={g.url("sglow")} />
            <circle cx={l.x} cy={l.y} r="1.2" fill="#ffffff" />
          </g>
        ))}
        <circle className="hm-twinkle" cx="156" cy="14" r="17" fill={g.url("sglow")} />
        <path d={starPath(156, 14, 8.6, 3.7)} fill={g.url("gold")} />
      </g>
      <g>
        <ellipse cx="72" cy="124" rx="27" ry="4" fill="#6d8fa8" opacity="0.45" />
        <circle cx="72" cy="102" r="22" fill={g.url("snow")} />
        <path d="M53 90L36 80M41 83L37 87M43 84L41 78" stroke="#5b3214" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        <g className="hm-wave">
          <path d="M91 90L108 74M102 80L108 81M103 79L102 72" stroke="#5b3214" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        </g>
        {[96, 104, 112].map((y) => (
          <circle key={y} cx="73" cy={y} r="1.9" fill="#1f2937" />
        ))}
        <g className="hm-nod">
          <circle cx="72" cy="68" r="15.5" fill={g.url("snow")} />
          <ellipse cx="63.4" cy="72" rx="2.8" ry="1.8" fill="#fda4af" opacity="0.7" />
          <ellipse cx="81.4" cy="72" rx="2.8" ry="1.8" fill="#fda4af" opacity="0.7" />
          <circle cx="66.6" cy="65.6" r="2" fill="#111827" />
          <circle cx="77.4" cy="65.6" r="2" fill="#111827" />
          <circle cx="66" cy="65" r="0.6" fill="#ffffff" />
          <circle cx="76.8" cy="65" r="0.6" fill="#ffffff" />
          <path d="M71.4 67.6C76 67.4 81 69 86 71.6C81 72.2 75.6 72.6 71.6 71.4Z" fill="#f97316" />
          <path d="M66 74.6Q71.6 79 77.4 75" fill="none" stroke="#1f2937" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M57 58C57 44 66 36 76 38C84 40 89 45 91 51C87 49 84 49 82 51C84 53 86 55 87 58Z" fill={g.url("felt")} />
          {[58, 64, 70, 76, 82, 87].map((x) => (
            <circle key={x} cx={x} cy="57.4" r="4" fill={g.url("snow")} />
          ))}
          <circle cx="91.6" cy="52.6" r="4.2" fill={g.url("snow")} />
        </g>
        <path d="M57 80Q72 90 87 80L88 86Q72 95 56 86Z" fill={g.url("felt")} />
        <path d="M78 86L88 105L80 108L73 89Z" fill="#b01717" />
        <path d="M81 107.6L80 111M84 106.6L84.6 110M87 105.2L88.4 108" stroke="#f87171" strokeWidth="1.1" strokeLinecap="round" />
      </g>
      <g>
        <rect x="180" y="106" width="26" height="21" rx="1.6" fill={g.url("boxr")} />
        <rect x="190.4" y="104" width="5.2" height="23" fill={g.url("rib")} />
        <rect x="178.4" y="102" width="29.2" height="6" rx="1.4" fill="#f05252" />
        <rect x="190.4" y="102" width="5.2" height="6" fill="#fef08a" />
        <path d="M193 102C186 101 184 94 188 93C191 92.4 193 97 193 102C193 97 195 92.4 198 93C202 94 200 101 193 102Z" fill="none" stroke="#fde047" strokeWidth="2" />
        <rect x="208" y="113" width="18" height="14" rx="1.4" fill={g.url("boxb")} />
        <rect x="215" y="112" width="4" height="15" fill="#e0f2fe" />
        <rect x="206.8" y="110" width="20.4" height="4.6" rx="1.2" fill="#7cb5fb" />
        <path d="M217 110C212 109 211 104 214 103.4C216 103 217 106 217 110C217 106 218 103 220 103.4C223 104 222 109 217 110Z" fill="none" stroke="#e0f2fe" strokeWidth="1.5" />
      </g>
    </>
  ),

  tet: (g) => (
    <>
      <defs>
        <Glow id={g.id("lglow")} color="#ffb45c" peak={0.55} />
        <Rad id={g.id("silk")} cx="42%" cy="45%" r="62%" stops={["#ffb37a", "#f04b32", "#c21b1b", "#7f0f0f"]} />
        <Lin id={g.id("gold")} x2="1" y2="0" stops={["#a16207", "#fde68a", "#f59e0b", "#92400e"]} />
        <Lin id={g.id("bark")} stops={["#a56b3f", "#5b3016", "#371a0a"]} />
        <radialGradient id={g.id("mai")} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="10">
          <stop offset="0.1" stopColor="#ec8f06" />
          <stop offset="0.5" stopColor="#fcc21f" />
          <stop offset="1" stopColor="#fff29a" />
        </radialGradient>
        <Lin id={g.id("leaf")} x2="1" y2="0.6" stops={["#5fae52", "#2f7d37", "#164a22"]} />
        <Lin id={g.id("env")} x2="1" y2="0.5" stops={["#f75555", "#d31c1c", "#971111"]} />
        <Lin id={g.id("plate")} stops={["#fef3c7", "#d99a1c", "#8a5207"]} />
      </defs>
      <Firework x={40} y={30} r={20} color="#fcd34d" tip="#fff7c2" delay={0} />
      <Firework x={112} y={20} r={14} color="#fb923c" tip="#ffe1b3" delay={5} />
      <g className="hm-branch">
        <path
          d="M4 126C34 108 58 92 84 76C110 60 134 52 162 48C170 47 174 45 178 42C174 50 168 53 162 54C138 58 114 67 92 81C66 98 44 116 18 134Z"
          fill={g.url("bark")}
        />
        <path d="M82 78C92 62 100 48 118 36C108 50 100 64 94 80ZM54 98C54 84 48 72 38 62C52 70 62 82 64 94ZM128 60C138 66 148 74 152 84C142 76 132 70 122 66Z" fill={g.url("bark")} />
        {[
          { x: 104, y: 72, a: 30 },
          { x: 70, y: 100, a: 60 },
          { x: 148, y: 60, a: 20 },
          { x: 58, y: 80, a: -60 },
          { x: 112, y: 40, a: -30 },
        ].map((l) => (
          <path key={l.x} d="M0 0C3-4 9-4 13 0C9 3.4 3 3.4 0 0Z" transform={`translate(${l.x} ${l.y}) rotate(${l.a})`} fill={g.url("leaf")} />
        ))}
        {[
          { x: 168, y: 42, s: 0.95, r: 10 },
          { x: 142, y: 52, s: 1.2, r: 40 },
          { x: 118, y: 36, s: 1.25, r: 0 },
          { x: 98, y: 58, s: 1.05, r: 22 },
          { x: 84, y: 82, s: 1.2, r: 50 },
          { x: 40, y: 63, s: 1.1, r: 14 },
          { x: 57, y: 88, s: 0.95, r: 60 },
          { x: 38, y: 108, s: 1.15, r: 30 },
          { x: 151, y: 83, s: 0.85, r: 5 },
        ].map((b) => (
          <Blossom key={`${b.x}-${b.y}`} {...b} fill={g.url("mai")} />
        ))}
        {[
          { x: 128, y: 50 },
          { x: 72, y: 80 },
          { x: 178, y: 40 },
          { x: 108, y: 48 },
          { x: 46, y: 76 },
        ].map((b) => (
          <g key={b.x}>
            <circle cx={b.x} cy={b.y} r="2.7" fill="#fcd34d" />
            <path d={`M${b.x - 2.6} ${b.y + 0.4}Q${b.x} ${b.y + 4.4} ${b.x + 2.6} ${b.y + 0.4}`} fill="#3f8f46" />
          </g>
        ))}
      </g>
      <SilkLantern g={g} x={204} y={44} rx={21} ry={23} delay={0} />
      <g>
        <ellipse cx="132" cy="133" rx="56" ry="5.4" fill="#2a0505" opacity="0.45" />
        <path d="M84 126H180C176 134 164 136 132 136S88 134 84 126Z" fill={g.url("plate")} />
        <path d="M94 98L128 94L134 122L99 128Z" fill="#164a22" />
        <rect x="93" y="93" width="37" height="34" rx="4" fill={g.url("leaf")} />
        <path d="M97 95L113 125M104 94L122 126M117 94L128 114M94 106L104 126" stroke="#8fce7d" strokeOpacity="0.45" strokeWidth="0.7" />
        <path d="M105.4 93V127M117.6 93V127M93 104.4H130M93 115.6H130" stroke="#f3e2a4" strokeWidth="2" />
        <path d="M105.4 93V127M117.6 93V127M93 104.4H130M93 115.6H130" stroke="#b9974a" strokeWidth="0.5" transform="translate(0.9 0.9)" />
        <g transform="rotate(9 152 112)">
          <rect x="141" y="93" width="23" height="34" rx="2" fill={g.url("env")} />
          <path d="M141 95C141 93.8 142 93 143 93H162C163 93 164 93.8 164 95L152.5 104Z" fill="#fb7474" />
          <circle cx="152.5" cy="111" r="6.2" fill={g.url("gold")} />
          <path d={starPath(152.5, 111, 4.2, 1.7)} fill="#c21b1b" />
          <path d="M144 123H161" stroke="#fcd34d" strokeWidth="1" />
        </g>
      </g>
    </>
  ),

  halloween: (g) => (
    <>
      <defs>
        <Glow id={g.id("halo")} color="#ffd98a" peak={0.6} />
        <Glow id={g.id("fire")} color="#ff9a3c" peak={0.75} />
        <Rad id={g.id("moon")} stops={["#fffbe0", "#ffe9a3", "#e9b955"]} />
        <Lin id={g.id("hill")} stops={["#3b1a6e", "#160730"]} />
        <Lin id={g.id("house")} x2="1" y2="0" stops={["#2b1354", "#12052a"]} />
        <Lin id={g.id("ghost")} x2="1" y2="0.6" stops={["#ffffff", "#e8e4fb", "#a79fdc"]} />
        <Rad id={g.id("pump")} cx="42%" cy="20%" r="88%" stops={["#ffb765", "#f5791a", "#a93806"]} />
        <Rad id={g.id("flame")} cx="50%" cy="65%" stops={["#fffcd8", "#ffd84a", "#ff9d1c"]} />
        <Lin id={g.id("stem")} x2="1" y2="0" stops={["#9cbf5e", "#4d6b22"]} />
        <Lin id={g.id("fog")} x2="1" y2="0" stops={["#c4b5fd00", "#c4b5fd", "#c4b5fd00"]} />
      </defs>
      <circle className="hm-glow" cx="164" cy="44" r="62" fill={g.url("halo")} />
      <circle cx="164" cy="44" r="30" fill={g.url("moon")} />
      <g fill="#d9a441" opacity="0.35">
        <circle cx="154" cy="36" r="6" />
        <circle cx="174" cy="52" r="7.6" />
        <circle cx="172" cy="30" r="3.4" />
        <circle cx="156" cy="56" r="3.6" />
      </g>
      <path d="M2 128C40 104 84 106 122 110S208 100 238 124C222 140 20 140 2 128Z" fill={g.url("hill")} />
      <g>
        <path d="M184 112V74H180L195 56L202 64V46H199L208 32L217 46H214V74H229L225 80V112Z" fill={g.url("house")} />
        <path d="M208 32V25" stroke="#12052a" strokeWidth="1.4" />
        <path className="hm-flicker" d="M205 52H211V60H205ZM190 80H197V89H190ZM214 84H221V93H214Z" fill={g.url("flame")} />
        <path d="M208 52V60M205 56H211M193.5 80V89M190 84.5H197M217.5 84V93M214 88.5H221" stroke="#12052a" strokeWidth="1" />
        <path d="M201 112V98C201 93 209 93 209 98V112Z" fill="#0b0320" />
      </g>
      <path
        d="M22 122C25 104 23 88 14 70M23 98C30 88 37 84 42 72M20 84C14 80 8 80 3 74M36 82C38 78 38 74 36 68M17 77C20 70 20 64 18 58"
        fill="none"
        stroke="#1c0a3a"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      {[
        { x: 60, y: 24, s: 1.15, d: 0 },
        { x: 112, y: 16, s: 0.85, d: 2 },
        { x: 140, y: 48, s: 0.95, d: 4 },
        { x: 92, y: 42, s: 0.6, d: 1 },
      ].map((b) => (
        <g key={b.x} transform={`translate(${b.x} ${b.y}) scale(${b.s})`}>
          <g className="hm-hover" style={cssVars({ "--d": b.d })}>
            <path className="hm-flap" d={BAT} fill="#130626" stroke="#a78bfa" strokeOpacity="0.55" strokeWidth="0.5" style={cssVars({ "--d": b.d })} />
          </g>
        </g>
      ))}
      <g className="hm-float">
        <path
          d="M52 113C48 118 43 116 42 111C38 95 40 64 63 62C87 60 90 84 88 108C88 115 83 118 79 112C76 118 70 119 67 113C63 119 57 119 52 113Z"
          fill={g.url("ghost")}
        />
        <path d="M43 88C36 88 32 84 32 79C38 80 42 78 45 76ZM87 86C94 85 97 80 96 75C91 77 88 76 85 74Z" fill="#ddd7f8" />
        <ellipse cx="57.6" cy="80" rx="3.4" ry="4.6" fill="#1b0d38" />
        <ellipse cx="71.4" cy="80" rx="3.4" ry="4.6" fill="#1b0d38" />
        <circle cx="56.6" cy="78.4" r="1.2" fill="#ffffff" />
        <circle cx="70.4" cy="78.4" r="1.2" fill="#ffffff" />
        <path d="M60 88.6C62 86.6 67 86.6 69 88.6C69 94 60 94 60 88.6Z" fill="#1b0d38" />
        <ellipse cx="51.6" cy="87" rx="3" ry="1.8" fill="#f9a8d4" opacity="0.8" />
        <ellipse cx="77.4" cy="87" rx="3" ry="1.8" fill="#f9a8d4" opacity="0.8" />
      </g>
      <ellipse className="hm-glow" cx="136" cy="112" rx="56" ry="30" fill={g.url("fire")} />
      <Pumpkin g={g} x={138} y={104} s={0.98} />
      <Pumpkin g={g} x={101} y={120} s={0.46} />
      <ellipse className="hm-drift" cx="110" cy="130" rx="92" ry="5" fill={g.url("fog")} opacity="0.35" />
    </>
  ),

  mid_autumn: (g) => (
    <>
      <defs>
        <Glow id={g.id("halo")} color="#ffe9a3" peak={0.65} />
        <Glow id={g.id("lamp")} color="#ff8a5c" peak={0.6} />
        <Rad id={g.id("moon")} cx="38%" cy="32%" r="78%" stops={["#fffdea", "#ffefb0", "#f3c75c"]} />
        <Lin id={g.id("cloud")} stops={["#ffffff", "#b9c1f2"]} />
        <Lin id={g.id("f1")} x2="1" stops={["#ff8f8f", "#e02a2a"]} />
        <Lin id={g.id("f2")} x2="1" stops={["#e02a2a", "#9d1212"]} />
        <Lin id={g.id("bamboo")} x2="1" stops={["#fde68a", "#c9861a"]} />
        <Rad id={g.id("fur")} cx="38%" cy="25%" r="85%" stops={["#ffffff", "#f5f0ee", "#c6bcc9"]} />
        <Rad id={g.id("cake")} cx="40%" cy="25%" r="82%" stops={["#ffd58a", "#dd8a2c", "#8f4a10"]} />
        <Rad id={g.id("yolk")} stops={["#ffe08a", "#f58a1f", "#c9560a"]} />
      </defs>
      <circle className="hm-glow" cx="156" cy="54" r="80" fill={g.url("halo")} />
      <circle cx="156" cy="54" r="41" fill={g.url("moon")} />
      <g fill="#e2ab42" opacity="0.32">
        <path d="M132 40C138 30 150 30 152 38C154 46 144 46 142 52C138 56 130 50 132 40Z" />
        <circle cx="172" cy="66" r="8" />
        <circle cx="160" cy="80" r="4.6" />
        <circle cx="176" cy="38" r="4" />
        <circle cx="146" cy="66" r="3.4" />
      </g>
      {[
        { x: 16, y: 22, d: 0 },
        { x: 104, y: 14, d: 2 },
        { x: 222, y: 20, d: 4 },
        { x: 214, y: 78, d: 1 },
        { x: 112, y: 92, d: 3 },
      ].map((s) => (
        <path key={s.x} className="hm-twinkle" d={starPath(s.x, s.y, 4, 1, 4)} fill="#fff7c2" style={cssVars({ "--d": s.d })} />
      ))}
      <g className="hm-drift">
        <Cloud x={176} y={74} s={1.35} fill={g.url("cloud")} />
        <Cloud x={92} y={30} s={0.8} fill={g.url("cloud")} />
      </g>
      <g className="hm-sway">
        <path d="M58 0V26" stroke="#fcd34d" strokeWidth="1.3" />
        <circle className="hm-glow" cx="58" cy="60" r="50" fill={g.url("lamp")} />
        <circle cx="58" cy="60" r="34" fill="none" stroke={g.url("bamboo")} strokeWidth="2.6" />
        <circle cx="58" cy="60" r="34" fill="none" stroke="#fff1b8" strokeWidth="0.6" strokeDasharray="2 5" />
        {FIVE.map((a) => (
          <g key={a} transform={`rotate(${a} 58 60)`}>
            <path d="M58 26L58 60L50.2 49.2Z" fill={g.url("f1")} />
            <path d="M58 26L58 60L65.8 49.2Z" fill={g.url("f2")} />
            <path d="M58 26V60" stroke="#ffd9a0" strokeOpacity="0.7" strokeWidth="0.6" />
          </g>
        ))}
        <path d={starPath(58, 60, 34, 13.3)} fill="none" stroke={g.url("bamboo")} strokeWidth="1.8" strokeLinejoin="round" />
        <circle className="hm-flicker" cx="58" cy="60" r="6" fill="#fff6bf" />
        <path d="M58 94V101M55 102V116M58 102V121M61 102V116" stroke="#f6b93b" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="58" cy="101" r="2.8" fill="#ef4444" />
        <path d="M27 84L24 98M89 84L92 98" stroke="#f87171" strokeWidth="1.8" strokeLinecap="round" />
      </g>
      <path d="M78 130C100 120 140 121 168 122S224 118 236 130C220 139 94 139 78 130Z" fill={g.url("cloud")} />
      <g>
        <path className="hm-ear" d="M126 90C117 80 114 66 119 61C126 62 131 76 132 89Z" fill={g.url("fur")} />
        <path className="hm-ear" d="M136 89C136 76 141 63 148 62C152 68 148 82 141 91Z" fill={g.url("fur")} style={cssVars({ "--d": 2 })} />
        <path d="M126 85C121 78 119 70 121 66C125 69 128 78 129 85ZM138 85C139 77 142 70 146 67C148 71 145 80 141 86Z" fill="#fbb4c0" />
        <ellipse cx="136" cy="116" rx="17" ry="14" fill={g.url("fur")} />
        <circle cx="152.6" cy="121" r="5" fill="#ffffff" />
        <circle cx="133" cy="98" r="13" fill={g.url("fur")} />
        <ellipse cx="128.4" cy="96.6" rx="1.7" ry="2.3" fill="#3b1d2a" />
        <ellipse cx="138.6" cy="96.6" rx="1.7" ry="2.3" fill="#3b1d2a" />
        <circle cx="128" cy="95.8" r="0.6" fill="#ffffff" />
        <circle cx="138.2" cy="95.8" r="0.6" fill="#ffffff" />
        <path d="M132 100.6H135L133.5 102.4ZM133.5 102.4V104M133.5 104Q131.6 105.6 130.4 104M133.5 104Q135.4 105.6 136.6 104" fill="#e0607a" stroke="#a83a52" strokeWidth="0.7" strokeLinecap="round" />
        <ellipse cx="124.6" cy="101.6" rx="2.6" ry="1.6" fill="#fda4af" opacity="0.65" />
        <ellipse cx="142.2" cy="101.6" rx="2.6" ry="1.6" fill="#fda4af" opacity="0.65" />
        <ellipse cx="126" cy="128" rx="7" ry="3.6" fill="#ffffff" />
        <ellipse cx="143" cy="128.4" rx="7" ry="3.6" fill="#f3edec" />
      </g>
      <g>
        <ellipse cx="190" cy="129" rx="30" ry="4" fill="#6a5fb0" opacity="0.4" />
        <path d="M168 112V122C168 131 200 131 200 122V112Z" fill="#a85a16" />
        <path d="M171 116V126M177 118V129M184 119V130M191 118V129M197 116V126" stroke="#7a3d0c" strokeWidth="1.2" />
        <ellipse cx="184" cy="112" rx="16.4" ry="8.4" fill={g.url("cake")} />
        <ellipse cx="184" cy="112" rx="12.6" ry="6.2" fill="none" stroke="#ffe3ae" strokeOpacity="0.8" strokeWidth="1" />
        <g transform="translate(184 112) scale(1 0.5)">
          {FIVE.map((a) => (
            <ellipse key={a} cy="-5.6" rx="2.8" ry="4.6" transform={`rotate(${a})`} fill="#c06d1c" stroke="#ffe3ae" strokeWidth="0.7" />
          ))}
        </g>
        <path d="M204 129L208 113L224 118L221 130Z" fill="#7a3d0c" />
        <path d="M204 129L208 113C214 111 221 113 224 118Z" fill={g.url("cake")} />
        <circle cx="212.6" cy="121.6" r="4.2" fill={g.url("yolk")} />
      </g>
    </>
  ),

  summer: (g) => (
    <>
      <defs>
        <clipPath id={g.id("sea")}>
          <path d="M2 116C6 98 40 96 120 96S234 98 238 116C236 134 176 139 120 139S4 134 2 116Z" />
        </clipPath>
        <Glow id={g.id("halo")} color="#fff0a0" peak={0.75} />
        <Rad id={g.id("sun")} stops={["#fffbd0", "#ffe45c", "#f9a825"]} />
        <Lin id={g.id("cloud")} stops={["#ffffff", "#c9e8fa"]} />
        <Lin id={g.id("w1")} stops={["#38bdf8", "#0369a1"]} />
        <Lin id={g.id("w2")} stops={["#4fd1e8", "#0284c7"]} />
        <Lin id={g.id("w3")} stops={["#a5f3fc", "#22b8d8"]} />
        <Lin id={g.id("sand")} stops={["#fdeebb", "#dfb263"]} />
        <Lin id={g.id("bark")} x2="1" y2="0" stops={["#c08a55", "#6d4320"]} />
        <Lin id={g.id("frond")} stops={["#7ad45f", "#23893a", "#0f5a28"]} />
        <Lin id={g.id("hull")} stops={["#f87171", "#b91c1c"]} />
        <Lin id={g.id("sail")} x2="1" y2="0.4" stops={["#ffffff", "#d3e3ef"]} />
      </defs>
      <circle className="hm-glow" cx="168" cy="38" r="54" fill={g.url("halo")} />
      <path className="hm-spin" d={starPath(168, 38, 33, 20, 12)} fill="#ffd34d" opacity="0.75" />
      <circle cx="168" cy="38" r="19" fill={g.url("sun")} />
      <g className="hm-drift">
        <Cloud x={186} y={42} s={1.05} fill={g.url("cloud")} />
        <Cloud x={104} y={16} s={0.75} fill={g.url("cloud")} />
      </g>
      {[
        { x: 126, y: 46, d: 0 },
        { x: 140, y: 58, d: 3 },
      ].map((b) => (
        <path
          key={b.x}
          className="hm-hover"
          d={`M${b.x - 8} ${b.y}Q${b.x - 4} ${b.y - 5} ${b.x} ${b.y}Q${b.x + 4} ${b.y - 5} ${b.x + 8} ${b.y}`}
          fill="none"
          stroke="#ffffff"
          strokeWidth="1.8"
          strokeLinecap="round"
          style={cssVars({ "--d": b.d })}
        />
      ))}
      <g clipPath={g.url("sea")}>
        <rect y="94" width="240" height="46" fill={g.url("w1")} />
        <path
          className="hm-tide"
          d="M-80 106Q-60 99-40 106T0 106T40 106T80 106T120 106T160 106T200 106T240 106T280 106T320 106V140H-80Z"
          fill={g.url("w2")}
        />
      </g>
      <g className="hm-bob">
        <path d="M150 108H198C195 117 190 120 184 120H163C157 120 152 116 150 108Z" fill={g.url("hull")} />
        <path d="M151 110.4H197" stroke="#ffffff" strokeWidth="1.8" />
        <path d="M173 108V54" stroke="#8a5a2c" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M175 56C188 70 195 86 196 103H175Z" fill={g.url("sail")} />
        <path d="M171 62C166 78 159 92 151 103H171Z" fill="#fcd34d" />
        <path d="M175 84C182 86 189 87 194.6 87M175 71C179 73 184 74 188.6 74" stroke="#b7cddd" strokeWidth="0.8" fill="none" />
        <path d="M173 54L183 57L173 60Z" fill="#ef4444" />
      </g>
      <g clipPath={g.url("sea")}>
        <path
          className="hm-tide is-slow"
          d="M-80 120Q-60 113-40 120T0 120T40 120T80 120T120 120T160 120T200 120T240 120T280 120T320 120V142H-80Z"
          fill={g.url("w3")}
          stroke="#ffffff"
          strokeOpacity="0.85"
          strokeWidth="1.4"
        />
      </g>
      <path d="M4 124C16 108 62 104 92 116C108 124 104 134 84 136C52 140 12 138 4 124Z" fill={g.url("sand")} />
      <path d="M42 116C44 92 50 70 64 48L70 51C58 74 54 94 54 117Z" fill={g.url("bark")} />
      <path d="M44 106L54 107M45 96L55 98M48 85L57 87M51 74L60 77M56 63L65 66" stroke="#5a3417" strokeOpacity="0.6" strokeWidth="1.2" />
      <g className="hm-palm">
        {PALM_FRONDS.map((f) => (
          <g key={f.a} transform={`translate(67 49) rotate(${f.a}) scale(${f.s} ${Math.abs(f.a) > 90 ? -f.s : f.s})`}>
            <path
              d="M0 0C12-9 28-9 42 6L36 4L37 9L31 4.6L31 10L25.4 4.4L24.6 9.6L19.6 3.6L18 8.4L13.6 2.8L11.4 6.6L7.6 2Z"
              fill={g.url("frond")}
            />
            <path d="M0 0C12-6 26-5 40 5" fill="none" stroke="#b9f09a" strokeOpacity="0.6" strokeWidth="0.8" />
          </g>
        ))}
        <circle cx="64" cy="54" r="3.8" fill="#7a4a22" />
        <circle cx="71" cy="54.6" r="3.8" fill="#8f5a2b" />
        <circle cx="70" cy="53.4" r="1" fill="#d6a472" />
      </g>
      <g>
        <path d="M78 122L92 100" stroke="#f8fafc" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M76 100C82 90 98 88 108 102C98 97 86 95 76 100Z" fill="#ef4444" />
        <path d="M85 96.8C89 90.6 95 92 99 98C94 96 89.6 95.8 85 96.8Z" fill="#ffffff" />
        <path d={starPath(26, 126, 5, 2.1)} fill="#fb923c" stroke="#c2560c" strokeWidth="0.6" />
      </g>
    </>
  ),

  teachers_day: (g) => (
    <>
      <defs>
        <Lin id={g.id("board")} x2="1" stops={["#1c6b52", "#0c4636", "#062c22"]} />
        <Lin id={g.id("wood")} stops={["#e0a765", "#a8692f", "#6f3f16"]} />
        <Rad id={g.id("red")} stops={["#ff9aa8", "#e11d48", "#8f1239"]} />
        <Rad id={g.id("pink")} stops={["#ffe4ea", "#fb7aa0", "#be2c63"]} />
        <Rad id={g.id("yel")} stops={["#fff6c0", "#fbbf24", "#b86e0a"]} />
        <Lin id={g.id("wrap")} x2="1" y2="0.3" stops={["#fffaf0", "#f6dcc0", "#d3a679"]} />
        <Lin id={g.id("leaf")} stops={["#6ccf85", "#1d7a42"]} />
        <Rad id={g.id("apple")} stops={["#ffb3a8", "#e02424", "#8a1010"]} />
        <Lin id={g.id("page")} stops={["#fffdf5", "#d9cba8"]} />
      </defs>
      <ellipse cx="120" cy="132" rx="112" ry="6" fill="#050d28" opacity="0.45" />
      <rect x="66" y="10" width="164" height="94" rx="5" fill={g.url("wood")} />
      <rect x="72.6" y="16.4" width="150.8" height="81" rx="2" fill={g.url("board")} />
      <path d="M74 60C110 40 170 86 222 44V96H74Z" fill="#ffffff" opacity="0.035" />
      <text x="156" y="50" letterSpacing="1.5" textAnchor="middle" fill="#fff4b8" fontSize="24" fontWeight="700" fontFamily="var(--font-display), sans-serif">
        20 / 11
      </text>
      <path className="hm-chalk" pathLength="1" d="M120 57C138 54 174 60 196 55" fill="none" stroke="#fda4af" strokeWidth="1.8" strokeLinecap="round" />
      <text x="159" y="74" textAnchor="middle" fill="#e9fbf2" fontSize="11.5" fontFamily="var(--font-body), sans-serif">
        Tri ân Thầy Cô FPTU
      </text>
      <path
        className="hm-twinkle"
        d="M210 28C207 23 201 26 204 31L210 37L216 31C219 26 213 23 210 28Z"
        fill="none"
        stroke="#fda4af"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path className="hm-twinkle" d={starPath(106, 28, 5, 2.2)} fill="none" stroke="#fff4b8" strokeWidth="1.2" style={cssVars({ "--d": 3 })} />
      <rect x="126" y="99" width="66" height="5" rx="1.6" fill="#8a5222" />
      <rect x="136" y="96.6" width="14" height="3" rx="1.4" fill="#ffffff" />
      <rect x="154" y="96.6" width="9" height="3" rx="1.4" fill="#fda4af" />
      <g>
        <rect x="128" y="121" width="74" height="10" rx="2" fill="#1d4ed8" />
        <rect x="132" y="122.8" width="70" height="6.4" fill={g.url("page")} />
        <rect x="134" y="111" width="66" height="10" rx="2" fill="#c2410c" />
        <rect x="134" y="112.8" width="62" height="6.4" fill={g.url("page")} />
        <path d="M128 121H134V131H128ZM196 111H200V121H196Z" fill="#000000" opacity="0.18" />
        <path d="M168 97C160 91 152 96 153 103C154 109 160 113 168 110.6C176 113 182 109 183 103C184 96 176 91 168 97Z" fill={g.url("apple")} />
        <path d="M168 97C168 92 169 89 171.4 87" stroke="#5b3214" strokeWidth="1.7" strokeLinecap="round" fill="none" />
        <path d="M170 91C174 85 181 86 183 89C179 93 174 94 170 91Z" fill={g.url("leaf")} />
      </g>
      <g className="hm-bouquet">
        <g fill={g.url("leaf")}>
          <path d="M28 72C16 64 10 52 14 44C26 48 34 60 34 72ZM72 70C86 64 92 52 88 42C76 46 68 58 66 70ZM44 58C38 44 42 32 50 28C58 36 58 48 54 58Z" />
          <path d="M18 80C8 80 2 74 2 68C12 66 20 72 24 78ZM82 80C92 80 98 74 98 68C88 66 80 72 76 78Z" />
        </g>
        <path d="M14 74L46 132H56L88 74C74 86 28 86 14 74Z" fill={g.url("wrap")} />
        <path d="M14 74L46 132L40 92ZM88 74L56 132L62 92Z" fill="#b98955" opacity="0.4" />
        <Rose g={g} x={26} y={68} s={1.3} fill="pink" />
        <Rose g={g} x={76} y={67} s={1.3} fill="yel" />
        <Rose g={g} x={38} y={52} s={1.35} fill="yel" />
        <Rose g={g} x={64} y={51} s={1.35} fill="pink" />
        <Rose g={g} x={51} y={69} s={1.75} fill="red" />
        <path d="M42 108H60L58 115H44Z" fill="#e11d48" />
        <path d="M51 111C42 103 35 105 36 111C37 117 44 117 51 111C60 103 67 105 66 111C65 117 58 117 51 111ZM49 113L42 125L47 124L51 114L56 124L61 125L53 113Z" fill="#fb5476" />
      </g>
    </>
  ),

  national_day: (g) => (
    <>
      <defs>
        <clipPath id={g.id("cloth")}>
          <path d="M76 22C100 11 122 33 148 25C166 19 184 15 204 23V86C184 78 166 82 148 88C122 96 100 74 76 85Z" />
        </clipPath>
        <Lin id={g.id("fold")} x2="1" y2="0" stops={["#00000000", "#5c050555", "#00000000", "#ffffff44", "#00000000"]} />
        <Lin id={g.id("red")} stops={["#ee2b2b", "#cf1717"]} />
        <Lin id={g.id("pole")} x2="1" y2="0" stops={["#fff6cf", "#d9a12a", "#7a4d0c"]} />
        <Rad id={g.id("knob")} stops={["#fffbd6", "#fbbf24", "#92400e"]} />
        <Lin id={g.id("lotus")} stops={["#fb7ab0", "#ffd3e4", "#fff3f8"]} />
        <Lin id={g.id("lotus2")} stops={["#ec4c91", "#fda9cb"]} />
        <Lin id={g.id("leaf")} x2="1" y2="0.5" stops={["#5cc27f", "#14683a"]} />
        <Lin id={g.id("dove")} stops={["#ffffff", "#cfdbe8"]} />
      </defs>
      <Firework x={34} y={34} r={24} color="#fcd34d" tip="#fff7c2" delay={0} />
      <Firework x={216} y={26} r={18} color="#fda4af" tip="#ffe4e6" delay={4} />
      <Firework x={46} y={84} r={13} color="#7dd3fc" tip="#e0f2fe" delay={7} />
      <g className="hm-flag">
        <g clipPath={g.url("cloth")}>
          <rect x="74" y="8" width="132" height="92" fill={g.url("red")} />
          <path d={starPath(139, 55, 25, 9.6)} fill="#ffdd1f" />
          <g className="hm-ripple">
            <rect x="8" y="8" width="66" height="92" fill={g.url("fold")} />
            <rect x="74" y="8" width="66" height="92" fill={g.url("fold")} />
            <rect x="140" y="8" width="66" height="92" fill={g.url("fold")} />
          </g>
        </g>
      </g>
      <rect x="71" y="14" width="5.4" height="118" rx="2.4" fill={g.url("pole")} />
      <circle cx="73.7" cy="11.4" r="5" fill={g.url("knob")} />
      {[
        { x: 196, y: 104, s: 0.9, d: 0 },
        { x: 166, y: 106, s: 0.62, d: 3 },
      ].map((b) => (
        <g key={b.x} transform={`translate(${b.x} ${b.y}) scale(${b.s})`}>
          <g className="hm-hover" style={cssVars({ "--d": b.d })}>
            <path d="M-16 1C-10-3-3-3 4-1C8-5 13-5 16-1L20 1L15 2C12 7 4 9-4 6L-15 8L-11 4Z" fill={g.url("dove")} />
            <path className="hm-flap" d="M-4 0C-10-12-6-20 2-24C2-16 6-8 6 0Z" fill="#ffffff" stroke="#b9c9da" strokeWidth="0.5" style={cssVars({ "--d": b.d })} />
            <circle cx="14" cy="-1" r="0.8" fill="#1f2937" />
          </g>
        </g>
      ))}
      <ellipse cx="96" cy="132" rx="66" ry="5.6" fill={g.url("leaf")} />
      <ellipse cx="42" cy="128" rx="24" ry="4.4" fill={g.url("leaf")} />
      {[
        { x: 104, y: 130, s: 1 },
        { x: 44, y: 127, s: 0.72 },
      ].map((l) => (
        <g key={l.x} transform={`translate(${l.x} ${l.y}) scale(${l.s})`}>
          {[-74, 74, -50, 50].map((a) => (
            <path key={a} d="M0 0C-8-8-7-22 0-31C7-22 8-8 0 0Z" transform={`rotate(${a})`} fill={g.url("lotus2")} />
          ))}
          {[-28, 28, 0].map((a) => (
            <path key={a} d="M0 0C-9-8-8-23 0-33C8-23 9-8 0 0Z" transform={`rotate(${a})`} fill={g.url("lotus")} stroke="#f472a8" strokeOpacity="0.5" strokeWidth="0.5" />
          ))}
        </g>
      ))}
    </>
  ),
};

/**
 * Rich illustrated right-side scene inside the Festive Countdown Hero Banner.
 * @param {{ kind?: string }} props
 */
export function HolidayIllustration({ kind = "default" }) {
  const g = useSvgIds();
  const draw = SCENES[kind];
  if (!draw) return null;
  return (
    <svg className="holiday-hero-art" viewBox="0 0 240 140" aria-hidden="true">
      {draw(g)}
    </svg>
  );
}

// Fixed scatter (percent of the banner) so the layer never jumps between renders and still looks placed when paused.
const SCATTER = [
  { x: 3, y: 62, s: 0.9, d: 0 },
  { x: 11, y: 24, s: 0.6, d: 7 },
  { x: 19, y: 78, s: 0.7, d: 3 },
  { x: 27, y: 44, s: 1, d: 11 },
  { x: 35, y: 18, s: 0.65, d: 5 },
  { x: 43, y: 70, s: 0.85, d: 9 },
  { x: 50, y: 34, s: 1.1, d: 1 },
  { x: 57, y: 82, s: 0.7, d: 13 },
  { x: 64, y: 22, s: 0.9, d: 6 },
  { x: 71, y: 58, s: 0.6, d: 10 },
  { x: 79, y: 30, s: 1, d: 2 },
  { x: 87, y: 74, s: 0.75, d: 8 },
  { x: 95, y: 42, s: 0.9, d: 12 },
];

/** Things that rise instead of fall. */
const RISING = new Set(["mid_autumn", "summer"]);

/** @type {Record<string, import("react").ReactNode>} */
const AMBIENT = {
  christmas: (
    <g stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" fill="none">
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <path key={a} d="M0 0V-9M0-5.4L-2.4-7.8M0-5.4L2.4-7.8" transform={`rotate(${a})`} />
      ))}
    </g>
  ),
  tet: (
    <>
      {FIVE.map((a) => (
        <path key={a} d={BLOSSOM_PETAL} transform={`rotate(${a})`} fill="#fcd34d" />
      ))}
      <circle r="1.8" fill="#b91c1c" />
    </>
  ),
  halloween: <path d={BAT} fill="#a78bfa" transform="scale(0.9)" />,
  mid_autumn: (
    <>
      <path d="M-6-7C-4-10 4-10 6-7L4.4 6H-4.4Z" fill="#fbbf24" />
      <path d="M-3-6C-2-8 2-8 3-6L2 6H-2Z" fill="#fff3b8" />
      <ellipse cy="6" rx="4.4" ry="1.4" fill="#ea580c" />
    </>
  ),
  summer: (
    <>
      <circle r="7.4" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1" />
      <path d="M-4.6-2.4A5.2 5.2 0 0 1-1-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </>
  ),
  teachers_day: <path d="M0 9C-8 4-8-6 0-9C2-5 7-3 7 2C6 6 3 8 0 9Z" fill="#fb7aa0" />,
  national_day: <path d={starPath(0, 0, 8.6, 3.5)} fill="#fde047" />,
};

/**
 * Decorative layer drifting behind the banner copy.
 * @param {{ kind?: string }} props
 */
export function HolidayBannerAmbient({ kind = "default" }) {
  const shape = AMBIENT[kind];
  if (!shape) return null;
  return (
    <div className="holiday-ambient" aria-hidden="true">
      {SCATTER.map((p) => (
        <span
          key={p.x}
          className={`holiday-ambient-item ${RISING.has(kind) ? "is-rising" : ""} ${kind === "halloween" ? "is-gliding" : ""}`}
          style={cssVars({ left: `${p.x}%`, top: `${p.y}%`, "--d": p.d, "--s": p.s })}
        >
          <svg viewBox="-12 -12 24 24" width="18" height="18" aria-hidden="true">
            {shape}
          </svg>
        </span>
      ))}
    </div>
  );
}
