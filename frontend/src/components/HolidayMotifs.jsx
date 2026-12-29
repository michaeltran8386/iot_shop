// Hand-drawn SVG emblems, avatar/logo hats and hanging header trims for every seasonal theme.
// Shapes are lit from the top left with gradients instead of outlines, so they stay readable at 14-20px.
// The large banner scenes live in HolidayScenes.jsx.
import { BAT, BLOSSOM_PETAL, FIVE, pineSnow, pineTier, starPath, useSvgIds } from "./holidayArt.js";

/** @typedef {{ id: (name: string) => string, url: (name: string) => string }} Ids */

/** @param {{ id: string, stops: [string, string][], x2?: string, y2?: string }} props */
function Linear({ id, stops, x2 = "0", y2 = "1" }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2={x2} y2={y2}>
      {stops.map(([offset, color]) => (
        <stop key={offset} offset={offset} stopColor={color} />
      ))}
    </linearGradient>
  );
}

/** @param {{ id: string, stops: [string, string][], cx?: string, cy?: string, r?: string }} props */
function Radial({ id, stops, cx = "36%", cy = "30%", r = "75%" }) {
  return (
    <radialGradient id={id} cx={cx} cy={cy} r={r}>
      {stops.map(([offset, color]) => (
        <stop key={offset} offset={offset} stopColor={color} />
      ))}
    </radialGradient>
  );
}

