// Hand-crafted vector SVG emblems, avatar/logo hats, hanging header trims, and hero scenes
// for every seasonal / holiday theme so the whole interface transforms richly like a festival portal.

/**
 * Compact 16-24px emblem icon for badges, buttons, and studio cards.
 * @param {{ kind?: string, size?: number, className?: string }} props
 */
export function HolidayEmblem({ kind = "default", size = 18, className = "" }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: /** @type {const} */ ("round"),
    strokeLinejoin: /** @type {const} */ ("round"),
    className,
  };

  if (kind === "tet") {
    return (
      <svg {...common} aria-hidden="true">
        <path d="M12 2v3" stroke="#b91c1c" />
        <ellipse cx="12" cy="11.5" rx="6" ry="6.5" fill="#dc2626" stroke="#991b1b" />
        <path d="M9 5.5c-1.5 2-1.5 10 0 12M15 5.5c1.5 2 1.5 10 0 12" stroke="#fde047" strokeWidth="1.4" />
        <path d="M8.5 5.2h7M8.5 17.8h7" stroke="#f59e0b" strokeWidth="2.2" />
        <path d="M10.5 18v3M12 18v4M13.5 18v3" stroke="#eab308" strokeWidth="1.5" />
      </svg>
    );
  }
  if (kind === "summer") {
    return (
      <svg {...common} aria-hidden="true">
        <circle cx="12" cy="12" r="4.5" fill="#fbbf24" stroke="#d97706" />
        <path d="M12 2v2.5M12 19.5V22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M2 12h2.5M19.5 12H22M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" stroke="#0284c7" />
      </svg>
    );
  }
  if (kind === "national_day") {
    return (
      <svg {...common} aria-hidden="true">
        <rect x="3" y="4" width="18" height="14" rx="2.5" fill="#be123c" stroke="#9f1239" />
        <path d="M12 7.2l1.2 2.6 2.8.3-2.1 1.9.6 2.8-2.5-1.5-2.5 1.5.6-2.8-2.1-1.9 2.8-.3z" fill="#facc15" stroke="#eab308" strokeWidth="1.1" />
        <path d="M3 18v3" stroke="#9f1239" />
      </svg>
    );
  }
  if (kind === "mid_autumn") {
    return (
      <svg {...common} aria-hidden="true">
        <path d="M15.5 4.2A7.5 7.5 0 1 0 19.8 16a6.2 6.2 0 0 1-4.3-11.8z" fill="#fbbf24" stroke="#b45309" />
        <path d="M16.5 7l.7 1.6 1.7.2-1.3 1.1.4 1.7-1.5-.9-1.5.9.4-1.7-1.3-1.1 1.7-.2z" fill="#fde047" stroke="#d97706" strokeWidth="1.1" />
      </svg>
    );
  }
  if (kind === "halloween") {
    return (
      <svg {...common} aria-hidden="true">
        <path d="M12 4c0-1.5 1-2.2 2-2.2" stroke="#15803d" strokeWidth="2" />
        <ellipse cx="12" cy="13.5" rx="7.5" ry="6.2" fill="#ea580c" stroke="#7c2d12" />
        <path d="M12 7.4v12.2M8.2 8c-1 2.8-1 8.2 0 11M15.8 8c1 2.8 1 8.2 0 11" stroke="#9a3412" strokeWidth="1.2" />
        <path d="M8.5 12l1.6-1.4 1.1 1.4zM15.5 12l-1.6-1.4-1.1 1.4z" fill="#fef08a" stroke="none" />
        <path d="M9 15.8c1 .9 5 .9 6 0" stroke="#fef08a" strokeWidth="1.5" />
      </svg>
    );
  }
  if (kind === "teachers_day") {
    return (
      <svg {...common} aria-hidden="true">
        <path d="M3 6.5c3-1 6-.5 9 1.5 3-2 6-2.5 9-1.5v12c-3-1-6-.5-9 1.5-3-2-6-2.5-9-1.5z" fill="#dbeafe" stroke="#1e40af" />
        <path d="M12 8v12" stroke="#1e40af" />
        <circle cx="12" cy="5" r="2.2" fill="#f59e0b" stroke="#b45309" />
      </svg>
    );
  }
  if (kind === "christmas") {
    return (
      <svg {...common} aria-hidden="true">
        <path d="M12 3l4.5 6h-2.2l3.4 4.8h-2.5l3 4.2H5.8l3-4.2H6.3L9.7 9H7.5z" fill="#16a34a" stroke="#14532d" />
        <path d="M12 18v3.5" stroke="#92400e" strokeWidth="2.4" />
        <circle cx="12" cy="3" r="1.4" fill="#facc15" stroke="#ca8a04" strokeWidth="1" />
        <circle cx="10.2" cy="12" r="1" fill="#dc2626" stroke="none" />
        <circle cx="13.8" cy="15.2" r="1" fill="#dc2626" stroke="none" />
      </svg>
    );
  }
  return (
    <svg {...common} aria-hidden="true">
      <rect x="6" y="6" width="12" height="12" rx="2.5" />
      <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
      <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
    </svg>
  );
}

