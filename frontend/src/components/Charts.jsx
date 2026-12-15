// Small SVG charts: axis, value on hover, a text alternative for screen readers. No chart package.
// <Chart c={…} /> draws one item of GET /reports/:id — the kind was chosen from the data shape (charts.mjs), not by taste:
// line/area = time · bar = few groups · hbar = many or long names · donut = share of ≤ 6 parts · stacked = two splits ·
// funnel = steps of a status · heatmap = weekday × hour · progress = value against a target · histogram = spread of a measure.
import { CountUp } from "./Motion.jsx";

const W = 640;
const H = 220;
const P = { l: 48, r: 12, t: 12, b: 28 };
function nice(max) {
  const p = 10 ** Math.floor(Math.log10(max || 1));
  return [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= max) ?? max;
}
const text = (v) => new Intl.NumberFormat("vi-VN", { notation: Math.abs(v) >= 1e5 ? "compact" : "standard", maximumFractionDigits: 1 }).format(v);
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : "0%");
const say = (title, pts) => `${title}: ${pts.map((p) => `${p.label} ${text(p.value ?? (p.values ?? []).reduce((a, x) => a + x, 0))}`).join(", ")}`;
const Empty = () => <p className="empty">Chưa có số liệu cho biểu đồ này.</p>;
function Figure({ title, unit = "", why = "", children }) {
  return (
    <figure className="chart">
      <figcaption title={why}>{title}{unit ? ` (${unit})` : ""}</figcaption>
      {children}
    </figure>
  );
}
function Frame({ title, points, unit = "", limit = undefined, why, stacked = false, draw }) {
  if (!points.length) return <Figure title={title} unit={unit} why={why}><Empty /></Figure>;
  const values = points.map((p) => (p.values ? (stacked ? p.values.reduce((a, x) => a + x, 0) : Math.max(...p.values)) : p.value));
  const min = Math.min(0, ...values);
  const top = nice(Math.max(...values, limit ?? 0, 1));
  const w = (W - P.l - P.r) / points.length;
  const y = (v) => P.t + (1 - (v - min) / (top - min || 1)) * (H - P.t - P.b);
  const x = (i) => P.l + (i + 0.5) * w;
  const every = Math.ceil(points.length / 8);
  const keyed = points.map((p, idx) => ({ ...p, _k: `${p.label}-${idx}` }));
  return (
    <Figure title={title} unit={unit} why={why}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={say(title, points)}>
        {[min, (min + top) / 2, top].map((t) => <g key={t}><line className="grid" x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} /><text x={P.l - 6} y={y(t) + 4} textAnchor="end">{text(t)}</text></g>)}
        <g className="grow">{draw({ x, y, w, keyed })}</g>
        {keyed.map((p, idx) => idx % every === 0 && <text key={p._k} x={x(idx)} y={H - 8} textAnchor="middle">{p.label}</text>)}
      </svg>
    </Figure>
  );
}
const Legend = ({ names }) => <ul className="legend">{names.map((n, i) => <li key={n}><i className={`s${i % 6}`} />{n}</li>)}</ul>;