/** @type {Record<string, (g: Ids) => import("react").ReactNode>} */
const EMBLEMS = {
  tet: (g) => (
    <>
      <defs>
        <radialGradient id={g.id("p")} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="10">
          <stop offset="0.12" stopColor="#ea8a04" />
          <stop offset="0.5" stopColor="#fbbf24" />
          <stop offset="1" stopColor="#fef08a" />
        </radialGradient>
      </defs>
      <g transform="translate(12 12.8) scale(1.12)">
        {FIVE.map((a) => (
          <path key={a} d={BLOSSOM_PETAL} transform={`rotate(${a})`} fill={g.url("p")} stroke="#c2740a" strokeWidth="0.45" />
        ))}
        {FIVE.map((a) => (
          <g key={a} transform={`rotate(${a + 36})`}>
            <path d="M0 0V-3.6" stroke="#b45309" strokeWidth="0.55" />
            <circle cy="-3.8" r="0.75" fill="#b91c1c" />
          </g>
        ))}
        <circle r="1.5" fill="#dc2626" />
        <circle cx="-0.4" cy="-0.4" r="0.55" fill="#fca5a5" />
      </g>
    </>
  ),
  summer: (g) => (
    <>
      <defs>
        <Radial id={g.id("d")} stops={[["0", "#fff9c4"], ["0.45", "#fde047"], ["1", "#f59e0b"]]} />
        <Linear id={g.id("r")} stops={[["0", "#fbbf24"], ["1", "#f97316"]]} />
      </defs>
      <path d={starPath(12, 12, 11.4, 6.2, 8)} fill={g.url("r")} />
      <path d={starPath(12, 12, 8.8, 6.4, 8)} fill="#fcd34d" transform="rotate(22.5 12 12)" />
      <circle cx="12" cy="12" r="5.9" fill={g.url("d")} stroke="#ea8a04" strokeWidth="0.5" />
      <ellipse cx="10" cy="9.6" rx="1.9" ry="1.2" fill="#ffffff" opacity="0.75" transform="rotate(-35 10 9.6)" />
    </>
  ),
  national_day: (g) => (
    <>
      <defs>
        <Linear id={g.id("c")} x2="1" y2="0" stops={[["0", "#b91c1c"], ["0.24", "#ef3b3b"], ["0.5", "#c81e1e"], ["0.76", "#f04444"], ["1", "#c01818"]]} />
        <Linear id={g.id("m")} x2="1" y2="0" stops={[["0", "#fef3c7"], ["1", "#a16207"]]} />
      </defs>
      <path
        d="M4.4 4.3C8.2 2.4 11 5.7 14.8 4.8C17.6 4.1 19.8 3.4 22.6 4.4V16C19.8 15 17.6 15.7 14.8 16.4C11 17.3 8.2 14 4.4 15.9Z"
        fill={g.url("c")}
        stroke="#fda4a4"
        strokeOpacity="0.55"
        strokeWidth="0.4"
      />
      <path d={starPath(13.4, 10.3, 4.3, 1.7)} fill="#fde047" />
      <rect x="2.6" y="2.6" width="1.9" height="20" rx="0.9" fill={g.url("m")} />
      <circle cx="3.55" cy="2.2" r="1.5" fill="#facc15" stroke="#a16207" strokeWidth="0.35" />
    </>
  ),
  mid_autumn: (g) => (
    <>
      <defs>
        <Radial id={g.id("m")} cx="30%" cy="35%" stops={[["0", "#fffbd6"], ["0.5", "#fde068"], ["1", "#eda312"]]} />
        <Linear id={g.id("s")} stops={[["0", "#fb7185"], ["1", "#c81e1e"]]} />
      </defs>
      <path d="M13.6 2A10.2 10.2 0 1 0 21.8 16.6A8.7 8.7 0 0 1 13.6 2Z" fill={g.url("m")} stroke="#c2740a" strokeWidth="0.45" />
      <circle cx="6.4" cy="11" r="1.4" fill="#e8a317" opacity="0.5" />
      <circle cx="9.4" cy="17.4" r="1.7" fill="#e8a317" opacity="0.45" />
      <circle cx="8.4" cy="6.8" r="0.8" fill="#e8a317" opacity="0.45" />
      <path d="M17.6 1.2V4" stroke="#d99a1c" strokeWidth="0.7" />
      <circle cx="17.6" cy="8.6" r="4.5" fill="none" stroke="#f5b829" strokeWidth="0.9" />
      <path d={starPath(17.6, 8.6, 4.6, 1.95)} fill={g.url("s")} stroke="#fde68a" strokeWidth="0.5" />
      <circle cx="17.6" cy="8.6" r="1" fill="#fef9c3" />
    </>
  ),
  halloween: (g) => (
    <>
      <defs>
        <Radial id={g.id("o")} cx="40%" cy="22%" r="85%" stops={[["0", "#ffb35c"], ["0.45", "#f57c14"], ["1", "#b23c06"]]} />
        <Radial id={g.id("f")} cx="50%" cy="60%" stops={[["0", "#fffbd0"], ["1", "#fcc419"]]} />
        <Linear id={g.id("s")} stops={[["0", "#86b34a"], ["1", "#3f6212"]]} />
      </defs>
      <path d="M10.6 8.6C10.9 6.4 10.6 4.6 9.2 3.2L12.6 1.6C13.8 3.6 13.6 6.2 13.8 8.6Z" fill={g.url("s")} />
      <ellipse cx="5.9" cy="14.8" rx="4.7" ry="6.4" fill={g.url("o")} />
      <ellipse cx="18.1" cy="14.8" rx="4.7" ry="6.4" fill={g.url("o")} />
      <ellipse cx="8.7" cy="14.8" rx="4.5" ry="7.2" fill={g.url("o")} />
      <ellipse cx="15.3" cy="14.8" rx="4.5" ry="7.2" fill={g.url("o")} />
      <ellipse cx="12" cy="14.9" rx="3.9" ry="7.4" fill={g.url("o")} />
      <path d="M5.6 13.6L8.6 10.2L10.4 13.8ZM18.4 13.6L15.4 10.2L13.6 13.8Z" fill={g.url("f")} stroke="#8a2d04" strokeWidth="0.4" />
      <path
        d="M4.9 16C9.4 18 14.6 18 19.1 16C18 19 16.4 20.3 14.8 20.8L14 19.3L12.6 21.1H11L10.2 19.4L8.8 20.8C7.4 20.2 5.9 18.8 4.9 16Z"
        fill={g.url("f")}
        stroke="#8a2d04"
        strokeWidth="0.4"
      />
    </>
  ),
  teachers_day: (g) => (
    <>
      <defs>
        <Linear id={g.id("l")} x2="1" y2="0" stops={[["0", "#fffdf5"], ["0.72", "#f6ecd2"], ["1", "#cdbb92"]]} />
        <Linear id={g.id("r")} x2="1" y2="0" stops={[["0", "#cdbb92"], ["0.28", "#f6ecd2"], ["1", "#fffdf5"]]} />
        <Linear id={g.id("c")} stops={[["0", "#3b82f6"], ["1", "#1e3a8a"]]} />
        <Radial id={g.id("f")} stops={[["0", "#fda4af"], ["0.5", "#e11d48"], ["1", "#9f1239"]]} />
      </defs>
      <path d="M1.4 8.8C5 7.6 9 7.8 12 9.6C15 7.8 19 7.6 22.6 8.8V21.4C19 20.6 15 20.8 12 22.6C9 20.8 5 20.6 1.4 21.4Z" fill={g.url("c")} />
      <path d="M2.6 7.6C6 6.4 9.4 6.8 12 8.8V20.9C9.4 19.2 6 18.8 2.6 19.6Z" fill={g.url("l")} />
      <path d="M21.4 7.6C18 6.4 14.6 6.8 12 8.8V20.9C14.6 19.2 18 18.8 21.4 19.6Z" fill={g.url("r")} />
      <path d="M4.6 11.4C6.8 10.9 8.6 11.2 10.2 12.1M4.6 14.2C6.8 13.7 8.6 14 10.2 14.9M19.4 14.2C17.2 13.7 15.4 14 13.8 14.9" fill="none" stroke="#9aa5bb" strokeWidth="0.8" />
      <path d="M12.6 8C15.2 9.4 17.6 8.8 18.8 6.6C16.4 5.4 13.6 5.8 12.6 8ZM11.4 8C8.8 9.4 6.4 8.8 5.2 6.6C7.6 5.4 10.4 5.8 11.4 8Z" fill="#2f9e57" />
      <circle cx="12" cy="5.2" r="3.9" fill={g.url("f")} />
      <path d="M9.6 5.4C10.4 7.4 13.4 7.6 14.4 5.4C14.6 3.4 12.2 2.4 11 3.8C10.2 5 11.6 6 12.6 5.2" fill="none" stroke="#ffd1d9" strokeWidth="0.7" />
    </>
  ),
  christmas: (g) => (
    <>
      <defs>
        <Linear id={g.id("t")} x2="1" y2="0.3" stops={[["0", "#6edb93"], ["0.45", "#27a655"], ["1", "#0f5a31"]]} />
        <Linear id={g.id("w")} x2="1" y2="0" stops={[["0", "#b4753f"], ["1", "#5b3214"]]} />
        <Radial id={g.id("r")} stops={[["0", "#fecaca"], ["0.4", "#ef4444"], ["1", "#991b1b"]]} />
        <Radial id={g.id("y")} stops={[["0", "#fffbd6"], ["0.4", "#facc15"], ["1", "#b7791f"]]} />
      </defs>
      <rect x="10.5" y="19" width="3" height="4.2" rx="0.5" fill={g.url("w")} />
      <path d={pineTier(12, 8.4, 10.2, 19.8)} fill={g.url("t")} />
      <path d={pineSnow(12, 10.2, 19.8)} fill="none" stroke="#f1fbff" strokeWidth="0.6" />
      <path d={pineTier(12, 5, 8, 14.8)} fill={g.url("t")} />
      <path d={pineSnow(12, 8, 14.8)} fill="none" stroke="#f1fbff" strokeWidth="0.6" />
      <path d={pineTier(12, 2.4, 5.8, 9.8, 4)} fill={g.url("t")} />
      <path d={pineSnow(12, 5.8, 9.8, 4)} fill="none" stroke="#f1fbff" strokeWidth="0.6" />
      <circle cx="9.2" cy="17" r="1.35" fill={g.url("r")} />
      <circle cx="14.6" cy="12.2" r="1.25" fill={g.url("r")} />
      <circle cx="14.8" cy="17.4" r="1.25" fill={g.url("y")} />
      <circle cx="10.2" cy="12" r="1.15" fill={g.url("y")} />
      <path d={starPath(12, 3, 2.9, 1.25)} fill="#fde047" stroke="#c98a0a" strokeWidth="0.35" />
    </>
  ),
  default: (g) => (
    <>
      <defs>
        <Linear id={g.id("b")} x2="1" stops={[["0", "#4b5b6d"], ["0.5", "#253141"], ["1", "#111a26"]]} />
        <Linear id={g.id("p")} stops={[["0", "#f6d58b"], ["1", "#b97a2b"]]} />
      </defs>
      <path
        d="M7.6 1.6h1.9v4H7.6zM11 1.6h1.9v4H11zM14.5 1.6h1.9v4h-1.9zM7.6 18.4h1.9v4H7.6zM11 18.4h1.9v4H11zM14.5 18.4h1.9v4h-1.9zM1.6 7.6h4v1.9h-4zM1.6 11h4v1.9h-4zM1.6 14.5h4v1.9h-4zM18.4 7.6h4v1.9h-4zM18.4 11h4v1.9h-4zM18.4 14.5h4v1.9h-4z"
        fill={g.url("p")}
      />
      <rect x="4.6" y="4.6" width="14.8" height="14.8" rx="2.2" fill={g.url("b")} stroke="#8fa1b5" strokeOpacity="0.6" strokeWidth="0.5" />
      <rect x="8.4" y="8.4" width="7.2" height="7.2" rx="1" fill="#0d6e6e" stroke="#5eead4" strokeWidth="0.7" />
      <path d="M10 12h4M12 10v4" stroke="#ccfbf1" strokeWidth="0.8" />
      <circle cx="6.7" cy="6.7" r="0.8" fill="#dbe4ee" />
    </>
  ),
};