/**
 * Tilted festive accessory hat/crest perched on top of the Brand Logo and User Avatar.
 * @param {{ kind?: string }} props
 */
export function HolidayHat({ kind = "default" }) {
  if (!kind || kind === "default") return null;

  if (kind === "christmas") {
    return (
      <svg className="holiday-hat" viewBox="0 0 28 24" width="22" height="19" aria-hidden="true">
        <path d="M4 17C5 9 11 4 21 5c-1 3-3 5-5 6l4 6H4z" fill="#dc2626" stroke="#991b1b" strokeWidth="1.2" />
        <circle cx="22.5" cy="5.5" r="3" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
        <rect x="2.5" y="15.5" width="19" height="4.5" rx="2.2" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
      </svg>
    );
  }
  if (kind === "tet") {
    return (
      <svg className="holiday-hat" viewBox="0 0 28 24" width="22" height="19" aria-hidden="true">
        <path d="M5 17c0-6 4-10 9-10s9 4 9 10H5z" fill="#dc2626" stroke="#991b1b" strokeWidth="1.2" />
        <path d="M7 13h14M9 10h10" stroke="#facc15" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="14" cy="13" r="2.6" fill="#facc15" stroke="#b45309" strokeWidth="1" />
        <rect x="4" y="16" width="20" height="3.5" rx="1.7" fill="#b45309" />
      </svg>
    );
  }
  if (kind === "halloween") {
    return (
      <svg className="holiday-hat" viewBox="0 0 28 24" width="22" height="19" aria-hidden="true">
        <path d="M14 2l6 14H8l6-14z" fill="#4c1d95" stroke="#2e1065" strokeWidth="1.2" />
        <path d="M3 16c6-1.8 16-1.8 22 0-4 2.5-18 2.5-22 0z" fill="#3b0764" stroke="#2e1065" strokeWidth="1.1" />
        <rect x="9.8" y="12.6" width="8.4" height="2.6" fill="#f97316" />
        <rect x="12.6" y="12.2" width="2.8" height="3.2" fill="none" stroke="#fef08a" strokeWidth="1" />
      </svg>
    );
  }
  if (kind === "mid_autumn") {
    return (
      <svg className="holiday-hat" viewBox="0 0 28 24" width="22" height="19" aria-hidden="true">
        <path d="M9 16L7 5c2.5 1 4.2 4 4.5 10M19 16l2-11c-2.5 1-4.2 4-4.5 10" fill="#fef3c7" stroke="#d97706" strokeWidth="1.3" />
        <circle cx="14" cy="16.5" r="4" fill="#f59e0b" stroke="#b45309" strokeWidth="1.1" />
        <path d="M14 14l.7 1.4 1.5.2-1.1 1 .3 1.5-1.4-.8-1.4.8.3-1.5-1.1-1 1.5-.2z" fill="#fef08a" />
      </svg>
    );
  }
  if (kind === "summer") {
    return (
      <svg className="holiday-hat" viewBox="0 0 28 24" width="22" height="19" aria-hidden="true">
        <circle cx="14" cy="11" r="6" fill="#fbbf24" stroke="#d97706" strokeWidth="1.3" />
        <path d="M4 15.5c4-2 16-2 20 0-3 2.5-17 2.5-20 0z" fill="#0284c7" stroke="#075985" strokeWidth="1.1" />
      </svg>
    );
  }
  if (kind === "teachers_day") {
    return (
      <svg className="holiday-hat" viewBox="0 0 28 24" width="22" height="19" aria-hidden="true">
        <polygon points="14,3 25,9 14,15 3,9" fill="#1e3a8a" stroke="#172554" strokeWidth="1.2" />
        <path d="M8 12v5c3.5 2 8.5 2 12 0v-5" fill="#1e40af" stroke="#172554" strokeWidth="1.1" />
        <path d="M23 10v6" stroke="#facc15" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="23" cy="17" r="1.6" fill="#f59e0b" />
      </svg>
    );
  }
  if (kind === "national_day") {
    return (
      <svg className="holiday-hat" viewBox="0 0 28 24" width="22" height="19" aria-hidden="true">
        <circle cx="14" cy="12" r="7.5" fill="#be123c" stroke="#9f1239" strokeWidth="1.2" />
        <path d="M14 7l1.3 2.8 3.1.4-2.3 2.1.6 3.1-2.7-1.5-2.7 1.5.6-3.1-2.3-2.1 3.1-.4z" fill="#facc15" />
      </svg>
    );
  }
  return null;
}

