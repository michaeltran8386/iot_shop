import { useEffect, useMemo, useRef, useState } from "react";
import { moment as playMoment } from "../lib/motion.js";
import access from "../ux-access.json";
import { toast } from "./Toast.jsx";

const IDE_KEYWORDS = new Set([
  "void",
  "int",
  "float",
  "bool",
  "unsigned",
  "long",
  "byte",
  "char",
  "const",
  "if",
  "else",
  "for",
  "while",
  "return",
  "true",
  "false",
  "HIGH",
  "LOW",
  "INPUT",
  "OUTPUT",
  "INPUT_PULLUP",
]);

const TOKEN_RE =
  /(\/\/.*$)|("(?:\\.|[^"\\])*")|(^\s*#\w+)|(\b(?:void|int|float|bool|unsigned|long|byte|char|const|if|else|for|while|return|true|false|HIGH|LOW|INPUT|OUTPUT|INPUT_PULLUP)\b)|(\b(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?)\b)/g;

/**
 * Escapes backslashes and double quotes for safe C/C++ string literal injection.
 * @param {string} val
 * @returns {string}
 */
function escapeCString(val) {
  return String(val ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"');
}

/**
 * Normalizes a hex UID string (e.g. "A1 B2 C3 D4" or "a1:b2:c3:d4") into "{0xA1, 0xB2, 0xC3, 0xD4}".
 * @param {string} rawUid
 * @returns {string | null}
 */
function formatUidArrayLiteral(rawUid) {
  const bytes = String(rawUid ?? "").match(/[0-9A-Fa-f]{2}/g);
  if (!bytes || bytes.length < 4) return null;
  return `{${bytes
    .slice(0, 4)
    .map((b) => `0x${b.toUpperCase()}`)
    .join(", ")}}`;
}

/**
 * Replaces a C/C++ `#define NAME "..."` or `const char* NAME = "..."` string value safely.
 * @param {string} src
 * @param {string} symbol
 * @param {string} value
 * @returns {string}
 */
function replaceCStringDefineOrVar(src, symbol, value) {
  if (!value) return src;
  const escaped = escapeCString(value);
  const defineRe = new RegExp(`(#define\\s+${symbol}\\s+")[^"]*(")`, "g");
  const varRe = new RegExp(`(const\\s+char\\s*\\*\\s*${symbol}\\s*=\\s*")[^"]*(")`, "g");
  return src.replace(defineRe, (_m, p1, p2) => `${p1}${escaped}${p2}`).replace(varRe, (_m, p1, p2) => `${p1}${escaped}${p2}`);
}

/**
 * Tokenizes one line of Arduino C++ source into styled token spans.
 * @param {string} lineText
 * @param {number} lineNumber
 * @returns {Array<{ key: string, cls: string | null, text: string }>}
 */
function tokenizeLine(lineText, lineNumber) {
  /** @type {Array<{ key: string, cls: string | null, text: string }>} */
  const tokens = [];
  let lastIdx = 0;
  TOKEN_RE.lastIndex = 0;
  let match = TOKEN_RE.exec(lineText);
  while (match !== null) {
    if (match.index > lastIdx) {
      tokens.push({
        key: `${lineNumber}-p-${lastIdx}`,
        cls: null,
        text: lineText.slice(lastIdx, match.index),
      });
    }
    let cls = null;
    if (match[1]) cls = "ide-tok-cmt";
    else if (match[2]) cls = "ide-tok-str";
    else if (match[3]) cls = "ide-tok-pre";
    else if (match[4] && IDE_KEYWORDS.has(match[4])) cls = "ide-tok-kw";
    else if (match[5]) cls = "ide-tok-num";
    tokens.push({
      key: `${lineNumber}-t-${match.index}`,
      cls,
      text: match[0],
    });
    lastIdx = match.index + match[0].length;
    match = TOKEN_RE.exec(lineText);
  }
  if (lastIdx < lineText.length) {
    tokens.push({
      key: `${lineNumber}-p-${lastIdx}`,
      cls: null,
      text: lineText.slice(lastIdx),
    });
  }
  if (tokens.length === 0) {
    tokens.push({ key: `${lineNumber}-empty`, cls: null, text: " " });
  }
  return tokens;
}

/**
 * Triggers a client-side file download from text content.
 * @param {string} filename
 * @param {string} content
 * @param {string} [mime]
 */
function downloadTextFile(filename, content, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * IDE-style Arduino code viewer with setup guide, client-side config injector, syntax highlighting, and downloads.
 * @param {{
 *   code: string,
 *   project?: any,
 *   versionNumber?: number,
 *   pinConstants?: any[],
 *   labKit?: any,
 *   injectedUid?: string,
 *   onJumpToPin?: (pinConst: any) => void,
 * }} props
 */
export function CodeIdeViewer({
  code = "",
  project = null,
  versionNumber = 1,
  pinConstants = [],
  labKit = null,
  injectedUid = "",
  onJumpToPin,
}) {
  const [wifiSsid, setWifiSsid] = useState("");
  const [wifiPass, setWifiPass] = useState("");
  const [blynkTemplateId, setBlynkTemplateId] = useState("");
  const [blynkAuthToken, setBlynkAuthToken] = useState("");
  const [supabaseUrl, setSupabaseUrl] = useState("");
  const [supabaseAnonKey, setSupabaseAnonKey] = useState("");
  const [rfidUid, setRfidUid] = useState(injectedUid || "");

  const scrollRef = useRef(/** @type {HTMLDivElement | null} */ (null));

  useEffect(() => {
    if (injectedUid) {
      setRfidUid(injectedUid);
    }
  }, [injectedUid]);

  const rawCode = String(code ?? "");
  const mode = project?.connectivity_mode ?? "OFFLINE";
  const showWifi = (mode !== "OFFLINE" && Boolean(project?.connectivity_mode)) || /\bWIFI_SSID\b/.test(rawCode);
  const showBlynk = mode === "BLYNK" || /\bBLYNK_(?:AUTH_TOKEN|TEMPLATE_ID)\b/.test(rawCode);
  const showSupabase = mode === "SUPABASE_WEB" || /\bSUPABASE_(?:URL|ANON_KEY)\b/.test(rawCode);
  const showRfid = /\buidHopLe(?:_[A-Za-z0-9_]+)?\b/.test(rawCode);
  const hasAnyInjector = showWifi || showBlynk || showSupabase || showRfid;

  const effectiveCode = useMemo(() => {
    let out = rawCode;
    if (wifiSsid) out = replaceCStringDefineOrVar(out, "WIFI_SSID", wifiSsid);
    if (wifiPass) out = replaceCStringDefineOrVar(out, "WIFI_PASS", wifiPass);
    if (blynkTemplateId) out = replaceCStringDefineOrVar(out, "BLYNK_TEMPLATE_ID", blynkTemplateId);
    if (blynkAuthToken) out = replaceCStringDefineOrVar(out, "BLYNK_AUTH_TOKEN", blynkAuthToken);
    if (supabaseUrl) out = replaceCStringDefineOrVar(out, "SUPABASE_URL", supabaseUrl);
    if (supabaseAnonKey) out = replaceCStringDefineOrVar(out, "SUPABASE_ANON_KEY", supabaseAnonKey);
    if (rfidUid) {
      const formatted = formatUidArrayLiteral(rfidUid);
      if (formatted) {
        out = out.replace(/(uidHopLe(?:_[A-Za-z0-9_]+)?\s*\[\s*\d*\s*\]\s*=\s*)\{[^}]*\}/g, (_m, p1) => `${p1}${formatted}`);
      }
    }
    return out;
  }, [rawCode, wifiSsid, wifiPass, blynkTemplateId, blynkAuthToken, supabaseUrl, supabaseAnonKey, rfidUid]);

  const pinMap = useMemo(() => {
    const map = new Map();
    for (const pc of pinConstants ?? []) {
      if (pc?.macro_name) map.set(pc.macro_name, pc);
    }
    return map;
  }, [pinConstants]);

  const parsedLines = useMemo(() => {
    return effectiveCode.split(/\r?\n/).map((text, idx) => {
      const ln = idx + 1;
      const pinMatch = text.match(/^\s*#define\s+(PIN_[A-Z0-9_]+)/);
      const matchedPin = pinMatch ? (pinMap.get(pinMatch[1]) ?? null) : null;
      return {
        ln,
        text,
        tokens: tokenizeLine(text, ln),
        matchedPin,
      };
    });
  }, [effectiveCode, pinMap]);

  const sectionAnchors = useMemo(() => {
    const pinLine = parsedLines.find((l) => /^\s*#define\s+PIN_/.test(l.text))?.ln ?? 1;
    const setupLine = parsedLines.find((l) => /\bvoid\s+setup\s*\(/.test(l.text))?.ln ?? 1;
    const loopLine = parsedLines.find((l) => /\bvoid\s+loop\s*\(/.test(l.text))?.ln ?? 1;
    return {
      top: 1,
      pins: pinLine,
      setup: setupLine,
      loop: loopLine,
    };
  }, [parsedLines]);

  const jumpToLine = (ln) => {
    const container = scrollRef.current;
    if (!container) return;
    const target = container.querySelector(`[data-line="${ln}"]`);
    if (target instanceof HTMLElement) {
      container.scrollTo({
        top: Math.max(0, target.offsetTop - container.offsetTop - 8),
        behavior: "smooth",
      });
    } else {
      container.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const copyText = async (text, msg) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast(msg);
    } catch {
      toast("Không thể tự sao chép — vui lòng bôi đen nội dung để copy.");
    }
  };

  const handleDownloadMain = () => {
    if (!effectiveCode) return;
    const pid = project?.id ?? "sketch";
    const ver = versionNumber ?? project?.latest_version_no ?? 1;
    const filename = `iot102_project_${pid}_v${ver}.ino`;
    downloadTextFile(filename, effectiveCode);
    playMoment({ ...access.motion.signature, text: `Đã xuất firmware v${ver}.ino!` });
    toast(`Đã tải xuống ${filename}`);
  };

  const handleDownloadDiagnostic = () => {
    if (!labKit?.diagnostic_ino) return;
    downloadTextFile("test_phan_cung.ino", labKit.diagnostic_ino);
    toast("Đã tải test_phan_cung.ino — mở Serial Monitor 115200 baud để kiểm tra mạch offline!");
  };

  const handleDownloadWokwi = () => {
    if (!labKit?.wokwi?.diagram_json) return;
    downloadTextFile("diagram.json", JSON.stringify(labKit.wokwi.diagram_json, null, 2), "application/json;charset=utf-8");
    toast(labKit.wokwi.instructions_vi || "Đã tải diagram.json — truy cập wokwi.com, dán diagram.json và code .ino để chạy mô phỏng!");
  };

  const arduinoSetup = labKit?.arduino_setup ?? null;
  const libraries = Array.isArray(arduinoSetup?.libraries) ? arduinoSetup.libraries : [];

  return (
    <div style={{ display: "grid", gap: "14px" }}>
      <div className="fn-head" style={{ flexWrap: "wrap", gap: "10px" }}>
        <div>
          <h2>Mã nguồn Arduino (.ino) &amp; Cài đặt thư viện</h2>
          <small className="muted">Hệ thống đã kiểm tra chân cắm khớp 100% ({pinConstants?.length ?? 0} chân trên sơ đồ 2D)</small>
        </div>
        <div className="row-actions" style={{ flexWrap: "wrap" }}>
          <button type="button" className="btn quiet sm" onClick={() => copyText(effectiveCode, "Đã sao chép mã nguồn Arduino (.ino)")}>
            Sao chép Code .ino
          </button>
          <button type="button" data-motion="save" className="btn primary sm" onClick={handleDownloadMain}>
            Tải code chính (.ino)
          </button>
          {labKit?.diagnostic_ino && (
            <button type="button" className="btn quiet sm" onClick={handleDownloadDiagnostic}>
              Tải code Test Phần cứng Offline (test_phan_cung.ino)
            </button>
          )}
          {labKit?.wokwi?.diagram_json && (
            <button type="button" className="btn quiet sm" onClick={handleDownloadWokwi}>
              Tải mô phỏng Wokwi (diagram.json)
            </button>
          )}
        </div>
      </div>

      {arduinoSetup && (
        <section className="panel" style={{ display: "grid", gap: "10px" }} aria-label="Hướng dẫn cấu hình Arduino IDE">
          <div className="fn-head" style={{ flexWrap: "wrap", gap: "8px" }}>
            <h3 style={{ margin: 0 }}>Cấu hình Arduino IDE &amp; Thư viện cần cài</h3>
            {arduinoSetup.cli_one_liner && (
              <button
                type="button"
                className="btn quiet sm"
                onClick={() => copyText(arduinoSetup.cli_one_liner, "Đã sao chép lệnh cài thư viện arduino-cli")}
              >
                Chép lệnh arduino-cli
              </button>
            )}
          </div>

          <div style={{ display: "grid", gap: "6px", fontSize: "13px" }}>
            <div>
              <strong>Board trong Arduino IDE:</strong> <code>{arduinoSetup.board_menu_vi}</code>
            </div>
            {arduinoSetup.board_manager_url && (
              <div className="row-actions" style={{ flexWrap: "wrap", alignItems: "center" }}>
                <span>
                  <strong>Additional Boards Manager URL:</strong>{" "}
                  <code style={{ wordBreak: "break-all" }}>{arduinoSetup.board_manager_url}</code>
                </span>
                <button
                  type="button"
                  className="btn quiet sm"
                  onClick={() => copyText(arduinoSetup.board_manager_url, "Đã sao chép URL Board Manager")}
                >
                  Chép URL
                </button>
              </div>
            )}
            {arduinoSetup.upload_speed_note_vi && <small className="muted">Lưu ý nạp code: {arduinoSetup.upload_speed_note_vi}</small>}
          </div>

          <div style={{ display: "grid", gap: "6px" }}>
            <strong style={{ fontSize: "13px" }}>Thư viện cần cài trong Library Manager:</strong>
            {libraries.length > 0 ? (
              <ul style={{ margin: 0, paddingLeft: "18px", display: "grid", gap: "4px", fontSize: "13px" }}>
                {libraries.map((lib) => (
                  <li key={lib.name}>
                    <strong>{lib.name}</strong>
                    {lib.include ? (
                      <>
                        {" "}
                        — <code>#include &lt;{lib.include}&gt;</code>
                      </>
                    ) : null}
                    {Array.isArray(lib.used_by_vi) && lib.used_by_vi.length > 0 ? (
                      <span className="muted"> (dùng cho: {lib.used_by_vi.join(", ")})</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <small className="muted">Không cần cài thêm thư viện ngoài (chỉ dùng thư viện chuẩn của Arduino).</small>
            )}
          </div>
        </section>
      )}

      {pinConstants?.length > 0 && (
        <section className="chip-row" aria-label="Bảng hằng số chân đã khóa">
          {pinConstants.map((pc) => (
            <button
              key={pc.macro_name}
              type="button"
              className="tag mono"
              style={{ cursor: "pointer" }}
              title="Bấm để xem dây này trên sơ đồ 2D"
              onClick={() => onJumpToPin?.(pc)}
            >
              #define {pc.macro_name} {pc.pin_number_in_code} ({pc.board_label})
            </button>
          ))}
        </section>
      )}

      <div className="ide-viewer">
        {hasAnyInjector && (
          <div style={{ display: "grid", gap: "8px" }}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "6px" }}>
              <strong style={{ fontSize: "13px" }}>Điền nhanh thông số cấu hình trước khi tải .ino</strong>
              <small style={{ color: "#94a3b8" }}>Chỉ điền trực tiếp trên trình duyệt của bạn, không lưu mật khẩu lên máy chủ</small>
            </div>
            <div className="ide-config-injector">
              {showWifi && (
                <>
                  <label style={{ display: "grid", gap: "4px", fontSize: "12px" }}>
                    <span>Tên WiFi 2.4GHz</span>
                    <input type="text" value={wifiSsid} onChange={(e) => setWifiSsid(e.target.value)} placeholder="VD: NhaTro_2.4G" />
                  </label>
                  <label style={{ display: "grid", gap: "4px", fontSize: "12px" }}>
                    <span>Mật khẩu WiFi</span>
                    <input
                      type="password"
                      value={wifiPass}
                      onChange={(e) => setWifiPass(e.target.value)}
                      placeholder="Nhập mật khẩu WiFi"
                      autoComplete="off"
                    />
                  </label>
                </>
              )}
              {showBlynk && (
                <>
                  <label style={{ display: "grid", gap: "4px", fontSize: "12px" }}>
                    <span>Blynk Template ID</span>
                    <input
                      type="text"
                      value={blynkTemplateId}
                      onChange={(e) => setBlynkTemplateId(e.target.value)}
                      placeholder="TMPLxxxxxx"
                    />
                  </label>
                  <label style={{ display: "grid", gap: "4px", fontSize: "12px" }}>
                    <span>Blynk Auth Token</span>
                    <input
                      type="text"
                      value={blynkAuthToken}
                      onChange={(e) => setBlynkAuthToken(e.target.value)}
                      placeholder="Dán Auth Token từ Blynk"
                      autoComplete="off"
                    />
                  </label>
                </>
              )}
              {showSupabase && (
                <>
                  <label style={{ display: "grid", gap: "4px", fontSize: "12px" }}>
                    <span>Supabase URL</span>
                    <input
                      type="text"
                      value={supabaseUrl}
                      onChange={(e) => setSupabaseUrl(e.target.value)}
                      placeholder="https://xxx.supabase.co/rest/v1/iot_telemetry"
                    />
                  </label>
                  <label style={{ display: "grid", gap: "4px", fontSize: "12px" }}>
                    <span>Supabase Anon Key</span>
                    <input
                      type="text"
                      value={supabaseAnonKey}
                      onChange={(e) => setSupabaseAnonKey(e.target.value)}
                      placeholder="eyJ..."
                      autoComplete="off"
                    />
                  </label>
                </>
              )}
              {showRfid && (
                <label style={{ display: "grid", gap: "4px", fontSize: "12px" }}>
                  <span>Mã UID thẻ RFID (vd: A1 B2 C3 D4)</span>
                  <input type="text" value={rfidUid} onChange={(e) => setRfidUid(e.target.value)} placeholder="A1 B2 C3 D4" />
                </label>
              )}
            </div>
          </div>
        )}

        <div className="row-actions" style={{ flexWrap: "wrap", gap: "6px" }}>
          <span style={{ fontSize: "12px", color: "#94a3b8", marginRight: "4px" }}>Nhảy tới vùng:</span>
          <button type="button" className="btn quiet sm" onClick={() => jumpToLine(sectionAnchors.top)}>
            Đầu file / Cấu hình
          </button>
          <button type="button" className="btn quiet sm" onClick={() => jumpToLine(sectionAnchors.pins)}>
            Bảng chân #define
          </button>
          <button type="button" className="btn quiet sm" onClick={() => jumpToLine(sectionAnchors.setup)}>
            Hàm setup()
          </button>
          <button type="button" className="btn quiet sm" onClick={() => jumpToLine(sectionAnchors.loop)}>
            Vòng lặp loop()
          </button>
        </div>

        <section ref={scrollRef} className="ide-code-scroll" aria-label="Trình xem mã nguồn Arduino có đánh số dòng">
          {parsedLines.map((line) => (
            <div key={`line-${line.ln}`} data-line={line.ln} className="ide-line">
              <span className="ide-ln">{line.ln}</span>
              <span>
                {line.tokens.map((tok) =>
                  tok.cls ? (
                    <span key={tok.key} className={tok.cls}>
                      {tok.text}
                    </span>
                  ) : (
                    tok.text
                  ),
                )}
                {line.matchedPin && onJumpToPin && (
                  <button
                    type="button"
                    className="btn quiet sm"
                    style={{
                      marginLeft: "10px",
                      padding: "1px 8px",
                      minHeight: "22px",
                      fontSize: "11px",
                      background: "rgba(20, 184, 166, 0.16)",
                      color: "#5eead4",
                      borderColor: "#14b8a6",
                    }}
                    onClick={() => onJumpToPin(line.matchedPin)}
                  >
                    → Xem dây trên sơ đồ
                  </button>
                )}
              </span>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