/**
 * Compact 14-24px emblem icon for badges, buttons, and studio cards.
 * @param {{ kind?: string, size?: number, className?: string }} props
 */
export function HolidayEmblem({ kind = "default", size = 18, className = "" }) {
  const g = useSvgIds();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {(EMBLEMS[kind] ?? EMBLEMS.default)(g)}
    </svg>
  );
}

/** @type {Record<string, (g: Ids) => import("react").ReactNode>} */
const HATS = {
  // Mũ ông già Noel: nón nhung rủ về phải, viền lông cừu
  christmas: (g) => (
    <>
      <defs>
        <Linear id={g.id("c")} x2="1" y2="0.6" stops={[["0", "#f87171"], ["0.4", "#dc2626"], ["1", "#8f1414"]]} />
        <Radial id={g.id("f")} stops={[["0", "#ffffff"], ["0.6", "#f1f5f9"], ["1", "#b9c7d6"]]} />
      </defs>
      <path d="M4 17.4C4.6 9.4 9.4 2.6 16 2.8C21 3 24.2 6.4 25 11.2C22.8 8.8 20.6 8.4 18.8 9.2C20 11.4 21 14.2 21.4 17.4Z" fill={g.url("c")} />
      <path d="M12.6 15.6C12.8 11.6 14.4 9 18.8 9.2M8 15.4C8.6 10.8 10.8 7.4 14.2 5.8" fill="none" stroke="#7f1212" strokeOpacity="0.5" strokeWidth="0.8" />
      {[4.4, 7.8, 11.2, 14.6, 18, 21.2].map((x) => (
        <circle key={x} cx={x} cy="18.4" r="2.9" fill={g.url("f")} />
      ))}
      <circle cx="25" cy="12.4" r="2.8" fill={g.url("f")} />
    </>
  ),
  // Khăn đóng ngày Tết
  tet: (g) => (
    <>
      <defs>
        <Linear id={g.id("c")} stops={[["0", "#f05252"], ["0.5", "#cf1f1f"], ["1", "#861010"]]} />
        <Radial id={g.id("k")} stops={[["0", "#fffbd6"], ["0.5", "#facc15"], ["1", "#a16207"]]} />
      </defs>
      <path d="M5.4 10.4C5.4 4.2 22.6 4.2 22.6 10.4V13H5.4Z" fill="#7f1010" />
      <path d="M3.4 17.4C2.6 12 6.4 7.6 14 7.6C21.6 7.6 25.4 12 24.6 17.4C24 20.6 20 21.4 14 21.4C8 21.4 4 20.6 3.4 17.4Z" fill={g.url("c")} />
      <path d="M4 14.4C8 10 20 10 24 14.4M3.6 17C8 12.8 20 12.8 24.4 17M4.6 19.6C9 16 19 16 23.4 19.6" fill="none" stroke="#fbd34d" strokeWidth="0.9" />
      <circle cx="14" cy="14" r="3.1" fill={g.url("k")} stroke="#92400e" strokeWidth="0.5" />
      <path d={starPath(14, 14, 1.9, 0.8)} fill="#dc2626" />
    </>
  ),
  halloween: (g) => (
    <>
      <defs>
        <Linear id={g.id("c")} x2="1" y2="0.4" stops={[["0", "#8b5cf6"], ["0.45", "#5b21b6"], ["1", "#2a0c5e"]]} />
        <Radial id={g.id("b")} cx="45%" cy="10%" stops={[["0", "#7c4be0"], ["1", "#2a0c5e"]]} />
      </defs>
      <ellipse cx="14" cy="18.6" rx="12.6" ry="3.6" fill={g.url("b")} />
      <path d="M7.4 18C9.6 13 10.4 8.4 13.6 3.6C15.6 1.2 19.4 1.4 21.6 4.2C19.6 3.8 18.2 4.6 18.2 6.4C18.4 10.6 19.6 14.4 20.8 18C17 20 11 20 7.4 18Z" fill={g.url("c")} />
      <path d="M8.6 15.2C12 16.8 16.4 16.8 19.8 15.2L20.8 18C17 20 11 20 7.4 18Z" fill="#f97316" />
      <rect x="12.1" y="15.8" width="4" height="3.5" rx="0.6" fill="none" stroke="#fde68a" strokeWidth="1.1" />
      <path d="M14.4 8.4L17.6 7.6M13 12L17 11.6" stroke="#2a0c5e" strokeOpacity="0.6" strokeWidth="0.7" />
    </>
  ),
  // Tai thỏ ngọc
  mid_autumn: (g) => (
    <>
      <defs>
        <Linear id={g.id("e")} x2="1" y2="0" stops={[["0", "#ffffff"], ["0.6", "#f6eee6"], ["1", "#cdbfb2"]]} />
        <Linear id={g.id("i")} stops={[["0", "#fda4af"], ["1", "#f9c6cf"]]} />
        <Linear id={g.id("b")} stops={[["0", "#fcd34d"], ["1", "#b45309"]]} />
      </defs>
      <path d="M9.6 18.6C5.4 13.4 4.4 5.4 6.6 2.2C10.4 2.6 13.6 10.6 13.2 18Z" fill={g.url("e")} />
      <path d="M10 16C7.4 12 6.6 7 7.4 4.6C9.8 6.2 11.6 11.6 11.8 16Z" fill={g.url("i")} />
      <path d="M18.4 18.6C22.6 13.4 23.6 5.4 21.4 2.2C17.6 2.6 14.4 10.6 14.8 18Z" fill={g.url("e")} />
      <path d="M18 16C20.6 12 21.4 7 20.6 4.6C18.2 6.2 16.4 11.6 16.2 16Z" fill={g.url("i")} />
      <path d="M4.6 21C8.6 16.2 19.4 16.2 23.4 21" fill="none" stroke={g.url("b")} strokeWidth="2.8" strokeLinecap="round" />
    </>
  ),
  // Mũ cói đi biển
  summer: (g) => (
    <>
      <defs>
        <Linear id={g.id("s")} stops={[["0", "#fdeab0"], ["0.6", "#e9bf68"], ["1", "#b98532"]]} />
        <Radial id={g.id("b")} cx="45%" cy="20%" stops={[["0", "#fdeab0"], ["0.7", "#dfae54"], ["1", "#a8752a"]]} />
      </defs>
      <ellipse cx="14" cy="17.4" rx="13" ry="4.4" fill={g.url("b")} />
      <path d="M3.6 17.8C8 20.4 20 20.4 24.4 17.8" fill="none" stroke="#a8752a" strokeOpacity="0.65" strokeWidth="0.6" />
      <path d="M6.6 16.6C6.4 8.6 9 4.6 14 4.6C19 4.6 21.6 8.6 21.4 16.6C17 18.6 11 18.6 6.6 16.6Z" fill={g.url("s")} />
      <path d="M8 9.8C11.6 11.2 16.4 11.2 20 9.8M9.6 7C12.2 8 15.8 8 18.4 7" fill="none" stroke="#a8752a" strokeOpacity="0.6" strokeWidth="0.6" />
      <path d="M6.6 13.2C11 15.2 17 15.2 21.4 13.2V16.6C17 18.6 11 18.6 6.6 16.6Z" fill="#0284c7" />
      <path d="M20.6 14.8L25.4 13.6L24 16.4L25.6 19L20.8 17Z" fill="#0369a1" />
    </>
  ),
  teachers_day: (g) => (
    <>
      <defs>
        <Linear id={g.id("t")} x2="1" stops={[["0", "#4a6fd8"], ["0.5", "#24429c"], ["1", "#122258"]]} />
        <Linear id={g.id("b")} x2="1" y2="0" stops={[["0", "#2c4ba6"], ["1", "#101d4c"]]} />
      </defs>
      <path d="M7 11V17.4C10.6 20.4 17.4 20.4 21 17.4V11Z" fill={g.url("b")} />
      <path d="M14 2.8L27 9L14 15.2L1 9Z" fill={g.url("t")} />
      <path d="M14 2.8L27 9L14 15.2L1 9Z" fill="none" stroke="#9db4f2" strokeOpacity="0.55" strokeWidth="0.5" />
      <path d="M14 9L23.4 11.2V16.4" fill="none" stroke="#facc15" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M22.2 16.2H24.6L25.2 21.6H21.6Z" fill="#f0a91b" />
      <ellipse cx="14" cy="8.9" rx="1.5" ry="0.9" fill="#fde68a" />
    </>
  ),
  // Nón lá quai lụa đỏ
  national_day: (g) => (
    <>
      <defs>
        <Linear id={g.id("l")} x2="1" y2="0.15" stops={[["0", "#fff8de"], ["0.4", "#f3dca4"], ["1", "#a87a34"]]} />
      </defs>
      <path d="M5 17.6C6.4 22.4 10 23.6 12.6 21.6M23 17.6C21.6 22.4 18 23.6 15.4 21.6" fill="none" stroke="#dc2626" strokeWidth="1.9" strokeLinecap="round" />
      <ellipse cx="14" cy="17" rx="13.4" ry="3" fill="#7a531e" />
      <path d="M14 4.6C18.4 8.2 23 12.4 27.4 16.6C21 19.6 7 19.6 .6 16.6C5 12.4 9.6 8.2 14 4.6Z" fill={g.url("l")} />
      <path
        d="M11.2 7C13 7.6 15 7.6 16.8 7M8.6 9.4C12 10.4 16 10.4 19.4 9.4M6 11.8C11 13.2 17 13.2 22 11.8M3.4 14.2C10 16 18 16 24.6 14.2"
        fill="none"
        stroke="#94682a"
        strokeOpacity="0.75"
        strokeWidth="0.6"
      />
      <path d="M14 4.6L9 18.2M14 4.6L19 18.2" stroke="#94682a" strokeOpacity="0.3" strokeWidth="0.5" />
      <circle cx="14" cy="4.8" r="1.2" fill="#dc2626" />
    </>
  ),
};

