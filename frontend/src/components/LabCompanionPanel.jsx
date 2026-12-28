import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "./Toast.jsx";

const MAX_LOG_LINES = 150;
const RFID_UID_RE = /UID[^0-9A-Fa-f]*([0-9A-Fa-f]{2}(?:[\s:]+[0-9A-Fa-f]{2}){3})/i;

/**
 * Safely parses JSON from string or returns object/fallback.
 * @param {any} raw
 * @param {any} fallback
 * @returns {any}
 */
function parseJsonSafe(raw, fallback) {
  if (raw && typeof raw === "object") return raw;
  try {
    return JSON.parse(String(raw ?? "")) ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * Escapes pipe characters inside Markdown table cells.
 * @param {any} val
 * @returns {string}
 */
function mdCell(val) {
  return String(val ?? "—")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ");
}

/**
 * Lab Companion panel for S-05 Tab 5: Web Serial Monitor, hardware troubleshooting, defense Q&A, and printable/Markdown dossier.
 * @param {{
 *   project: any,
 *   snapshot: any,
 *   bom: any,
 *   wiring: any,
 *   labKit?: any,
 *   onCaptureRfidUid?: (uid: string) => void,
 *   onOpenCodeTab?: () => void,
 * }} props
 */
export function LabCompanionPanel({ project, snapshot, bom, wiring, labKit = null, onCaptureRfidUid, onOpenCodeTab }) {
  const canWebSerial = typeof navigator !== "undefined" && "serial" in navigator;
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [logs, setLogs] = useState(/** @type {Array<{ id: number, text: string }>} */ ([]));
  const [detectedUid, setDetectedUid] = useState(/** @type {string | null} */ (null));
  const [serialErr, setSerialErr] = useState(/** @type {string | null} */ (null));

  const portRef = useRef(/** @type {any} */ (null));
  const readerRef = useRef(/** @type {any} */ (null));
  const activeRef = useRef(false);
  const nextLineIdRef = useRef(1);
  const logBoxRef = useRef(/** @type {HTMLPreElement | null} */ (null));

  const appendLogLines = useCallback((lines) => {
    const cleanLines = lines.filter((line) => line.length > 0);
    if (cleanLines.length === 0) return;

    for (const line of cleanLines) {
      const m = line.match(RFID_UID_RE);
      if (m?.[1]) {
        const normalized = m[1]
          .trim()
          .replace(/[:\s]+/g, " ")
          .toUpperCase();
        setDetectedUid(normalized);
      }
    }

    setLogs((prev) => {
      const added = cleanLines.map((text) => ({ id: nextLineIdRef.current++, text }));
      const combined = [...prev, ...added];
      return combined.length > MAX_LOG_LINES ? combined.slice(combined.length - MAX_LOG_LINES) : combined;
    });
  }, []);

  const disconnectSerial = useCallback(async () => {
    activeRef.current = false;
    const reader = readerRef.current;
    const port = portRef.current;
    readerRef.current = null;
    portRef.current = null;
    try {
      if (reader) {
        await reader.cancel().catch(() => {});
        try {
          reader.releaseLock();
        } catch {
          // ignore releaseLock errors
        }
      }
      if (port) {
        await port.close().catch(() => {});
      }
    } finally {
      setConnected(false);
      setConnecting(false);
    }
  }, []);

  useEffect(() => {
    return () => {
      disconnectSerial();
    };
  }, [disconnectSerial]);

  useEffect(() => {
    const el = logBoxRef.current;
    if (el && logs.length > 0) {
      el.scrollTop = el.scrollHeight;
    }
  }, [logs]);

  const connectSerial = async () => {
    if (!canWebSerial || connecting || connected) return;
    setSerialErr(null);
    setConnecting(true);
    try {
      const port = await /** @type {any} */ (navigator).serial.requestPort();
      await port.open({ baudRate: 115200 });
      portRef.current = port;
      activeRef.current = true;
      setConnected(true);
      setConnecting(false);
      appendLogLines(["[IOT102] Đã kết nối cổng USB Serial ở tốc độ 115200 baud."]);

      const decoder = new TextDecoder();
      let buffer = "";
      while (activeRef.current && port.readable) {
        const reader = port.readable.getReader();
        readerRef.current = reader;
        try {
          while (activeRef.current) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value) {
              buffer += decoder.decode(value, { stream: true });
              const parts = buffer.split(/\r?\n/);
              buffer = parts.pop() ?? "";
              if (parts.length > 0) appendLogLines(parts);
            }
          }
        } finally {
          try {
            reader.releaseLock();
          } catch {
            // ignore
          }
          readerRef.current = null;
        }
        if (!activeRef.current) break;
      }
      if (buffer.trim()) {
        appendLogLines([buffer.trim()]);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? "");
      if (!/No port selected/i.test(msg)) {
        setSerialErr(msg || "Không mở được cổng USB Serial. Kiểm tra Arduino IDE Serial Monitor có đang chiếm cổng COM không.");
      }
      await disconnectSerial();
    }
  };

  const lockedSpec = useMemo(() => parseJsonSafe(snapshot?.locked_spec_json, {}), [snapshot]);
  const troubleshooting = Array.isArray(labKit?.troubleshooting) ? labKit.troubleshooting : [];
  const defenseQa = Array.isArray(labKit?.defense_qa) ? labKit.defense_qa : [];

  const handleDownloadMarkdown = () => {
    const title = project?.project_title ?? "Đồ án IOT102";
    const ver = snapshot?.version_number ?? 1;
    const mcuName = wiring?.board_node?.title_vi ?? project?.mcu_component_code ?? "MCU";
    const connMode = project?.connectivity_mode ?? lockedSpec?.connectivity_mode ?? "OFFLINE";
    const functions = (lockedSpec?.functions ?? []).filter((f) => f && f.enabled !== false);
    const reused = Array.isArray(bom?.reused_items) ? bom.reused_items : [];
    const toBuy = Array.isArray(bom?.to_buy_items) ? bom.to_buy_items : [];
    const pinConstants = Array.isArray(wiring?.pin_constants) ? wiring.pin_constants : [];
    const warnings = Array.isArray(wiring?.power_warnings) ? wiring.power_warnings : [];

    const md = [
      `# Hồ sơ Thiết kế & Bảo vệ Đồ án IOT102: ${title}`,
      "",
      `- **Phiên bản hồ sơ:** v${ver}`,
      `- **Vi điều khiển:** ${mcuName}`,
      `- **Chế độ kết nối:** ${connMode}`,
      "",
      "## 1. Bảng chức năng đã chốt",
      "",
      "| STT | Tên chức năng | Điều kiện & Ngưỡng | Thiết bị đầu vào | Thiết bị đầu ra |",
      "| --- | --- | --- | --- | --- |",
      ...(functions.length > 0
        ? functions.map(
            (fn, idx) =>
              `| ${idx + 1} | ${mdCell(fn.title_vi)} | ${mdCell(fn.condition_vi)} | ${mdCell((fn.input_component_codes ?? []).join(", "))} | ${mdCell((fn.output_component_codes ?? []).join(", "))} |`,
          )
        : ["| — | Chưa có chức năng chi tiết | — | — | — |"]),
      "",
      "## 2. Bảng linh kiện (BOM)",
      "",
      "### 2.1. Linh kiện có sẵn (tận dụng - 0 đ)",
      "",
      "| Linh kiện | Mã kho | Số lượng | Chi phí |",
      "| --- | --- | --- | --- |",
      ...(reused.length > 0
        ? reused.map((it) => `| ${mdCell(it.name_vi)} | ${mdCell(it.component_code)} | ${it.qty} | 0 đ |`)
        : ["| Không có | — | 0 | 0 đ |"]),
      "",
      `- **Tổng tiền tiết kiệm được:** ${Number(bom?.total_saved_vnd ?? 0).toLocaleString("vi-VN")} đ`,
      "",
      "### 2.2. Linh kiện cần mua thêm",
      "",
      "| Linh kiện | Mã kho | SL mua | Đơn giá | Thành tiền |",
      "| --- | --- | --- | --- | --- |",
      ...(toBuy.length > 0
        ? toBuy.map(
            (it) =>
              `| ${mdCell(it.name_vi)} | ${mdCell(it.component_code)} | ${it.qty} | ${it.price_unknown ? "Chưa có giá" : `${Number(it.unit_price_vnd ?? 0).toLocaleString("vi-VN")} đ`} | ${it.price_unknown ? "—" : `${Number(it.cost_vnd ?? 0).toLocaleString("vi-VN")} đ`} |`,
          )
        : ["| Không cần mua thêm | — | 0 | 0 đ | 0 đ |"]),
      "",
      `- **Tổng chi phí mua thêm dự kiến:** ${Number(bom?.total_additional_cost_vnd ?? 0).toLocaleString("vi-VN")} đ`,
      "",
      "## 3. Bảng ánh xạ chân GPIO đã khóa",
      "",
      "| Macro trong code | Chân trên bo mạch | Giá trị trong code | Linh kiện | Cổng |",
      "| --- | --- | --- | --- | --- |",
      ...(pinConstants.length > 0
        ? pinConstants.map(
            (pc) =>
              `| \`${pc.macro_name}\` | ${mdCell(pc.board_label)} | \`${pc.pin_number_in_code}\` | ${mdCell(pc.instance_key)} | ${mdCell(pc.terminal)} |`,
          )
        : ["| — | Chưa có hằng số chân | — | — | — |"]),
      "",
      "## 4. Cảnh báo an toàn nguồn & mạch",
      "",
      ...(warnings.length > 0
        ? warnings.map((w) => `- **[${w.severity ?? "INFO"}] ${w.title_vi ?? "Lưu ý"}:** ${w.message_vi}`)
        : ["- Không có cảnh báo nguồn nghiêm trọng."]),
      "",
      "## 5. Câu hỏi & Trả lời Ôn tập Bảo vệ Đồ án",
      "",
      ...(defenseQa.length > 0
        ? defenseQa.flatMap((qa, idx) => [`### ${idx + 1}. [${qa.category_vi}] ${qa.question_vi}`, "", qa.answer_vi, ""])
        : ["Chưa có dữ liệu câu hỏi bảo vệ."]),
    ].join("\n");

    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const filename = `bao_cao_iot102_${project?.id ?? "do_an"}_v${ver}.md`;
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    toast(`Đã tải xuống ${filename}`);
  };

  return (
    <div style={{ display: "grid", gap: "16px" }}>
      <div className="lab-grid">
        {/* Section A: Web Serial Monitor */}
        <section className="panel" style={{ display: "grid", gap: "10px" }} aria-label="Web Serial Monitor">
          <div className="fn-head" style={{ flexWrap: "wrap", gap: "8px" }}>
            <div>
              <h2>Web Serial Monitor (115200 baud)</h2>
              <small className="muted">Đọc log trực tiếp từ mạch qua cáp USB và bắt nhanh UID thẻ RFID</small>
            </div>
            {canWebSerial && (
              <div className="row-actions">
                {!connected ? (
                  <button type="button" className="btn primary sm" disabled={connecting} onClick={connectSerial}>
                    {connecting ? "Đang kết nối..." : "Kết nối cổng USB (115200 baud)"}
                  </button>
                ) : (
                  <button type="button" className="btn quiet sm" onClick={disconnectSerial}>
                    Ngắt kết nối
                  </button>
                )}
                <button type="button" className="btn quiet sm" onClick={() => setLogs([])} disabled={logs.length === 0}>
                  Xóa log
                </button>
              </div>
            )}
          </div>

          {canWebSerial ? (
            <div className="serial-monitor-box">
              {serialErr && (
                <div className="alert-banner" role="alert">
                  <strong>Lỗi cổng Serial</strong>
                  <span>{serialErr}</span>
                </div>
              )}

              {detectedUid && (
                <div
                  className="row-actions"
                  style={{
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    padding: "8px 10px",
                    borderRadius: "8px",
                    background: "rgba(20, 184, 166, 0.16)",
                    border: "1px solid #14b8a6",
                  }}
                >
                  <span style={{ fontSize: "13px" }}>
                    Phát hiện thẻ RFID UID: <strong className="mono">{detectedUid}</strong>
                  </span>
                  <button
                    type="button"
                    className="btn primary sm"
                    onClick={() => {
                      onCaptureRfidUid?.(detectedUid);
                      onOpenCodeTab?.();
                      toast(`Đã chép UID ${detectedUid} sang trình điền nhanh Code .ino`);
                    }}
                  >
                    Chép UID {detectedUid} sang Code .ino
                  </button>
                </div>
              )}

              <pre ref={logBoxRef} className="serial-log-pre">
                {logs.length > 0
                  ? logs.map((l) => l.text).join("\n")
                  : connected
                    ? "Đang chờ dữ liệu từ mạch (115200 baud)..."
                    : "Chưa kết nối. Đóng Serial Monitor trong Arduino IDE rồi bấm 'Kết nối cổng USB (115200 baud)' để đọc log."}
              </pre>
            </div>
          ) : (
            <div className="alert-banner info" role="note">
              <strong>Trình duyệt hiện tại chưa hỗ trợ Web Serial API</strong>
              <span>
                Web Serial chỉ hoạt động trên Chrome / Edge máy tính. Trên điện thoại hoặc Firefox, hãy cắm cáp USB vào máy tính và mở{" "}
                <code>Tools &gt; Serial Monitor (115200 baud)</code> trong Arduino IDE để xem log và lấy UID thẻ RFID.
              </span>
            </div>
          )}
        </section>

        {/* Section B: Hardware Troubleshooting */}
        <section className="panel" style={{ display: "grid", gap: "10px" }} aria-label="Chẩn đoán và gỡ lỗi mạch thật">
          <div>
            <h2>Chẩn đoán &amp; Gỡ lỗi Mạch thật</h2>
            <small className="muted">Danh sách lỗi thường gặp được lọc theo đúng vi điều khiển và linh kiện trong đồ án này</small>
          </div>
          {troubleshooting.length > 0 ? (
            <div className="qa-accordion">
              {troubleshooting.map((item) => {
                const tagClass = item.severity === "HIGH" ? "status-danger" : item.severity === "MEDIUM" ? "status-warn" : "status-info";
                return (
                  <article key={item.id} className="qa-card">
                    <div className="row-actions" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                      <strong>{item.symptom_vi}</strong>
                      <span className={`tag ${tagClass}`}>{item.severity}</span>
                    </div>
                    <p style={{ margin: 0, fontSize: "13px" }}>
                      <strong>Nguyên nhân:</strong> {item.cause_vi}
                    </p>
                    {Array.isArray(item.fix_steps_vi) && item.fix_steps_vi.length > 0 && (
                      <ol style={{ margin: "4px 0 0", paddingLeft: "18px", fontSize: "13px", display: "grid", gap: "3px" }}>
                        {item.fix_steps_vi.map((step) => (
                          <li key={`${item.id}-${step.slice(0, 32)}`}>{step}</li>
                        ))}
                      </ol>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              Đang tải dữ liệu hướng dẫn gỡ lỗi cho đồ án...
            </p>
          )}
        </section>
      </div>

      {/* Section C: Defense Q&A & Printable Dossier */}
      <section className="print-dossier" aria-label="Ôn tập vấn đáp bảo vệ đồ án và xuất hồ sơ báo cáo">
        <div className="fn-head" style={{ flexWrap: "wrap", gap: "10px" }}>
          <div>
            <h2>Câu hỏi Ôn tập Vấn đáp Bảo vệ Đồ án &amp; Xuất Hồ sơ Báo cáo</h2>
            <small className="muted">
              Tổng hợp câu hỏi kỹ thuật thường gặp khi giảng viên vấn đáp kèm giải thích theo đúng mạch của bạn
            </small>
          </div>
          <div className="row-actions" style={{ flexWrap: "wrap" }}>
            <button type="button" className="btn quiet sm" onClick={handleDownloadMarkdown}>
              Tải Báo cáo Markdown (.md)
            </button>
            <button type="button" className="btn primary sm" onClick={() => window.print()}>
              In / Lưu PDF Hồ sơ Đồ án
            </button>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "10px",
            fontSize: "13px",
            padding: "8px 12px",
            borderRadius: "8px",
            background: "var(--color-canvas)",
            border: "1px solid var(--color-border)",
          }}
        >
          <span>
            <strong>Đồ án:</strong> {project?.project_title ?? "—"}
          </span>
          <span>
            <strong>Phiên bản:</strong> v{snapshot?.version_number ?? 1}
          </span>
          <span>
            <strong>MCU:</strong> {wiring?.board_node?.title_vi ?? project?.mcu_component_code ?? "—"}
          </span>
          <span>
            <strong>Kết nối:</strong> {project?.connectivity_mode ?? "OFFLINE"}
          </span>
        </div>

        {defenseQa.length > 0 ? (
          <div className="qa-accordion">
            {defenseQa.map((qa, idx) => (
              <article key={qa.id} className="qa-card">
                <div className="row-actions" style={{ justifyContent: "space-between", alignItems: "center" }}>
                  <span className="tag status-info">{qa.category_vi}</span>
                  <small className="muted">Câu {idx + 1}</small>
                </div>
                <strong style={{ fontSize: "14px" }}>{qa.question_vi}</strong>
                <p style={{ margin: 0, fontSize: "13.5px", lineHeight: 1.55 }}>{qa.answer_vi}</p>
              </article>
            ))}
          </div>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            Đang tải bộ câu hỏi ôn tập bảo vệ đồ án...
          </p>
        )}
      </section>
    </div>
  );
}
