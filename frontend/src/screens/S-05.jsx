// S-05 Hồ sơ mạch & Nối dây — Xem 4 tab kết quả giải pháp IOT102: BOM 2 nhóm, Sơ đồ nối dây 2D theo màu + Checklist cắm dây, Code .ino khớp 100% chân, và Hướng dẫn Blynk/Supabase Mức 1 (US-008, US-009, US-010)
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Empty, Failed, Loading } from "../components/States.jsx";
import { toast } from "../components/Toast.jsx";
import { api } from "../lib/api.js";
import { useGet } from "../lib/data.js";
import { changed, moment as playMoment, rise } from "../lib/motion.js";
import access from "../ux-access.json";

const TABS = [
  { id: "bom", label: "1. Bảng linh kiện (BOM)" },
  { id: "wiring", label: "2. Sơ đồ 2D & Checklist" },
  { id: "code", label: "3. Code .ino" },
  { id: "guide", label: "4. Cài Blynk/Supabase" },
];

function parseJson(raw, fallback) {
  if (raw && typeof raw === "object") return raw;
  try {
    return JSON.parse(String(raw ?? "")) ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * Interactive 2D Hub-and-Spoke SVG Wiring Schematic showing MCU pins, external 5V rail,
 * color-coded wires, and live checklist step highlight.
 * @param {{ wiring: any, activeWireId: string | null }} props
 */
function WiringSchematicSvg({ wiring, activeWireId }) {
  const layout = useMemo(() => {
    const modules = Array.isArray(wiring?.module_nodes) ? wiring.module_nodes : [];
    const wires = Array.isArray(wiring?.wires) ? wiring.wires : [];
    const leftPinsRaw = Array.isArray(wiring?.board_node?.active_pins_left) ? wiring.board_node.active_pins_left : [];
    const rightPinsRaw = Array.isArray(wiring?.board_node?.active_pins_right) ? wiring.board_node.active_pins_right : [];

    // Ensure power terminals referenced by wires exist on MCU rails
    const hasExt5v = wires.some((w) => w.to_terminal === "EXT_5V");
    const extraLeft = new Set(leftPinsRaw);
    const extraRight = new Set(rightPinsRaw);
    for (const w of wires) {
      if (w.to_terminal === "EXT_5V" || (w.to_node && w.to_node !== "NODE_MCU")) continue;
      if (!extraLeft.has(w.to_terminal) && !extraRight.has(w.to_terminal)) {
        if (["5V", "VCC", "VIN", "3V3", "3.3V", "GND"].includes(w.to_terminal)) extraLeft.add(w.to_terminal);
        else extraRight.add(w.to_terminal);
      }
    }
    const leftPins = [...extraLeft];
    const rightPins = [...extraRight];

    // Partition modules between left and right columns based on where their signal pins connect
    const leftMods = [];
    const rightMods = [];
    // a pump or fan sits right below the relay that feeds it, so its wire never crosses the board
    const feederOf = new Map(wires.filter((w) => w.to_node && w.to_node !== "NODE_MCU").map((w) => [w.from_node, w.to_node]));
    for (const m of modules.filter((x) => !feederOf.has(x.node_id))) {
      const mWires = wires.filter((w) => w.from_node === m.node_id && w.wire_role !== "GND" && !w.wire_role.startsWith("POWER") && w.wire_role !== "EXT_5V");
      const goesLeft = mWires.some((w) => extraLeft.has(w.to_terminal));
      if (goesLeft || leftMods.length <= rightMods.length) leftMods.push(m);
      else rightMods.push(m);
    }
    for (const m of modules.filter((x) => feederOf.has(x.node_id))) {
      const column = [leftMods, rightMods].find((col) => col.some((x) => x.node_id === feederOf.get(m.node_id))) ?? leftMods;
      column.splice(column.findIndex((x) => x.node_id === feederOf.get(m.node_id)) + 1, 0, m);
    }

    const rowHeight = 74;
    const modPad = 78;
    const leftHeight = modPad + leftMods.length * rowHeight + 24;
    const rightHeight = modPad + rightMods.length * rowHeight + 24;
    const pinRows = Math.max(leftPins.length, rightPins.length, 4);
    const mcuHeight = Math.max(200, pinRows * 26 + 76);
    const totalHeight = Math.max(leftHeight, rightHeight, mcuHeight + (hasExt5v ? 120 : 50), 320);

    const mcuBox = { x: 385, y: 36, w: 250, h: mcuHeight };
    const mcuPinCoords = new Map();
    leftPins.forEach((pin, idx) => {
      mcuPinCoords.set(pin, { x: mcuBox.x, y: mcuBox.y + 60 + idx * 24, side: "left" });
    });
    rightPins.forEach((pin, idx) => {
      mcuPinCoords.set(pin, { x: mcuBox.x + mcuBox.w, y: mcuBox.y + 60 + idx * 24, side: "right" });
    });

    const extBox = { x: 415, y: mcuBox.y + mcuBox.h + 26, w: 190, h: 52 };
    if (hasExt5v) {
      mcuPinCoords.set("EXT_5V", { x: extBox.x + extBox.w / 2, y: extBox.y, side: "bottom" });
    }

    const modBoxes = [];
    const modAnchorMap = new Map();
    const placeColumn = (colMods, x, side) => {
      colMods.forEach((m, idx) => {
        const y = modPad + idx * rowHeight;
        const box = { ...m, x, y, w: 260, h: 58, side };
        modBoxes.push(box);
        modAnchorMap.set(m.node_id, {
          x: side === "left" ? x + box.w : x,
          y: y + box.h / 2,
          side,
        });
      });
    };
    placeColumn(leftMods, 16, "left");
    placeColumn(rightMods, 744, "right");

    // Spread multiple wires leaving the same module vertically by +/- 10px
    const modWireIndex = new Map();
    const routedWires = wires.map((w, idx) => {
      const fromBase = modAnchorMap.get(w.from_node) ?? { x: 233, y: 80, side: "left" };
      // a pump or fan is fed by the relay contact, so that wire ends on the relay card, not on the board
      const toModule = w.to_node && w.to_node !== "NODE_MCU" ? modAnchorMap.get(w.to_node) : null;
      const to = toModule ? { x: toModule.x, y: toModule.y + 16, side: "module" } : (mcuPinCoords.get(w.to_terminal) ?? { x: mcuBox.x, y: mcuBox.y + 60, side: "left" });
      const countSoFar = modWireIndex.get(w.from_node) ?? 0;
      modWireIndex.set(w.from_node, countSoFar + 1);
      const yOffset = ((countSoFar % 4) - 1.5) * 8;
      const sx = fromBase.x;
      const sy = fromBase.y + yOffset;
      const tx = to.x;
      const ty = to.y;
      const laneOffset = ((idx % 5) - 2) * 7;
      const sameColumn = to.side === "module" && sx === tx;
      const midX = sameColumn ? sx + (fromBase.side === "left" ? 1 : -1) * (34 + (idx % 3) * 8) : to.side === "bottom" ? (sx + tx) / 2 : (sx + tx) / 2 + laneOffset;
      const d =
        to.side === "bottom"
          ? `M ${sx} ${sy} C ${midX} ${sy}, ${tx} ${ty - 36}, ${tx} ${ty}`
          : `M ${sx} ${sy} L ${midX} ${sy} L ${midX} ${ty} L ${tx} ${ty}`;
      return { ...w, d, sx, sy, tx, ty };
    });

    return { totalHeight, mcuBox, extBox, hasExt5v, leftPins, rightPins, mcuPinCoords, modBoxes, routedWires };
  }, [wiring]);

  return (
    <div className="schematic-box">
      <svg
        className="schematic-svg"
        viewBox={`0 0 1020 ${layout.totalHeight}`}
        role="img"
        aria-label="Sơ đồ nối dây 2D chuẩn màu IOT102"
      >
        <defs>
          <pattern id="pcb-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e5ebe8" strokeWidth="0.8" />
          </pattern>
        </defs>
        <rect x="0" y="0" width="1020" height={layout.totalHeight} fill="url(#pcb-grid)" rx="8" />

        {/* MCU Center Hub */}
        <rect
          x={layout.mcuBox.x}
          y={layout.mcuBox.y}
          width={layout.mcuBox.w}
          height={layout.mcuBox.h}
          rx="10"
          fill="#0d6e6e"
          stroke="#084c4c"
          strokeWidth="2"
        />
        <text
          x={layout.mcuBox.x + layout.mcuBox.w / 2}
          y={layout.mcuBox.y + 24}
          textAnchor="middle"
          fill="#ffffff"
          fontSize="12"
          fontWeight="700"
        >
          {wiring?.board_node?.title_vi ?? "Mạch vi điều khiển"}
        </text>

        {/* Left Pins */}
        {layout.leftPins.map((pin) => {
          const c = layout.mcuPinCoords.get(pin);
          return (
            <g key={`L-${pin}`}>
              <circle cx={c.x} cy={c.y} r="4" fill="#fbbf24" stroke="#084c4c" strokeWidth="1" />
              <text x={c.x + 10} y={c.y + 4} fill="#eef7f6" fontSize="10" fontFamily="JetBrains Mono, monospace">
                {pin}
              </text>
            </g>
          );
        })}

        {/* Right Pins */}
        {layout.rightPins.map((pin) => {
          const c = layout.mcuPinCoords.get(pin);
          return (
            <g key={`R-${pin}`}>
              <circle cx={c.x} cy={c.y} r="4" fill="#fbbf24" stroke="#084c4c" strokeWidth="1" />
              <text x={c.x - 10} y={c.y + 4} textAnchor="end" fill="#eef7f6" fontSize="10" fontFamily="JetBrains Mono, monospace">
                {pin}
              </text>
            </g>
          );
        })}

        {/* External 5V Supply Box if needed (BR-05) */}
        {layout.hasExt5v && (
          <g>
            <rect
              x={layout.extBox.x}
              y={layout.extBox.y}
              width={layout.extBox.w}
              height={layout.extBox.h}
              rx="8"
              fill="#7c2d12"
              stroke="#c2410c"
              strokeWidth="1.5"
            />
            <text x={layout.extBox.x + layout.extBox.w / 2} y={layout.extBox.y + 23} textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="700">
              Nguồn phụ 5V ngoài
            </text>
            <text x={layout.extBox.x + layout.extBox.w / 2} y={layout.extBox.y + 39} textAnchor="middle" fill="#fed7aa" fontSize="10">
              Chung GND với MCU
            </text>
          </g>
        )}

        {/* Peripheral Module Cards */}
        {layout.modBoxes.map((m) => (
          <g key={m.node_id}>
            <rect
              x={m.x}
              y={m.y}
              width={m.w}
              height={m.h}
              rx="8"
              fill="#ffffff"
              stroke="#94a3b8"
              strokeWidth="1.5"
            />
            <text x={m.x + 12} y={m.y + 23} fill="#14201f" fontSize="11.5" fontWeight="600">
              {(m.instance_label_vi ?? m.component_code).slice(0, 34)}
            </text>
            <text x={m.x + 12} y={m.y + 41} fill="#4b5e5b" fontSize="10" fontFamily="JetBrains Mono, monospace">
              {m.component_code}
            </text>
          </g>
        ))}

        {/* Wires */}
        {layout.routedWires.map((w) => {
          const isLit = activeWireId === w.wire_id;
          const isDim = activeWireId && !isLit;
          return (
            <g key={w.wire_id}>
              <path
                d={w.d}
                className={`wire-path ${isLit ? "lit" : isDim ? "dim" : ""}`}
                stroke={w.color_hex ?? "#0d6e6e"}
                strokeWidth={isLit ? 4.5 : 2.3}
              />
              <circle cx={w.sx} cy={w.sy} r="3" fill={w.color_hex ?? "#0d6e6e"} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function Screen() {
  const { id } = useParams();
  const go = useNavigate();

  const { data: listData, loading: listLoading, error: listErr, reload: reloadList } = useGet("/projects?size=50", ["projects"]);
  const projects = listData?.items ?? [];

  const activeId = useMemo(() => {
    if (id) return Number(id);
    const withSnap = projects.find((p) => Number(p.latest_version_no ?? 0) > 0 && p.status !== "ARCHIVED")
      ?? projects.find((p) => Number(p.latest_version_no ?? 0) > 0)
      ?? projects[0];
    return withSnap?.id ?? null;
  }, [id, projects]);

  const { data: workspace, loading: wsLoading, error: wsErr, reload: reloadWs } = useGet(
    activeId ? `/v1/projects/${activeId}/workspace` : null,
    ["projects", "project_version_snapshots"],
  );

  const snapshots = workspace?.snapshots ?? [];
  const project = workspace?.project ?? null;

  const [selectedVer, setSelectedVer] = useState(null);
  const [tab, setTab] = useState("wiring");
  const [activeWireId, setActiveWireId] = useState(null);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [progress, setProgress] = useState({});
  const tabPanelRef = useRef(null);

  useEffect(() => {
    void tab;
    if (tabPanelRef.current) rise(tabPanelRef.current);
  }, [tab]);

  useEffect(() => {
    setSelectedVer(snapshots[0]?.version_number ?? null);
  }, [snapshots]);

  const snapshot = useMemo(
    () => snapshots.find((s) => s.version_number === selectedVer) ?? snapshots[0] ?? null,
    [snapshots, selectedVer],
  );

  useEffect(() => {
    setProgress(parseJson(snapshot?.checklist_progress_json, {}));
  }, [snapshot]);

  const bom = useMemo(() => parseJson(snapshot?.bom_json, { reused_items: [], to_buy_items: [], total_additional_cost_vnd: 0, total_saved_vnd: 0 }), [snapshot]);
  const wiring = useMemo(() => parseJson(snapshot?.wiring_view_json, { power_warnings: [], board_node: {}, module_nodes: [], wires: [], pin_constants: [], step_by_step_checklist: [] }), [snapshot]);
  const diff = useMemo(() => parseJson(snapshot?.diff_summary_json, null), [snapshot]);

  const checklist = Array.isArray(wiring.step_by_step_checklist) ? wiring.step_by_step_checklist : [];
  const completedCount = checklist.filter((s) => Boolean(progress[s.step_id])).length;

  const toggleChecklistStep = async (step, ev) => {
    if (!activeId || !snapshot) return;
    const nextVal = !progress[step.step_id];
    const nextProgress = { ...progress, [step.step_id]: nextVal };
    setProgress(nextProgress);
    setActiveWireId(step.wire_id);
    if (ev?.currentTarget) changed(ev.currentTarget);

    const nextDone = checklist.filter((s) => Boolean(nextProgress[s.step_id])).length;
    if (checklist.length > 0 && nextDone === checklist.length) {
      playMoment({ ...access.motion.signature, text: "Hoàn thành 100% nối dây an toàn!" });
    }
    try {
      await api.patch(`/v1/projects/${activeId}/versions/${snapshot.version_number}/checklist`, {
        progress: { [step.step_id]: nextVal },
      });
    } catch (err) {
      toast(err);
    }
  };

  const copyFirmware = async () => {
    if (!snapshot?.firmware_ino_code) return;
    try {
      await navigator.clipboard.writeText(snapshot.firmware_ino_code);
      toast("Đã sao chép mã nguồn Arduino (.ino)");
    } catch {
      toast("Không thể tự sao chép — vui lòng bôi đen vùng code để copy.");
    }
  };

  const downloadFirmware = () => {
    if (!snapshot?.firmware_ino_code) return;
    const blob = new Blob([snapshot.firmware_ino_code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `iot102_project_${activeId}_v${snapshot.version_number}.ino`;
    a.click();
    URL.revokeObjectURL(url);
    playMoment({ ...access.motion.signature, text: `Đã xuất firmware v${snapshot.version_number}.ino!` });
    toast(`Đã tải xuống iot102_project_${activeId}_v${snapshot.version_number}.ino`);
  };

  const handleUnlockAndEdit = async () => {
    if (!activeId || !project) return;
    try {
      if (project.status === "GENERATED") {
        await api.post(`/v1/projects/${activeId}/unlock-edit`, {});
        toast("Đã mở khóa chỉnh sửa phương án");
      }
      go(`/chat-ai-spec-card/${activeId}`);
    } catch (err) {
      toast(err);
    }
  };

  return (
    <main className="page compact" data-screen="S-05">
      <header className="compact-header">
        <div>
          <h1>Hồ sơ mạch &amp; Nối dây</h1>
          <p>BOM, sơ đồ nối dây 2D, code <code>.ino</code> và hướng dẫn Blynk/Supabase</p>
        </div>
        <div className="row-actions">
          {projects.length > 0 && (
            <select
              className="compact-select"
              aria-label="Đồ án"
              value={activeId ?? ""}
              onChange={(e) => go(`/ho-so-mach-noi-day/${e.target.value}`)}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.project_title}
                </option>
              ))}
            </select>
          )}
          {snapshots.length > 0 && (
            <select
              className="compact-select"
              aria-label="Phiên bản"
              value={snapshot?.version_number ?? ""}
              onChange={(e) => setSelectedVer(Number(e.target.value))}
            >
              {snapshots.map((s) => (
                <option key={s.id} value={s.version_number}>
                  v{s.version_number} ({s.created_at?.slice(0, 10)})
                </option>
              ))}
            </select>
          )}
          {snapshot && (
            <button type="button" data-motion="save" className="btn primary sm" onClick={downloadFirmware}>
              Tải code .ino
            </button>
          )}
        </div>
      </header>

      {listErr && <Failed error={listErr} retry={reloadList}>Không tải được danh sách đồ án.</Failed>}
      {activeId && wsLoading && !workspace && <Loading rows={6} />}
      {activeId && wsErr && <Failed error={wsErr} retry={reloadWs}>Không tải được hồ sơ giải pháp.</Failed>}

      {!listLoading && !wsLoading && (!snapshot || snapshots.length === 0) && (
        <Empty
          action={
            <button
              type="button"
              className="btn primary"
              onClick={() => go(activeId ? `/chat-ai-spec-card/${activeId}` : "/khai-bao-do-an")}
            >
              {activeId ? "Mở Chat AI & Chốt giải pháp" : "Tạo đồ án IOT102 mới"}
            </button>
          }
        >
          Đồ án này chưa sinh hồ sơ giải pháp nào. Hãy trò chuyện với AI và bấm "Xác nhận chốt & Sinh giải pháp" trên màn hình Chat AI & Spec Card.
        </Empty>
      )}

      {snapshot && (
        <>
          <div className="tab-strip-row">
            <div className="tab-bar" role="tablist" aria-label="4 phần hồ sơ giải pháp IOT102">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  className="tab-btn"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <section className="inline-quotas" aria-label="Tóm tắt BOM và tiến độ nối dây">
              <span className="tag status-ok">
                Tiết kiệm: <strong>{Number(bom.total_saved_vnd ?? 0).toLocaleString("vi-VN")} đ</strong>
              </span>
              <span className="tag status-warn">
                Mua thêm: <strong>{Number(bom.total_additional_cost_vnd ?? 0).toLocaleString("vi-VN")} đ</strong>
              </span>
              <span className="tag status-info">
                Cắm dây: <strong>{completedCount}/{checklist.length} bước</strong>
              </span>
            </section>
          </div>

          <div ref={tabPanelRef} className="tab-stage">
            {tab === "bom" && (
            <section role="tabpanel" className="bom-split">
              <div className="panel" style={{ display: "grid", gap: "10px" }}>
                <div className="fn-head">
                  <h2>Linh kiện tận dụng sẵn có (0 đ)</h2>
                  <span className="tag status-ok">Tiết kiệm {Number(bom.total_saved_vnd ?? 0).toLocaleString("vi-VN")} đ</span>
                </div>
                <table className="bom-table">
                  <thead>
                    <tr>
                      <th>Linh kiện</th>
                      <th>Mã</th>
                      <th>SL</th>
                      <th>Chi phí</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(bom.reused_items ?? []).map((it) => (
                      <tr key={it.component_code}>
                        <td>{it.name_vi}</td>
                        <td className="mono">{it.component_code}</td>
                        <td>{it.qty}</td>
                        <td>0 đ</td>
                      </tr>
                    ))}
                    {(bom.reused_items ?? []).length === 0 && (
                      <tr>
                        <td colSpan={4}>Chưa có linh kiện nào tận dụng từ đồ sẵn có.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="panel" style={{ display: "grid", gap: "10px" }}>
                <div className="fn-head">
                  <h2>Linh kiện cần mua thêm</h2>
                  <span className="tag status-warn">
                    Tổng cộng: {Number(bom.total_additional_cost_vnd ?? 0).toLocaleString("vi-VN")} đ
                  </span>
                </div>
                <table className="bom-table">
                  <thead>
                    <tr>
                      <th>Linh kiện</th>
                      <th>SL mua</th>
                      <th>Đơn giá</th>
                      <th>Thành tiền</th>
                      <th>Mua tham khảo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(bom.to_buy_items ?? []).map((it) => (
                      <tr key={it.component_code}>
                        <td>{it.name_vi}</td>
                        <td>{it.qty}</td>
                        <td>{Number(it.unit_price_vnd ?? 0).toLocaleString("vi-VN")} đ</td>
                        <td>
                          <strong>{Number(it.cost_vnd ?? 0).toLocaleString("vi-VN")} đ</strong>
                        </td>
                        <td>
                          {it.purchase_url ? (
                            <a href={it.purchase_url} target="_blank" rel="noreferrer">
                              Xem shop
                            </a>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                    {(bom.to_buy_items ?? []).length === 0 && (
                      <tr>
                        <td colSpan={5}>Tuyệt vời! Bạn đã có đủ toàn bộ linh kiện, chi phí mua thêm = 0 đ.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {((bom.unused_owned_items?.length ?? 0) > 0 || (bom.extra_owned_items?.length ?? 0) > 0) && (
                <div className="panel" style={{ display: "grid", gap: "10px", gridColumn: "1 / -1" }}>
                  <div className="fn-head">
                    <h2>Đồ trường phát còn dư &amp; Linh kiện ngoài danh sách</h2>
                    <span className="tag status-info">Dự phòng / Chưa đưa vào mạch</span>
                  </div>
                  <table className="bom-table">
                    <thead>
                      <tr>
                        <th>Tên linh kiện</th>
                        <th>Loại nguồn</th>
                        <th>SL còn dư</th>
                        <th>Ghi chú</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(bom.unused_owned_items ?? []).map((u) => (
                        <tr key={`unused-${u.component_code}`}>
                          <td>{u.name_vi}</td>
                          <td className="mono">{u.component_code}</td>
                          <td>{u.qty}</td>
                          <td>Đã khai báo sẵn có nhưng phương án hiện tại chưa dùng hết</td>
                        </tr>
                      ))}
                      {(bom.extra_owned_items ?? []).map((ex) => (
                        <tr key={`extra-${ex.name_vi}`}>
                          <td>{ex.name_vi}</td>
                          <td>Ngoài kho chuẩn</td>
                          <td>{ex.qty_owned}</td>
                          <td>Đồ dư khóa trước / đồ cá nhân (giữ dự phòng hoặc tự nối thủ công)</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {tab === "wiring" && (
            <section role="tabpanel" style={{ display: "grid", gap: "14px" }}>
              {(wiring.power_warnings ?? []).map((w) => (
                <div key={w.code ?? w.message_vi} className="alert-banner" role="alert">
                  <strong>Cảnh báo an toàn nguồn điện ({w.severity ?? "HIGH"})</strong>
                  <span>{w.message_vi}</span>
                </div>
              ))}

              <div className={`wiring-grid ${checklistOpen ? "with-checklist" : "schematic-wide"}`}>
                <div className="panel" style={{ display: "grid", gap: "10px" }}>
                  <div className="fn-head">
                    <div>
                      <h2>Sơ đồ nối dây 2D (Hub-and-Spoke)</h2>
                      <small className="muted">
                        {checklistOpen ? "Rê chuột hoặc bấm từng bước bên phải để làm sáng dây" : "Mở Checklist ở thanh bên phải để vừa tick bước vừa làm sáng dây"}
                      </small>
                    </div>
                    {!checklistOpen && (
                      <button
                        type="button"
                        className="btn quiet sm"
                        aria-expanded={false}
                        onClick={() => setChecklistOpen(true)}
                      >
                        ⟨ Mở Checklist ({completedCount}/{checklist.length})
                      </button>
                    )}
                  </div>
                  <WiringSchematicSvg wiring={wiring} activeWireId={activeWireId} />
                  <section className="chip-row" aria-label="Quy ước màu dây">
                    <span className="tag"><span className="wire-swatch" style={{ background: "#DC2626" }} />Đỏ: VCC 5V</span>
                    <span className="tag"><span className="wire-swatch" style={{ background: "#EA580C" }} />Cam: 3.3V</span>
                    <span className="tag"><span className="wire-swatch" style={{ background: "#171717" }} />Đen: GND</span>
                    <span className="tag"><span className="wire-swatch" style={{ background: "#2563EB" }} />Xanh dương: SDA / Tín hiệu</span>
                    <span className="tag"><span className="wire-swatch" style={{ background: "#CA8A04" }} />Vàng: SCL / GPIO</span>
                  </section>
                </div>

                {!checklistOpen ? (
                  <button
                    type="button"
                    className="checklist-rail-toggle"
                    aria-expanded={false}
                    aria-label={`Mở Checklist cắm dây (${completedCount}/${checklist.length})`}
                    title="Mở Checklist cắm dây từng bước"
                    onClick={() => setChecklistOpen(true)}
                  >
                    <span className="rail-arrow" aria-hidden="true">⟨</span>
                    <span className="rail-label">Checklist</span>
                    <span className="tag status-info">{completedCount}/{checklist.length}</span>
                  </button>
                ) : (
                  <aside className="panel" style={{ display: "grid", gap: "10px" }} aria-label="Checklist cắm dây từng bước">
                    <div className="fn-head">
                      <div className="chip-row" style={{ alignItems: "center" }}>
                        <h2>Checklist cắm dây</h2>
                        <span className="tag status-info">{completedCount}/{checklist.length}</span>
                      </div>
                      <button
                        type="button"
                        className="btn quiet sm"
                        aria-expanded={true}
                        aria-label="Thu gọn Checklist"
                        title="Thu gọn để xem rộng sơ đồ 2D"
                        onClick={() => setChecklistOpen(false)}
                      >
                        ⟩ Thu gọn
                      </button>
                    </div>
                    <ol className="checklist-ol compact-checklist">
                      {checklist.map((step, idx) => {
                        const wire = (wiring.wires ?? []).find((x) => x.wire_id === step.wire_id);
                        const checked = Boolean(progress[step.step_id]);
                        const isLit = activeWireId === step.wire_id;
                        return (
                          <li
                            key={step.step_id}
                            className={`checklist-step ${isLit ? "active" : ""} ${checked ? "checked" : ""}`}
                            onMouseEnter={() => setActiveWireId(step.wire_id)}
                            onMouseLeave={() => setActiveWireId(null)}
                          >
                            <input
                              type="checkbox"
                              data-motion="status"
                              checked={checked}
                              aria-label={`Hoàn thành bước ${idx + 1}: ${step.instruction_vi}`}
                              onChange={(ev) => toggleChecklistStep(step, ev)}
                            />
                            <div style={{ display: "grid", gap: "3px" }}>
                              <small className="muted">
                                <span
                                  className="wire-swatch"
                                  style={{ background: wire?.color_hex ?? "#0d6e6e" }}
                                />
                                {String(step.phase_vi ?? "").startsWith("Bước") ? step.phase_vi : `Bước ${idx + 1}: ${step.phase_vi}`}
                              </small>
                              <span>{step.instruction_vi}</span>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </aside>
                )}
              </div>
            </section>
          )}

          {tab === "code" && (
            <section role="tabpanel" className="panel" style={{ display: "grid", gap: "12px" }}>
              <div className="fn-head">
                <div>
                  <h2>Mã nguồn Arduino (.ino) — Output Gate Verified (BR-06)</h2>
                  <small className="muted">Khớp 100% {wiring.pin_constants?.length ?? 0} hằng số chân từ Rule Engine</small>
                </div>
                <div className="row-actions">
                  <button type="button" className="btn quiet" onClick={copyFirmware}>
                    Sao chép Code .ino
                  </button>
                  <button type="button" data-motion="save" className="btn primary" onClick={downloadFirmware}>
                    Tải xuống file .ino
                  </button>
                </div>
              </div>

              {wiring.pin_constants?.length > 0 && (
                <section className="chip-row" aria-label="Bảng hằng số chân đã khóa">
                  {wiring.pin_constants.map((pc) => (
                    <span key={pc.macro_name} className="tag mono">
                      #define {pc.macro_name} {pc.pin_number_in_code} ({pc.board_label})
                    </span>
                  ))}
                </section>
              )}

              <pre className="code-viewer">
                <code>{snapshot.firmware_ino_code}</code>
              </pre>
            </section>
          )}

          {tab === "guide" && (
            <section role="tabpanel" style={{ display: "grid", gap: "14px" }}>
              {diff && (
                <div className="panel" style={{ display: "grid", gap: "8px", borderLeft: "3px solid var(--color-primary)" }}>
                  <h2>So sánh thay đổi so với phiên bản v{diff.compared_to_version}</h2>
                  <div className="chip-row">
                    <span className="tag status-ok">Dây giữ nguyên: {diff.wires_unchanged_count ?? 0}</span>
                    {(diff.added_components ?? []).map((a) => (
                      <span key={a.component_code} className="tag status-info">
                        + Thêm {a.name_vi} (x{a.delta_qty})
                      </span>
                    ))}
                    {(diff.removed_components ?? []).map((r) => (
                      <span key={r.component_code} className="tag status-warn">
                        - Bỏ {r.name_vi} (x{r.delta_qty})
                      </span>
                    ))}
                  </div>
                  {(diff.wires_added?.length > 0 || diff.wires_removed?.length > 0) && (
                    <ul style={{ margin: 0, paddingLeft: "18px" }}>
                      {(diff.wires_added ?? []).map((wa) => (
                        <li key={wa}>Dây mới: {wa}</li>
                      ))}
                      {(diff.wires_removed ?? []).map((wr) => (
                        <li key={wr}>Dây đã bỏ: {wr}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="panel" style={{ display: "grid", gap: "10px" }}>
                <div className="fn-head">
                  <h2>Hướng dẫn cài đặt điều khiển từ xa (Mức 1)</h2>
                  {project && project.status !== "ARCHIVED" && (
                    <button type="button" className="btn quiet" onClick={handleUnlockAndEdit}>
                      Chỉnh sửa & Tái sinh phiên bản mới ({project.generation_count}/5)
                    </button>
                  )}
                </div>
                <pre style={{ whiteSpace: "pre-wrap", fontFamily: "var(--font-body)", margin: 0, lineHeight: 1.6 }}>
                  {snapshot.remote_setup_guide_md}
                </pre>
              </div>
            </section>
          )}
          </div>
        </>
      )}
    </main>
  );
}