/**
 * Full-width hanging decorative border strip attached beneath the sticky top header.
 * Mimics the snow-draped header trim in winter or scalloped festival garlands in other seasons.
 * @param {{ kind?: string }} props
 */
export function HolidayHeaderTrim({ kind = "default" }) {
  if (!kind || kind === "default") return null;

  const patternId = `trim-${kind}`;
  const isSnow = kind === "christmas";
  const isSpooky = kind === "halloween";
  const isWave = kind === "summer";

  const fill = isSnow
    ? "#ffffff"
    : isSpooky
      ? "#4c1d95"
      : isWave
        ? "#e0f2fe"
        : kind === "tet"
          ? "#dc2626"
          : kind === "national_day"
            ? "#be123c"
            : kind === "mid_autumn"
              ? "#3730a3"
              : "#1e40af";

  const edge = isSnow
    ? "#bae6fd"
    : isSpooky
      ? "#f97316"
      : isWave
        ? "#38bdf8"
        : "#facc15";

  return (
    <div className="holiday-header-trim" aria-hidden="true">
      <svg width="100%" height="14" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <pattern id={patternId} width="64" height="14" patternUnits="userSpaceOnUse">
            {isSnow ? (
              <>
                <path d="M0 0 H64 V4 C56 12 46 3 38 10 C28 15 20 3 12 9 C5 13 2 5 0 4 Z" fill={fill} />
                <path d="M0 4 C2 5 5 13 12 9 C20 3 28 15 38 10 C46 3 56 12 64 4" fill="none" stroke={edge} strokeWidth="1.5" />
              </>
            ) : isSpooky ? (
              <>
                <path d="M0 0 H64 V3 Q56 13 48 3 Q40 11 32 4 Q24 14 16 3 Q8 11 0 3 Z" fill={fill} />
                <path d="M0 3 Q8 11 16 3 Q24 14 32 4 Q40 11 48 3 Q56 13 64 3" fill="none" stroke={edge} strokeWidth="1.4" />
              </>
            ) : isWave ? (
              <>
                <path d="M0 0 H64 V5 Q48 13 32 6 Q16 0 0 6 Z" fill={fill} />
                <path d="M0 6 Q16 0 32 6 Q48 13 64 5" fill="none" stroke={edge} strokeWidth="1.5" />
              </>
            ) : (
              <>
                <path d="M0 0 H64 V3 Q48 13 32 3 Q16 13 0 3 Z" fill={fill} />
                <path d="M0 3 Q16 13 32 3 Q48 13 64 3" fill="none" stroke={edge} strokeWidth="1.5" />
                <circle cx="16" cy="9.5" r="1.8" fill={edge} />
                <circle cx="48" cy="9.5" r="1.8" fill={edge} />
              </>
            )}
          </pattern>
        </defs>
        <rect width="100%" height="14" fill={`url(#${patternId})`} />
      </svg>
    </div>
  );
}

/**
 * Rich multi-element illustrated right-side scene inside the Festive Countdown Hero Banner.
 * @param {{ kind?: string }} props
 */
