// Visual JSON builders for Admin CRUD forms (S-06, S-07) with live JSON.parse validation fallback.
import { useEffect, useId, useRef, useState } from "react";

const INTERFACE_TYPES = [
  "DIGITAL_IN",
  "DIGITAL_IN_PULLUP",
  "DIGITAL_OUT",
  "ADC",
  "PWM",
  "I2C",
  "SPI",
  "ONEWIRE",
  "UART_AUX",
  "DIGITAL_DUAL",
  "RELAY_LOAD",
  "POWER_RAIL",
];

const CONNECTS_TO_OPTIONS = [
  "POWER_3V3",
  "POWER_5V",
  "POWER_LOGIC",
  "EXT_5V",
  "GND",
  "DIGITAL_IN",
  "DIGITAL_IN_PULLUP",
  "DIGITAL_OUT",
  "ADC",
  "PWM",
  "I2C_SDA",
  "I2C_SCL",
  "SPI_MOSI",
  "SPI_MISO",
  "SPI_SCK",
  "ONEWIRE",
  "UART_RX",
  "UART_TX",
];

function useStableKeys(count, seed) {
  const counterRef = useRef(0);
  const keysRef = useRef(/** @type {string[]} */ ([]));
  const lastSeedRef = useRef(seed);

  if (lastSeedRef.current !== seed) {
    lastSeedRef.current = seed;
    keysRef.current = [];
  }

  while (keysRef.current.length < count) {
    counterRef.current += 1;
    keysRef.current.push(`row-${counterRef.current}`);
  }
  if (keysRef.current.length > count) {
    keysRef.current = keysRef.current.slice(0, count);
  }

  const removeAt = (idx) => {
    keysRef.current = keysRef.current.filter((_, i) => i !== idx);
  };

  return { keys: keysRef.current, removeAt };
}

function safeParseJson(raw, fallback) {
  if (typeof raw !== "string") {
    if (raw != null && typeof raw === "object") return { ok: true, data: raw, error: null };
    return { ok: true, data: fallback, error: null };
  }
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, data: fallback, error: null };
  try {
    return { ok: true, data: JSON.parse(trimmed), error: null };
  } catch (err) {
    return {
      ok: false,
      data: fallback,
      error: err instanceof Error ? err.message : "JSON không hợp lệ",
    };
  }
}