/**
 * Tilted festive accessory hat/crest perched on top of the Brand Logo and User Avatar.
 * @param {{ kind?: string }} props
 */
export function HolidayHat({ kind = "default" }) {
  const g = useSvgIds();
  const draw = HATS[kind];
  if (!draw) return null;
  return (
    <svg className="holiday-hat" viewBox="0 0 28 24" width="24" height="21" aria-hidden="true">
      {draw(g)}
    </svg>
  );
}

/** One 64x14 tile per season; tiles repeat along the header edge. @type {Record<string, (g: Ids) => import("react").ReactNode>} */
const TRIMS = {
  christmas: (g) => (
    <>
      <defs>
        <Linear id={g.id("s")} stops={[["0", "#ffffff"], ["0.55", "#f3faff"], ["1", "#b5dcf3"]]} />
        <Linear id={g.id("i")} stops={[["0", "#e3f4fd"], ["1", "#7cc3e8"]]} />
      </defs>
      <path d="M9 4L10.4 11.5L11.8 4ZM29 4L30.6 13.6L32.2 4ZM47 4L48.2 10.5L49.4 4ZM56 3L57.4 13L58.8 3Z" fill={g.url("i")} />
      <path d="M0 0H64V3.6C61 3.6 60.4 6.4 56.6 6.4S52 4.4 49 4.6 44.4 9.8 39.6 9.8 34.6 5 31 5 26 8 21.6 8 16.6 4.4 12.6 4.6 8.6 7 5 6.6 2.4 3.6 0 3.6Z" fill={g.url("s")} />
    </>
  ),
  tet: (g) => (
    <>
      <defs>
        <Linear id={g.id("c")} stops={[["0", "#a81414"], ["1", "#ef4444"]]} />
      </defs>
      <path d="M0 0H64V2C56 10.6 40 10.6 32 2C24 10.6 8 10.6 0 2Z" fill={g.url("c")} />
      <path d="M0 2C8 10.6 24 10.6 32 2C40 10.6 56 10.6 64 2" fill="none" stroke="#fbbf24" strokeWidth="1.2" />
      <path d="M32 2V7M0 2V7M64 2V7" stroke="#d97706" strokeWidth="0.8" />
      <path d="M30.6 7H33.4L34 13H30ZM-1.4 7H1.4L2 13H-2ZM62.6 7H65.4L66 13H62Z" fill="#f59e0b" />
      {[16, 48].map((x) => (
        <g key={x} transform={`translate(${x} 7.6) scale(0.48)`}>
          {FIVE.map((a) => (
            <path key={a} d={BLOSSOM_PETAL} transform={`rotate(${a})`} fill="#fde047" stroke="#d97706" strokeWidth="0.7" />
          ))}
          <circle r="2" fill="#b91c1c" />
        </g>
      ))}
    </>
  ),
  halloween: (g) => (
    <>
      <defs>
        <Linear id={g.id("c")} stops={[["0", "#2e1065"], ["1", "#6d28d9"]]} />
      </defs>
      <path d="M0 0H64V3C62 3 62 7.6 59.4 7.6S57 3.4 53.6 3.4 50.6 11.4 47.6 11.4 45 4 41 4 38 7 35 7 32.6 3.2 29 3.2 25.8 10 23 10 20.4 3.6 16.6 3.6 13 8.8 10 8.8 8 3 4.6 3 2 3 0 3Z" fill={g.url("c")} />
      <path d={BAT} transform="translate(35 9.4) scale(0.36)" fill="#f97316" />
      <path d="M4.6 3V9" stroke="#8b5cf6" strokeWidth="0.6" />
      <circle cx="4.6" cy="10.4" r="1.7" fill="#1e1033" />
      <path d="M1.6 8.8L4.6 10.2L7.6 8.8M1.6 12.4L4.6 10.8L7.6 12.4" fill="none" stroke="#1e1033" strokeWidth="0.6" />
    </>
  ),
  mid_autumn: (g) => (
    <>
      <defs>
        <Radial id={g.id("r")} stops={[["0", "#fecaca"], ["0.4", "#ef4444"], ["1", "#9f1414"]]} />
        <Radial id={g.id("y")} stops={[["0", "#fffbd6"], ["0.4", "#fbbf24"], ["1", "#b45309"]]} />
      </defs>
      <path d="M0 0.8C10 4.6 22 4.6 32 0.8C42 4.6 54 4.6 64 0.8" fill="none" stroke="#6366f1" strokeWidth="1.1" />
      <path d="M8 11.4V13.6M40 11.4V13.6M24 11.4V13.6" stroke="#f59e0b" strokeWidth="1.1" />
      <ellipse cx="8" cy="7.4" rx="4.2" ry="3.7" fill={g.url("r")} />
      <ellipse cx="24" cy="7.4" rx="4.2" ry="3.7" fill={g.url("y")} />
      <ellipse cx="40" cy="7.4" rx="4.2" ry="3.7" fill={g.url("r")} />
      <path d="M6.2 3.6H9.8M6.2 11.2H9.8M22.2 3.6H25.8M22.2 11.2H25.8M38.2 3.6H41.8M38.2 11.2H41.8" stroke="#92400e" strokeWidth="1" />
      <path d={starPath(56, 8, 4.8, 2)} fill="#fbbf24" stroke="#dc2626" strokeWidth="0.7" />
    </>
  ),
  summer: (g) => (
    <>
      <defs>
        <Linear id={g.id("a")} stops={[["0", "#0284c7"], ["1", "#38bdf8"]]} />
        <Linear id={g.id("b")} stops={[["0", "#7dd3fc"], ["1", "#bae6fd"]]} />
      </defs>
      <path d="M0 0H64V7C56 13.6 48 13.6 40 9C32 4.6 24 4.6 16 9C10 12.4 4 11 0 7Z" fill={g.url("b")} />
      <path d="M0 0H64V4C58 1.6 52 2.4 46 6C38 10.6 28 10.6 20 6C12 1.6 6 1.6 0 4Z" fill={g.url("a")} />
      <path d="M0 4C6 1.6 12 1.6 20 6C28 10.6 38 10.6 46 6C52 2.4 58 1.6 64 4" fill="none" stroke="#ffffff" strokeWidth="1.3" />
      <circle cx="26" cy="11" r="0.9" fill="#ffffff" />
      <circle cx="42" cy="10.6" r="0.7" fill="#ffffff" />
    </>
  ),
  teachers_day: (g) => (
    <>
      <defs>
        <Linear id={g.id("l")} stops={[["0", "#5cc27f"], ["1", "#1d7a42"]]} />
        <Radial id={g.id("f")} stops={[["0", "#fecdd3"], ["0.5", "#f43f5e"], ["1", "#9f1239"]]} />
      </defs>
      <path d="M0 1C8 8.6 24 8.6 32 1C40 8.6 56 8.6 64 1" fill="none" stroke="#1d7a42" strokeWidth="1.2" />
      {[
        { x: 5, y: 4.4, a: 40 },
        { x: 10, y: 6.2, a: 160 },
        { x: 22, y: 6.2, a: 20 },
        { x: 27, y: 4.4, a: 140 },
        { x: 37, y: 4.4, a: 40 },
        { x: 42, y: 6.2, a: 160 },
        { x: 54, y: 6.2, a: 20 },
        { x: 59, y: 4.4, a: 140 },
      ].map((l) => (
        <path key={l.x} d="M0 0C2-2.6 5-2.6 7 0C5 2.6 2 2.6 0 0Z" transform={`translate(${l.x} ${l.y}) rotate(${l.a})`} fill={g.url("l")} />
      ))}
      <circle cx="16" cy="7.6" r="3.6" fill={g.url("f")} />
      <path d="M14 7.8C15 9.6 18 9 17.6 7C17 5.6 15 6.2 15.6 7.6" fill="none" stroke="#ffe4e6" strokeWidth="0.6" />
      <circle cx="48" cy="7.6" r="3.4" fill="#fde047" stroke="#d99a1c" strokeWidth="0.5" />
      <circle cx="48" cy="7.6" r="1.4" fill="#92400e" />
    </>
  ),
  national_day: (g) => (
    <>
      <defs>
        <Linear id={g.id("r")} stops={[["0", "#b91c1c"], ["1", "#ef4444"]]} />
        <Linear id={g.id("y")} stops={[["0", "#f59e0b"], ["1", "#fde047"]]} />
      </defs>
      <path d="M2 1H20L11 13.4ZM44 1H62L53 13.4Z" fill={g.url("r")} />
      <path d="M23 1H41L32 13.4Z" fill={g.url("y")} />
      <path d={`${starPath(11, 5, 3, 1.2)}${starPath(53, 5, 3, 1.2)}`} fill="#fde047" />
      <path d={starPath(32, 5, 3, 1.2)} fill="#c81e1e" />
      <path d="M0 1H64" stroke="#8f1414" strokeWidth="1.6" />
    </>
  ),
};

/**
 * Full-width hanging decorative border strip attached beneath the sticky top header.
 * @param {{ kind?: string }} props
 */
export function HolidayHeaderTrim({ kind = "default" }) {
  const g = useSvgIds();
  const draw = TRIMS[kind];
  if (!draw) return null;
  return (
    <div className="holiday-header-trim" aria-hidden="true">
      <svg width="100%" height="14" aria-hidden="true">
        <defs>
          <pattern id={g.id("tile")} width="64" height="14" patternUnits="userSpaceOnUse">
            {draw(g)}
          </pattern>
        </defs>
        <rect width="100%" height="14" fill={g.url("tile")} />
      </svg>
    </div>
  );
}