export function HolidayIllustration({ kind = "default" }) {
  if (kind === "christmas") {
    return (
      <svg className="holiday-hero-art" viewBox="0 0 240 140" aria-hidden="true">
        {/* Soft snow hills */}
        <path d="M0 124 Q65 104 135 120 T240 116 V140 H0 Z" fill="#e2e8f0" />
        <path d="M18 128 Q90 112 165 126 T240 122 V140 H0 Z" fill="#ffffff" />
        {/* Pine tree */}
        <rect x="150" y="96" width="12" height="22" rx="2" fill="#78350f" />
        <polygon points="156,18 192,60 120,60" fill="#15803d" />
        <polygon points="156,36 198,82 114,82" fill="#166534" />
        <polygon points="156,56 204,104 108,104" fill="#14532d" />
        {/* Star atop tree */}
        <path d="M156 10l2.4 5.2 5.6.7-4.1 3.8 1 5.6-4.9-2.7-4.9 2.7 1-5.6-4.1-3.8 5.6-.7z" fill="#facc15" />
        {/* Ornaments */}
        <circle cx="144" cy="54" r="3.2" fill="#ef4444" />
        <circle cx="168" cy="68" r="3.4" fill="#facc15" />
        <circle cx="136" cy="86" r="3.4" fill="#38bdf8" />
        <circle cx="176" cy="92" r="3.2" fill="#ef4444" />
        <circle cx="155" cy="80" r="3" fill="#f97316" />
        {/* Gift boxes */}
        <rect x="176" y="102" width="24" height="22" rx="3" fill="#dc2626" />
        <rect x="186" y="102" width="4" height="22" fill="#facc15" />
        <rect x="176" y="110" width="24" height="4" fill="#facc15" />
        <rect x="204" y="108" width="20" height="16" rx="3" fill="#2563eb" />
        <rect x="212" y="108" width="4" height="16" fill="#fde047" />
        {/* Cute Snowman */}
        <circle cx="72" cy="100" r="22" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
        <circle cx="72" cy="68" r="15.5" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
        {/* Snowman scarf */}
        <path d="M58 80 Q72 86 86 80 L84 86 Q72 91 60 86 Z" fill="#dc2626" />
        <path d="M77 82 L82 99 L74 99 Z" fill="#b91c1c" />
        {/* Snowman face */}
        <circle cx="66.5" cy="65" r="2" fill="#1e293b" />
        <circle cx="77.5" cy="65" r="2" fill="#1e293b" />
        <polygon points="72,68 85,71 72,73" fill="#f97316" />
        <circle cx="72" cy="94" r="2.2" fill="#1e293b" />
        <circle cx="72" cy="104" r="2.2" fill="#1e293b" />
        {/* Snowman Santa hat */}
        <path d="M58 56 C60 41 72 36 86 42 C82 47 80 51 84 56 Z" fill="#dc2626" />
        <rect x="55" y="53" width="32" height="6.5" rx="3.2" fill="#ffffff" />
        <circle cx="88" cy="43" r="3.6" fill="#ffffff" />
        {/* Twinkling snowflakes */}
        <circle cx="32" cy="34" r="2.5" fill="#ffffff" opacity="0.8" />
        <circle cx="114" cy="28" r="2" fill="#bae6fd" opacity="0.9" />
        <circle cx="212" cy="38" r="2.5" fill="#ffffff" opacity="0.85" />
      </svg>
    );
  }

  if (kind === "tet") {
    return (
      <svg className="holiday-hero-art" viewBox="0 0 240 140" aria-hidden="true">
        {/* Firework bursts */}
        <circle cx="52" cy="32" r="2.5" fill="#fde047" />
        <path d="M52 16v8M52 40v8M36 32h8M60 32h8M41 21l5 5M58 38l5 5M63 21l-5 5M46 38l-5 5" stroke="#fde047" strokeWidth="1.6" strokeLinecap="round" />
        {/* Apricot branch & blossoms */}
        <path d="M18 118 Q68 80 126 52 Q164 34 218 46" fill="none" stroke="#78350f" strokeWidth="5" strokeLinecap="round" />
        <path d="M84 72 Q105 42 128 24" fill="none" stroke="#78350f" strokeWidth="3.5" strokeLinecap="round" />
        {[
          [94, 48],
          [124, 26],
          [148, 44],
          [176, 36],
          [206, 46],
          [72, 78],
          [126, 62],
        ].map(([cx, cy]) => (
          <g key={`${cx}-${cy}`} transform={`translate(${cx},${cy})`}>
            <circle cx="0" cy="-5" r="4.2" fill="#facc15" />
            <circle cx="5" cy="-1.5" r="4.2" fill="#facc15" />
            <circle cx="3" cy="4.2" r="4.2" fill="#facc15" />
            <circle cx="-3" cy="4.2" r="4.2" fill="#facc15" />
            <circle cx="-5" cy="-1.5" r="4.2" fill="#facc15" />
            <circle cx="0" cy="0" r="2.6" fill="#dc2626" />
          </g>
        ))}
        {/* Red silk lantern */}
        <line x1="192" y1="0" x2="192" y2="24" stroke="#facc15" strokeWidth="2" />
        <ellipse cx="192" cy="54" rx="22" ry="26" fill="#dc2626" stroke="#facc15" strokeWidth="2" />
        <path d="M180 30 Q192 54 180 78M204 30 Q192 54 204 78" fill="none" stroke="#fde047" strokeWidth="1.4" />
        <rect x="180" y="26" width="24" height="5" rx="2" fill="#f59e0b" />
        <rect x="180" y="78" width="24" height="5" rx="2" fill="#f59e0b" />
        <path d="M186 83v16M192 83v20M198 83v16" stroke="#facc15" strokeWidth="2" strokeLinecap="round" />
        {/* Bánh Chưng + Lì Xì */}
        <rect x="94" y="96" width="38" height="32" rx="4" fill="#15803d" stroke="#86efac" strokeWidth="1.5" />
        <path d="M113 96v32M94 112h38" stroke="#fef08a" strokeWidth="2.4" />
        <rect x="140" y="100" width="22" height="30" rx="3" fill="#ef4444" stroke="#fde047" strokeWidth="1.4" />
        <circle cx="151" cy="113" r="5" fill="#facc15" />
      </svg>
    );
  }

  if (kind === "halloween") {
    return (
      <svg className="holiday-hero-art" viewBox="0 0 240 140" aria-hidden="true">
        {/* Moon & bats */}
        <circle cx="176" cy="40" r="24" fill="#fef08a" opacity="0.92" />
        <path d="M40 34 Q52 24 62 34 Q72 24 84 34 Q72 38 62 42 Q52 38 40 34Z" fill="#1e1b4b" />
        <path d="M112 24 Q120 17 128 24 Q136 17 144 24 Q136 27 128 30 Q120 27 112 24Z" fill="#1e1b4b" />
        {/* Hill */}
        <path d="M0 122 Q120 96 240 124 V140 H0 Z" fill="#1e0a3c" />
        {/* Cute friendly ghost */}
        <path d="M62 114 V74 C62 56 96 56 96 74 V114 L88 107 L79 114 L70 107 Z" fill="#f8fafc" />
        <circle cx="73" cy="74" r="2.8" fill="#1e1b4b" />
        <circle cx="85" cy="74" r="2.8" fill="#1e1b4b" />
        <ellipse cx="79" cy="82" rx="3.2" ry="2.2" fill="#f97316" />
        {/* Glowing Jack-o'-lantern */}
        <path d="M148 70 C148 62 154 58 158 58" stroke="#16a34a" strokeWidth="4" strokeLinecap="round" fill="none" />
        <ellipse cx="148" cy="100" rx="34" ry="26" fill="#ea580c" stroke="#9a3412" strokeWidth="2" />
        <ellipse cx="148" cy="100" rx="18" ry="25" fill="#f97316" />
        <polygon points="131,94 140,86 144,96" fill="#fef08a" />
        <polygon points="165,94 156,86 152,96" fill="#fef08a" />
        <path d="M132 108 Q148 120 164 108 L160 114 L152 111 L148 116 L144 111 L136 114 Z" fill="#fef08a" />
      </svg>
    );
  }

  if (kind === "mid_autumn") {
    return (
      <svg className="holiday-hero-art" viewBox="0 0 240 140" aria-hidden="true">
        {/* Giant Full Moon */}
        <circle cx="164" cy="56" r="40" fill="#fde68a" />
        <circle cx="154" cy="48" r="10" fill="#fcd34d" opacity="0.6" />
        <circle cx="178" cy="68" r="6" fill="#fcd34d" opacity="0.5" />
        {/* Star Lantern (Đèn ông sao) */}
        <line x1="68" y1="0" x2="68" y2="34" stroke="#fde047" strokeWidth="2" />
        <circle cx="68" cy="66" r="30" fill="none" stroke="#f59e0b" strokeWidth="2.5" />
        <path d="M68 34 L77 56 L100 58 L82 72 L88 94 L68 81 L48 94 L54 72 L36 58 L59 56 Z" fill="#ef4444" stroke="#fde047" strokeWidth="2" />
        <circle cx="68" cy="66" r="6" fill="#fde047" />
        {/* Clouds */}
        <path d="M110 114 Q126 100 144 108 Q162 96 180 108 Q196 104 206 116 H110 Z" fill="#e0e7ff" opacity="0.85" />
        {/* Mooncake */}
        <circle cx="188" cy="112" r="16" fill="#d97706" stroke="#fde68a" strokeWidth="2" />
        <circle cx="188" cy="112" r="10" fill="none" stroke="#fef3c7" strokeWidth="1.4" strokeDasharray="3 2" />
      </svg>
    );
  }

  if (kind === "summer") {
    return (
      <svg className="holiday-hero-art" viewBox="0 0 240 140" aria-hidden="true">
        {/* Bright Sun */}
        <circle cx="172" cy="46" r="24" fill="#fbbf24" />
        <circle cx="172" cy="46" r="32" fill="#fde047" opacity="0.25" />
        {/* Palm Tree */}
        <path d="M58 124 Q64 84 82 54" fill="none" stroke="#92400e" strokeWidth="8" strokeLinecap="round" />
        <path d="M82 54 Q52 38 34 56 Q62 56 82 54Z" fill="#16a34a" />
        <path d="M82 54 Q70 24 48 26 Q68 42 82 54Z" fill="#22c55e" />
        <path d="M82 54 Q108 28 124 44 Q100 48 82 54Z" fill="#16a34a" />
        <path d="M82 54 Q112 52 122 72 Q98 64 82 54Z" fill="#15803d" />
        {/* Ocean waves */}
        <path d="M0 112 Q40 98 80 112 T160 112 T240 112 V140 H0 Z" fill="#0284c7" />
        <path d="M0 124 Q45 112 90 124 T180 124 T240 124 V140 H0 Z" fill="#38bdf8" />
        {/* Sailboat */}
        <polygon points="146,104 146,66 176,96" fill="#ffffff" />
        <polygon points="142,104 142,74 122,98" fill="#fef08a" />
        <path d="M118 104 H180 L170 116 H128 Z" fill="#ef4444" />
      </svg>
    );
  }

  if (kind === "teachers_day") {
    return (
      <svg className="holiday-hero-art" viewBox="0 0 240 140" aria-hidden="true">
        {/* Blackboard */}
        <rect x="70" y="20" width="144" height="84" rx="8" fill="#064e3b" stroke="#d97706" strokeWidth="4" />
        <text x="142" y="54" textAnchor="middle" fill="#fef08a" fontSize="15" fontWeight="700" fontFamily="sans-serif">
          20 / 11
        </text>
        <text x="142" y="76" textAnchor="middle" fill="#d1fae5" fontSize="11" fontFamily="sans-serif">
          Tri ân Thầy Cô FPTU
        </text>
        {/* Sunflower */}
        <line x1="56" y1="74" x2="56" y2="128" stroke="#16a34a" strokeWidth="4" />
        <g transform="translate(56,64)">
          {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
            <ellipse key={deg} cx="0" cy="-16" rx="4.5" ry="9" fill="#facc15" transform={`rotate(${deg})`} />
          ))}
          <circle cx="0" cy="0" r="10" fill="#78350f" />
        </g>
        {/* Open book */}
        <path d="M108 114 Q142 104 176 114 V132 Q142 122 108 132 Z" fill="#ffffff" stroke="#93c5fd" strokeWidth="2" />
        <line x1="142" y1="108" x2="142" y2="128" stroke="#3b82f6" strokeWidth="2" />
      </svg>
    );
  }

  if (kind === "national_day") {
    return (
      <svg className="holiday-hero-art" viewBox="0 0 240 140" aria-hidden="true">
        {/* Fireworks */}
        <circle cx="62" cy="34" r="3" fill="#fde047" />
        <path d="M62 16v10M62 42v10M44 34h10M70 34h10M49 21l7 7M68 40l7 7M75 21l-7 7M56 40l-7 7" stroke="#fde047" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="198" cy="30" r="2.5" fill="#fde047" />
        <path d="M198 16v8M198 36v8M184 30h8M204 30h8" stroke="#fde047" strokeWidth="1.6" strokeLinecap="round" />
        {/* Flagpole & Waving Red Flag with Golden Star */}
        <rect x="86" y="22" width="5" height="106" rx="2.5" fill="#fde047" />
        <path d="M91 26 C122 18 148 34 182 26 V82 C148 90 122 74 91 82 Z" fill="#dc2626" stroke="#fde047" strokeWidth="1.5" />
        <path d="M136 39l4 9 9.5 1-7 6.5 1.8 9.5-8.3-4.6-8.3 4.6 1.8-9.5-7-6.5 9.5-1z" fill="#facc15" />
        {/* Lotus base */}
        <ellipse cx="142" cy="128" rx="68" ry="10" fill="#9f1239" opacity="0.65" />
      </svg>
    );
  }

  return null;
}