function BuilderShell({ title, hint, value, onChange, fallback, validate, children }) {
  const uid = useId();
  const [mode, setMode] = useState("visual");
  const [rawText, setRawText] = useState(() => (typeof value === "string" ? value : JSON.stringify(fallback, null, 2)));
  const [jsonError, setJsonError] = useState(null);

  useEffect(() => {
    setRawText(typeof value === "string" ? value : JSON.stringify(fallback, null, 2));
    setJsonError(null);
  }, [value, fallback]);

  const switchToVisual = () => {
    setRawText(typeof value === "string" ? value : JSON.stringify(fallback, null, 2));
    setJsonError(null);
    setMode("visual");
  };

  const switchToJson = () => {
    const parsed = safeParseJson(value, fallback);
    if (parsed.ok) {
      setRawText(JSON.stringify(parsed.data, null, 2));
    }
    setJsonError(null);
    setMode("json");
  };

  const handleRawChange = (next) => {
    setRawText(next);
    const parsed = safeParseJson(next, fallback);
    if (!parsed.ok) {
      setJsonError(`Lỗi cú pháp JSON: ${parsed.error}`);
      return;
    }
    const shapeErr = validate ? validate(parsed.data) : null;
    if (shapeErr) {
      setJsonError(shapeErr);
      return;
    }
    setJsonError(null);
    onChange(next);
  };

  return (
    <div className="field full visual-json-builder">
      <div className="vjb-head">
        <div>
          <label htmlFor={`${uid}-json`}>{title}</label>
          {hint && <small className="muted vjb-hint">{hint}</small>}
        </div>
        <div className="vjb-tabs" role="tablist" aria-label={`Chế độ chỉnh sửa ${title}`}>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "visual"}
            className={`tab-btn sm${mode === "visual" ? " active" : ""}`}
            onClick={switchToVisual}
          >
            Chế độ Trực quan
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "json"}
            className={`tab-btn sm${mode === "json" ? " active" : ""}`}
            onClick={switchToJson}
          >
            Xem JSON nâng cao
          </button>
        </div>
      </div>

      {mode === "visual" ? (
        <div className="vjb-body">{children}</div>
      ) : (
        <div className="vjb-json-pane">
          <textarea
            id={`${uid}-json`}
            rows={7}
            className="mono"
            value={rawText}
            aria-invalid={!!jsonError}
            onChange={(e) => handleRawChange(e.target.value)}
          />
          {jsonError && (
            <p className="error" role="alert">
              {jsonError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** @param {{ value: string, onChange: (next: string) => void }} props */
export function ArduinoLibrariesBuilder({ value, onChange }) {
  const parsed = safeParseJson(value, []);
  const rows = Array.isArray(parsed.data)
    ? parsed.data.map((item) => ({
        name: String(item?.name ?? ""),
        include: String(item?.include ?? ""),
      }))
    : [];

  const rowKeys = useStableKeys(rows.length, "lib");

  const updateRows = (nextRows) => {
    onChange(JSON.stringify(nextRows));
  };

  return (
    <BuilderShell
      title="Thư viện Arduino IDE"
      hint="Khai báo tên thư viện Library Manager và file header #include tương ứng."
      value={value}
      onChange={onChange}
      fallback={[]}
      validate={(d) => (Array.isArray(d) ? null : "Dữ liệu phải là mảng JSON [{ name, include }].")}
    >
      {rows.length === 0 ? (
        <p className="vjb-empty muted">Chưa có thư viện nào (linh kiện dùng hàm chuẩn Arduino có sẵn).</p>
      ) : (
        <div className="vjb-list">
          {rows.map((row, idx) => (
            <div key={rowKeys.keys[idx]} className="vjb-row vjb-row-lib">
              <input
                type="text"
                placeholder="Tên thư viện Library Manager (vd: LiquidCrystal I2C)"
                aria-label="Tên thư viện Library Manager"
                value={row.name}
                onChange={(e) => updateRows(rows.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r)))}
              />
              <input
                type="text"
                className="mono"
                placeholder="File header #include (vd: LiquidCrystal_I2C.h)"
                aria-label="File header #include"
                value={row.include}
                onChange={(e) => updateRows(rows.map((r, i) => (i === idx ? { ...r, include: e.target.value } : r)))}
              />
              <button
                type="button"
                className="btn quiet sm"
                onClick={() => {
                  rowKeys.removeAt(idx);
                  updateRows(rows.filter((_, i) => i !== idx));
                }}
              >
                Xóa
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="vjb-actions">
        <button type="button" className="btn quiet sm" onClick={() => updateRows([...rows, { name: "", include: "" }])}>
          + Thêm thư viện
        </button>
      </div>
    </BuilderShell>
  );
}

/** @param {{ category?: string, value: string, onChange: (next: string) => void }} props */
export function PinSchemaBuilder({ category, value, onChange }) {
  const uid = useId();
  const parsed = safeParseJson(value, {});
  const obj = parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data) ? parsed.data : {};
  const isMcu = category === "MCU" || Array.isArray(obj.pins);
  const terminals = Array.isArray(obj.module_terminals)
    ? obj.module_terminals.map((t) => ({
        terminal: String(t?.terminal ?? ""),
        connects_to: String(t?.connects_to ?? "DIGITAL_IN"),
      }))
    : [];
  const termKeys = useStableKeys(terminals.length, "term");

  const [mcuRaw, setMcuRaw] = useState(() => (typeof value === "string" ? value : JSON.stringify(obj, null, 2)));
  const [mcuErr, setMcuErr] = useState(null);

  useEffect(() => {
    const nextData = safeParseJson(value, {}).data;
    setMcuRaw(typeof value === "string" ? value : JSON.stringify(nextData, null, 2));
    setMcuErr(null);
  }, [value]);

  if (isMcu) {
    const pinCount = Array.isArray(obj.pins) ? obj.pins.length : 0;
    const handleMcuJson = (next) => {
      setMcuRaw(next);
      const res = safeParseJson(next, {});
      if (!res.ok) {
        setMcuErr(`Lỗi cú pháp JSON: ${res.error}`);
        return;
      }
      if (!res.data || typeof res.data !== "object" || Array.isArray(res.data)) {
        setMcuErr("Sơ đồ chân MCU phải là JSON object hợp lệ.");
        return;
      }
      setMcuErr(null);
      onChange(next);
    };

    return (
      <div className="field full visual-json-builder">
        <div className="vjb-head">
          <div>
            <label htmlFor={`${uid}-mcu-json`}>Sơ đồ chân pin (JSON)</label>
            <small className="muted vjb-hint">Chế độ bảo vệ MCU — kiểm tra cú pháp JSON trực tiếp.</small>
          </div>
          <span className="tag status-info">Mạch MCU</span>
        </div>
        <div className="vjb-mcu-banner">
          <strong>Mạch MCU có {pinCount} chân GPIO định nghĩa</strong>
          <small className="muted">
            Giữ nguyên cấu trúc <code>pins</code> để Rule Engine phân bổ chân an toàn không xung đột.
          </small>
        </div>
        <textarea
          id={`${uid}-mcu-json`}
          rows={7}
          className="mono"
          value={mcuRaw}
          aria-invalid={!!mcuErr}
          onChange={(e) => handleMcuJson(e.target.value)}
        />
        {mcuErr && (
          <p className="error" role="alert">
            {mcuErr}
          </p>
        )}
      </div>
    );
  }

  const interfaceType = String(obj.interface_type ?? "DIGITAL_IN");
  const i2cAddress = String(obj.i2c_address ?? "");
  const usageNote = String(obj.usage_note_vi ?? "");

  const interfaceOptions =
    interfaceType && !INTERFACE_TYPES.includes(interfaceType) ? [interfaceType, ...INTERFACE_TYPES] : INTERFACE_TYPES;

  const commitObj = (nextType, nextAddr, nextNote, nextTerminals) => {
    const { interface_type: _it, i2c_address: _addr, usage_note_vi: _note, module_terminals: _mt, ...rest } = obj;
    const nextObj = {
      ...rest,
      interface_type: nextType,
      ...(nextType === "I2C" && nextAddr.trim() ? { i2c_address: nextAddr.trim() } : {}),
      ...(nextNote.trim() ? { usage_note_vi: nextNote.trim() } : {}),
      module_terminals: nextTerminals,
    };
    onChange(JSON.stringify(nextObj));
  };

  return (
    <BuilderShell
      title="Sơ đồ chân pin"
      hint="Cấu hình chuẩn giao tiếp và danh sách chân kết nối của module ngoại vi."
      value={value}
      onChange={onChange}
      fallback={{ interface_type: "DIGITAL_IN", module_terminals: [] }}
      validate={(d) => (d && typeof d === "object" && !Array.isArray(d) ? null : "Sơ đồ chân pin phải là một JSON object.")}
    >
      <div className="vjb-grid">
        <div className="field">
          <label htmlFor={`${uid}-iface`}>Chuẩn giao tiếp (interface_type)</label>
          <select id={`${uid}-iface`} value={interfaceType} onChange={(e) => commitObj(e.target.value, i2cAddress, usageNote, terminals)}>
            {interfaceOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        {interfaceType === "I2C" && (
          <div className="field">
            <label htmlFor={`${uid}-i2c`}>Địa chỉ I2C (tùy chọn)</label>
            <input
              id={`${uid}-i2c`}
              type="text"
              className="mono"
              placeholder="vd: 0x27 hoặc 0x3C"
              value={i2cAddress}
              onChange={(e) => commitObj(interfaceType, e.target.value, usageNote, terminals)}
            />
          </div>
        )}

        <div className="field full">
          <label htmlFor={`${uid}-note`}>Ghi chú sử dụng tiếng Việt (tùy chọn)</label>
          <input
            id={`${uid}-note`}
            type="text"
            placeholder="vd: Cần điện trở kéo lên 4.7k hoặc tránh dùng pin strapping"
            value={usageNote}
            onChange={(e) => commitObj(interfaceType, i2cAddress, e.target.value, terminals)}
          />
        </div>
      </div>

      <div className="vjb-subhead">
        <strong>Danh sách chân module (module_terminals)</strong>
      </div>

      {terminals.length === 0 ? (
        <p className="vjb-empty muted">Chưa có chân module nào. Bấm "+ Thêm chân module" để khai báo.</p>
      ) : (
        <div className="vjb-list">
          {terminals.map((row, idx) => {
            const connOptions =
              row.connects_to && !CONNECTS_TO_OPTIONS.includes(row.connects_to)
                ? [row.connects_to, ...CONNECTS_TO_OPTIONS]
                : CONNECTS_TO_OPTIONS;
            return (
              <div key={termKeys.keys[idx]} className="vjb-row vjb-row-term">
                <input
                  type="text"
                  className="mono"
                  placeholder="Tên chân (vd: VCC, GND, DATA, SDA)"
                  aria-label="Tên chân module"
                  value={row.terminal}
                  onChange={(e) =>
                    commitObj(
                      interfaceType,
                      i2cAddress,
                      usageNote,
                      terminals.map((t, i) => (i === idx ? { ...t, terminal: e.target.value } : t)),
                    )
                  }
                />
                <select
                  aria-label="Chân nối tới (connects_to)"
                  value={row.connects_to}
                  onChange={(e) =>
                    commitObj(
                      interfaceType,
                      i2cAddress,
                      usageNote,
                      terminals.map((t, i) => (i === idx ? { ...t, connects_to: e.target.value } : t)),
                    )
                  }
                >
                  {connOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn quiet sm"
                  onClick={() => {
                    termKeys.removeAt(idx);
                    commitObj(
                      interfaceType,
                      i2cAddress,
                      usageNote,
                      terminals.filter((_, i) => i !== idx),
                    );
                  }}
                >
                  Xóa
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="vjb-actions">
        <button
          type="button"
          className="btn quiet sm"
          onClick={() => commitObj(interfaceType, i2cAddress, usageNote, [...terminals, { terminal: "", connects_to: "DIGITAL_IN" }])}
        >
          + Thêm chân module
        </button>
      </div>
    </BuilderShell>
  );
}

/** @param {{ components?: Array<{ component_code: string, name_vi: string, category?: string, status?: string }>, value: string, onChange: (next: string) => void }} props */
export function SchoolKitBuilder({ components = [], value, onChange }) {
  const parsed = safeParseJson(value, []);
  const rows = Array.isArray(parsed.data)
    ? parsed.data.map((item) => ({
        component_code: String(item?.component_code ?? ""),
        default_qty: Math.max(1, Math.min(10, Number(item?.default_qty) || 1)),
      }))
    : [];

  const kitKeys = useStableKeys(rows.length, "kit");
  const activeNonMcu = components.filter((c) => c.status === "ACTIVE" && c.category !== "MCU");
  const byCode = Object.fromEntries(components.map((c) => [c.component_code, c]));

  const updateRows = (nextRows) => {
    onChange(JSON.stringify(nextRows));
  };

  const addRow = () => {
    const used = new Set(rows.map((r) => r.component_code));
    const candidate = activeNonMcu.find((c) => !used.has(c.component_code)) ?? activeNonMcu[0];
    updateRows([...rows, { component_code: candidate?.component_code ?? "", default_qty: 1 }]);
  };

  return (
    <BuilderShell
      title="Linh kiện trường thường phát"
      hint="Chọn sẵn các module gợi ý khi sinh viên bắt đầu từ chủ đề mẫu này."
      value={value}
      onChange={onChange}
      fallback={[]}
      validate={(d) => (Array.isArray(d) ? null : "Dữ liệu phải là mảng JSON [{ component_code, default_qty }].")}
    >
      {rows.length === 0 ? (
        <p className="vjb-empty muted">Chưa có linh kiện mẫu nào được gắn cho chủ đề này.</p>
      ) : (
        <div className="vjb-list">
          {rows.map((row, idx) => {
            const hasInActive = activeNonMcu.some((c) => c.component_code === row.component_code);
            const fallbackComp = byCode[row.component_code];
            return (
              <div key={kitKeys.keys[idx]} className="vjb-row vjb-row-kit">
                <select
                  aria-label="Chọn linh kiện mẫu"
                  value={row.component_code}
                  onChange={(e) => updateRows(rows.map((r, i) => (i === idx ? { ...r, component_code: e.target.value } : r)))}
                >
                  {!row.component_code && <option value="">— Chọn linh kiện —</option>}
                  {row.component_code && !hasInActive && (
                    <option value={row.component_code}>
                      {fallbackComp ? `${fallbackComp.name_vi} (${fallbackComp.component_code})` : row.component_code}
                    </option>
                  )}
                  {activeNonMcu.map((c) => (
                    <option key={c.component_code} value={c.component_code}>
                      {c.name_vi} ({c.component_code})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={10}
                  aria-label="Số lượng mặc định"
                  value={row.default_qty}
                  onChange={(e) => {
                    const qty = Math.max(1, Math.min(10, Number(e.target.value) || 1));
                    updateRows(rows.map((r, i) => (i === idx ? { ...r, default_qty: qty } : r)));
                  }}
                />
                <button
                  type="button"
                  className="btn quiet sm"
                  onClick={() => {
                    kitKeys.removeAt(idx);
                    updateRows(rows.filter((_, i) => i !== idx));
                  }}
                >
                  Xóa
                </button>
              </div>
            );
          })}
        </div>
      )}
      <div className="vjb-actions">
        <button type="button" className="btn quiet sm" onClick={addRow}>
          + Thêm linh kiện mẫu
        </button>
      </div>
    </BuilderShell>
  );
}

/** @param {{ value: string, onChange: (next: string) => void }} props */
export function SuggestedFunctionsBuilder({ value, onChange }) {
  const parsed = safeParseJson(value, []);
  const rows = Array.isArray(parsed.data) ? parsed.data.map((x) => String(x ?? "")) : [];

  const fnKeys = useStableKeys(rows.length, "fn");

  const updateRows = (nextRows) => {
    onChange(JSON.stringify(nextRows));
  };

  return (
    <BuilderShell
      title="Chức năng gợi ý mẫu"
      hint="Danh sách gợi ý nhanh giúp sinh viên định hình bài toán ở màn S-04."
      value={value}
      onChange={onChange}
      fallback={[]}
      validate={(d) => (Array.isArray(d) ? null : "Dữ liệu phải là mảng JSON các chuỗi string[].")}
    >
      {rows.length === 0 ? (
        <p className="vjb-empty muted">Chưa có gợi ý chức năng nào.</p>
      ) : (
        <div className="vjb-list">
          {rows.map((fnText, idx) => (
            <div key={fnKeys.keys[idx]} className="vjb-row vjb-row-fn">
              <input
                type="text"
                placeholder="Mô tả chức năng gợi ý (vd: Đọc cảm biến và cảnh báo qua còi)"
                aria-label={`Gợi ý chức năng ${idx + 1}`}
                value={fnText}
                onChange={(e) => updateRows(rows.map((item, i) => (i === idx ? e.target.value : item)))}
              />
              <button
                type="button"
                className="btn quiet sm"
                onClick={() => {
                  fnKeys.removeAt(idx);
                  updateRows(rows.filter((_, i) => i !== idx));
                }}
              >
                Xóa
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="vjb-actions">
        <button type="button" className="btn quiet sm" onClick={() => updateRows([...rows, ""])}>
          + Thêm gợi ý chức năng
        </button>
      </div>
    </BuilderShell>
  );
}