/** limit = a safety threshold drawn as a dashed line; points above it are marked. series + points[].values = several lines */
export function LineChart({ title, points, unit = "", limit = undefined, why, series = undefined, area = false }) {
  const lines = series ?? [null];
  return (
    <>
      <Frame title={title} points={points} unit={unit} limit={limit} why={why} draw={({ x, y, keyed }) => (
        <>
          {limit !== undefined && <line className="limit" x1={P.l} x2={W - P.r} y1={y(limit)} y2={y(limit)} />}
          {lines.map((s, k) => {
            const v = (p) => (s === null ? p.value : p.values[k]);
            const d = keyed.map((p, i) => `${x(i)},${y(v(p))}`).join(" ");
            return (
              <g key={s ?? "one"} className={`s${k % 6}`}>
                {area && <polygon className="area" points={`${x(0)},${y(0)} ${d} ${x(keyed.length - 1)},${y(0)}`} />}
                <polyline className="line" points={d} />
                {keyed.map((p, i) => <circle key={p._k} className={limit !== undefined && v(p) > limit ? "over" : ""} cx={x(i)} cy={y(v(p))} r="4"><title>{`${s ? `${s} · ` : ""}${p.label}: ${text(v(p))}`}</title></circle>)}
              </g>
            );
          })}
        </>
      )} />
      {series && <Legend names={series} />}
    </>
  );
}
export function BarChart({ title, points, unit = "", why, tight = false }) {
  return (
    <Frame title={title} points={points} unit={unit} why={why} draw={({ x, y, w, keyed }) => keyed.map((p, i) => (
      <rect key={p._k} className="column" x={x(i) - w * (tight ? 0.5 : 0.32)} width={w * (tight ? 0.98 : 0.64)} y={Math.min(y(p.value), y(0))} height={Math.abs(y(p.value) - y(0))} rx="2"><title>{`${p.label}: ${text(p.value)}`}</title></rect>
    ))} />
  );
}
export function StackedBar({ title, points, series, unit = "", why }) {
  return (
    <>
      <Frame title={title} points={points} unit={unit} why={why} stacked draw={({ x, y, w, keyed }) => keyed.map((p, i) => {
        let acc = 0;
        const vals = p.values.map((v, k) => ({ v, k, _sk: `${p._k}-${series[k] ?? k}` }));
        return vals.map(({ v, k, _sk }) => {
          const y0 = y(acc);
          acc += v;
          return <rect key={_sk} className={`column s${k % 6}`} x={x(i) - w * 0.32} width={w * 0.64} y={y(acc)} height={Math.max(0, y0 - y(acc))}><title>{`${p.label} · ${series[k]}: ${text(v)}`}</title></rect>;
        });
      })} />
      <Legend names={series} />
    </>
  );
}
/** many groups or long names: one horizontal bar per row, biggest first */
export function HBar({ title, points, unit = "", why }) {
  if (!points.length) return <Figure title={title} unit={unit} why={why}><Empty /></Figure>;
  const max = Math.max(...points.map((p) => p.value), 1);
  return (
    <Figure title={title} unit={unit} why={why}>
      <ul className="hbar" role="img" aria-label={say(title, points)}>
        {points.map((p) => <li key={p.label}><span>{p.label}</span><i style={/** @type {import("react").CSSProperties} */ ({ "--w": p.value / max })} /><b>{text(p.value)}</b></li>)}
      </ul>
    </Figure>
  );
}
/** share of a whole, at most 6 parts: the % is written next to every part */
export function Donut({ title, points, unit = "", why }) {
  const total = points.reduce((a, p) => a + p.value, 0);
  if (!total) return <Figure title={title} unit={unit} why={why}><Empty /></Figure>;
  let a = 0;
  const arc = (v) => {
    const s = a;
    a += v / total;
    const p = (t) => [80 + 60 * Math.sin(2 * Math.PI * t), 80 - 60 * Math.cos(2 * Math.PI * t)];
    const [x1, y1] = p(s);
    const [x2, y2] = p(Math.min(a, 0.9999));
    return `M${x1},${y1} A60,60 0 ${a - s > 0.5 ? 1 : 0} 1 ${x2},${y2}`;
  };
  return (
    <Figure title={title} unit={unit} why={why}>
      <div className="donut">
        <svg viewBox="0 0 160 160" role="img" aria-label={`${title}: ${points.map((p) => `${p.label} ${pct(p.value, total)}`).join(", ")}`}>
          <g className="grow">{points.map((p, i) => p.value > 0 && <path key={p.label} className={`s${i % 6}`} d={arc(p.value)}><title>{`${p.label}: ${text(p.value)} (${pct(p.value, total)})`}</title></path>)}</g>
          <text x="80" y="86" textAnchor="middle" className="total">{text(total)}</text>
        </svg>
        <ul className="legend">{points.map((p, i) => <li key={p.label}><i className={`s${i % 6}`} />{p.label} <b>{pct(p.value, total)}</b></li>)}</ul>
      </div>
    </Figure>
  );
}
/** how many reached each step of a status (first step = 100%) */
export function Funnel({ title, points, why }) {
  const first = points[0]?.value ?? 0;
  if (!first) return <Figure title={title} why={why}><Empty /></Figure>;
  return (
    <Figure title={title} why={why}>
      <ol className="funnel" role="img" aria-label={say(title, points)}>
        {points.map((p) => <li key={p.label}><i style={/** @type {import("react").CSSProperties} */ ({ "--w": p.value / first })} /><span>{p.label}</span><b>{text(p.value)} · {pct(p.value, first)}</b></li>)}
      </ol>
    </Figure>
  );
}
const DAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
/** weekday × hour: darker = busier (last 90 days) */
export function Heatmap({ title, cells, why }) {
  const max = Math.max(1, ...cells.flat());
  if (!cells.flat().some(Boolean)) return <Figure title={title} why={why}><Empty /></Figure>;
  const busy = cells.flatMap((r, d) => r.map((v, h) => ({ v, d, h }))).sort((a, b) => b.v - a.v)[0];
  return (
    <Figure title={title} why={why}>
      <div className="heat" role="img" aria-label={`${title}: đông nhất ${DAYS[busy.d]} ${busy.h}:00 (${busy.v})`}>
        {cells.map((row, d) => {
          const day = DAYS[d];
          const hours = row.map((v, h) => ({ v, h, hk: `${day}-h${h}` }));
          return <div key={day} className="hrow"><span>{day}</span>{hours.map(({ v, h, hk }) => <i key={hk} style={/** @type {import("react").CSSProperties} */ ({ "--k": v / max })} title={`${day} ${h}:00 — ${v}`} />)}</div>;
        })}
        <div className="hrow axis"><span />{Array.from({ length: 24 }, (_, h) => ({ h, ak: `ax-${h}` })).map(({ h, ak }) => <small key={ak}>{h % 6 ? "" : `${h}h`}</small>)}</div>
      </div>
    </Figure>
  );
}
/** a value against its target: the bar fills, the target is a mark */
export function Progress({ title, value, target, unit = "", why }) {
  const k = target ? Math.min(1.2, value / target) : 0;
  return (
    <Figure title={title} unit={unit} why={why}>
      <div className="progress" role="img" aria-label={`${title}: ${text(value)} / ${text(target ?? 0)} (${pct(value, target)})`}>
        <div className="track"><i style={/** @type {import("react").CSSProperties} */ ({ "--w": Math.min(1, k) })} className={k >= 1 ? "met" : ""} /><em style={/** @type {import("react").CSSProperties} */ ({ "--at": 1 / Math.max(1, k) })} /></div>
        <p><b><CountUp value={value} /></b> / {text(target ?? 0)} · {pct(value, target)}</p>
      </div>
    </Figure>
  );
}
/** one item of GET /reports/:id */
export function Chart({ c }) {
  if (c.todo) return <Figure title={c.label}><p className="empty">Chưa tính được: {c.todo}</p></Figure>;
  const p = { title: c.label, why: c.why, points: c.points ?? [] };
  if (c.kind === "progress") return <Progress title={c.label} why={c.why} value={c.value} target={c.target} />;
  if (c.kind === "heatmap") return <Heatmap title={c.label} why={c.why} cells={c.cells} />;
  if (c.kind === "donut") return <Donut {...p} />;
  if (c.kind === "hbar") return <HBar {...p} />;
  if (c.kind === "funnel") return <Funnel {...p} />;
  if (c.kind === "stacked") return <StackedBar {...p} series={c.series} />;
  if (c.kind === "histogram") return <BarChart {...p} tight />;
  if (c.kind === "line" || c.kind === "area") return <LineChart {...p} series={c.series} area={c.kind === "area"} />;
  return <BarChart {...p} />;
}
/** the KPI row of a dashboard: numbers count up once, the label says what was counted */
export function Kpis({ items }) {
  return (
    <dl className="kpis" data-motion="count">
      {items.map((k) => (
        <div key={k.label} title={k.todo ?? undefined}>
          <dt>{k.label}</dt>
          <dd>{k.value === null ? "—" : <CountUp value={k.value} />}{k.unit && k.value !== null ? <small> {k.unit}</small> : null}</dd>
          {k.target ? <dd className="kpi-target"><span className="meter" aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, (k.value ?? 0) / k.target)})` }} /></span>{pct(k.value ?? 0, k.target)} của mục tiêu {text(k.target)}{k.unit ? ` ${k.unit}` : ""}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
/** rows → points: how many rows (or the sum / average of a column) per value of another column
 * @param {any[]} rows
 * @param {any} by
 * @param {{sum?: string, avg?: string}} [agg]
 */
export function group(rows, by, agg = {}) {
  const { sum, avg } = agg;
  const m = new Map();
  for (const r of rows) {
    const k = typeof by === "function" ? by(r) : (r[`${by}_label`] ?? r[by] ?? "—");
    const o = m.get(k) ?? { n: 0, s: 0 };
    m.set(k, { n: o.n + 1, s: o.s + Number(r[sum ?? avg] ?? 0) });
  }
  return [...m].map(([label, o]) => ({ label: String(label), value: avg ? Math.round((o.s / o.n) * 10) / 10 : sum ? o.s : o.n }));
}
