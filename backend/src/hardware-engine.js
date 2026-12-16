// T0 Deterministic Hardware Rule Engine + BOM Calculator + Output Gate (BR-03, BR-04, BR-05, BR-06, BR-07).
// LLM NEVER assigns GPIO pins or computes BOM prices — this module owns 100% of electronic correctness.

const WIRE_COLORS = {
  POWER_5V: { hex: "#DC2626", name: "Đỏ" },
  EXT_5V: { hex: "#DC2626", name: "Đỏ (Nguồn phụ 5V)" },
  POWER_3V3: { hex: "#EA580C", name: "Cam" },
  GND: { hex: "#171717", name: "Đen" },
  I2C_SDA: { hex: "#2563EB", name: "Xanh dương" },
  I2C_SCL: { hex: "#CA8A04", name: "Vàng" },
};
const SIGNAL_PALETTE = [
  { hex: "#16A34A", name: "Xanh lá" },
  { hex: "#9333EA", name: "Tím" },
  { hex: "#0891B2", name: "Ngọc" },
  { hex: "#DB2777", name: "Hồng" },
];

const parseJson = (v, fallback = {}) => {
  if (v && typeof v === "object") return v;
  try {
    return JSON.parse(String(v ?? "")) ?? fallback;
  } catch {
    return fallback;
  }
};

const RELAY_CODE = "ACT_RELAY_1CH";
/** Pump / DC fan: switched by a relay contact, never connected straight to the supply */
const isRelayLoad = (schema) => schema.interface_type === "RELAY_LOAD" || Boolean(schema.requires_relay_channel);

/** @param {string} code */
const macroBase = (code) => code.replace(/[^A-Z0-9]+/gi, "_").toUpperCase();

/**
 * Validate connectivity vs MCU built-in WiFi (BR-03) and normalize required components + automatic relay/power accessories (BR-05).
 */
export function runHardwareRuleEngine({ mcu, componentsMap, specCard, ownedMap, previousSnapshot = null }) {
  const mode = specCard.connectivity_mode ?? "OFFLINE";
  if ((mode === "BLYNK" || mode === "SUPABASE_WEB") && !Number(mcu.has_builtin_wifi)) {
    return {
      ok: false,
      httpStatus: 422,
      code: "ERR_WIFI_UNSUPPORTED_ON_MCU",
      message_vi: `Mạch ${mcu.name_vi} không có WiFi tích hợp nên không thể kết nối trực tiếp với ${mode === "BLYNK" ? "Blynk" : "Web Supabase"}.`,
      resolution_options: [
        { action: "SWITCH_MCU", target_mcu: "MCU_ESP32_DEVKIT_V1", label_vi: "Đổi sang mạch ESP32 DevKit V1 (có WiFi + nhiều chân GPIO)" },
        { action: "SWITCH_MCU", target_mcu: "MCU_ESP8266_NODEMCU", label_vi: "Đổi sang mạch ESP8266 NodeMCU (có WiFi)" },
        { action: "SWITCH_CONNECTIVITY", target_mode: "OFFLINE", label_vi: "Giữ mạch Arduino Uno R3 và chuyển sang chế độ Offline tại chỗ" },
      ],
    };
  }

  // Gather active component counts from specCard
  const tally = new Map();
  tally.set(mcu.component_code, 1);
  for (const item of specCard.required_components_tally ?? []) {
    if (!item?.component_code || item.component_code === mcu.component_code) continue;
    const qty = Number(item.qty_required ?? 1);
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) {
      return { ok: false, httpStatus: 400, code: "ERR_INVALID_QTY", message_vi: `Số lượng linh kiện ${item.component_code} phải là số nguyên trong đoạn [1, 20].` };
    }
    const comp = componentsMap.get(item.component_code);
    if (!comp) return { ok: false, httpStatus: 400, code: "ERR_UNKNOWN_COMPONENT", message_vi: `Không tìm thấy linh kiện ${item.component_code} trong Kho.` };
    // BR-15: the tally of a Spec Card saved before an MCU switch may still hold the old board; only the chosen one is used
    if (comp.category === "MCU") continue;
    if (comp.status !== "ACTIVE") return { ok: false, httpStatus: 409, code: "ERR_ARCHIVED_COMPONENT", message_vi: `Linh kiện ${comp.name_vi} đã ngừng sử dụng (ARCHIVED), vui lòng thay thế bằng mã ACTIVE.` };
    tally.set(item.component_code, (tally.get(item.component_code) ?? 0) + qty);
  }

  // Ensure every component referenced in enabled functions is included
  for (const fn of specCard.functions ?? []) {
    if (fn.enabled === false) continue;
    for (const code of [...(fn.input_component_codes ?? []), ...(fn.output_component_codes ?? [])]) {
      const comp = componentsMap.get(code);
      if (!comp) return { ok: false, httpStatus: 400, code: "ERR_UNKNOWN_COMPONENT", message_vi: `Chức năng "${fn.title_vi}" tham chiếu linh kiện chưa có trong Kho: ${code}.` };
      if (comp.status !== "ACTIVE") return { ok: false, httpStatus: 409, code: "ERR_ARCHIVED_COMPONENT", message_vi: `Linh kiện ${comp.name_vi} đã ở trạng thái ARCHIVED.` };
      if (!tally.has(code)) tally.set(code, 1);
    }
  }

  // BR-05: Relay auto-insertion for heavy relay loads (Pump / DC Fan), one relay channel per load
  let relayLoadsCount = 0;
  for (const [code, qty] of tally.entries()) {
    if (isRelayLoad(parseJson(componentsMap.get(code)?.pin_schema_json, {}))) relayLoadsCount += qty;
  }
  const existingRelays = tally.get(RELAY_CODE) ?? 0;
  if (relayLoadsCount > existingRelays) {
    if (componentsMap.get(RELAY_CODE)?.status !== "ACTIVE") {
      return { ok: false, httpStatus: 409, code: "ERR_ARCHIVED_COMPONENT", message_vi: "Bơm/Quạt cần Module Rơ-le nhưng Rơ-le đang không khả dụng trong Kho, nên không thể nối dây an toàn (BR-05)." };
    }
    tally.set(RELAY_CODE, relayLoadsCount);
  }

  // BR-05: Power consumption & external 5V warning check
  let totalBoardRailMa = 0;
  let hasExternalPowerComponent = false;
  const servoCount = tally.get("ACT_SERVO_SG90") ?? 0;
  for (const [code, qty] of tally.entries()) {
    if (code === mcu.component_code) continue;
    const comp = componentsMap.get(code);
    if (!comp) continue;
    if (Number(comp.requires_external_power)) hasExternalPowerComponent = true;
    else totalBoardRailMa += Number(comp.peak_current_ma ?? 0) * qty;
  }
  const boardMaxMa = Number(mcu.peak_current_ma ?? 400);
  const needsExternal5V = hasExternalPowerComponent || servoCount >= 2 || totalBoardRailMa > boardMaxMa;
  if (needsExternal5V && !tally.has("PWR_EXT_5V_2A") && componentsMap.get("PWR_EXT_5V_2A")?.status === "ACTIVE") {
    tally.set("PWR_EXT_5V_2A", 1);
  }

  // Build deterministic pin allocation (BR-04)
  const mcuSchema = parseJson(mcu.pin_schema_json, {});
  const pins = [...(mcuSchema.pins ?? [])];
  const forbidden = new Set(mcuSchema.forbidden_pins ?? []);
  const pinMap = new Map(pins.map((p) => [p.pin_id, p]));
  const usedPins = new Set();
  let i2cClaimed = false;
  const usedI2cAddresses = new Set();
  let spiClaimed = false;
  let uartClaimed = false;

  // Pin Affinity from previous version (UC-05)
  const prevMap = new Map();
  if (previousSnapshot?.wiring_view_json) {
    const prevWiring = parseJson(previousSnapshot.wiring_view_json, {});
    for (const c of prevWiring.pin_constants ?? []) {
      prevMap.set(`${c.instance_key}:${c.terminal}`, c.pin_id);
    }
  }

  // Expand module instances excluding MCU & PWR_EXT
  /** @type {{instance_key: string, node_id: string, component_code: string, comp: any, schema: any, label: string}[]} */
  const instances = [];
  let modIdx = 1;
  for (const [code, qty] of tally.entries()) {
    if (code === mcu.component_code) continue;
    const comp = componentsMap.get(code);
    const schema = parseJson(comp.pin_schema_json, {});
    for (let i = 1; i <= qty; i++) {
      instances.push({
        instance_key: qty > 1 ? `${code}#${i}` : code,
        node_id: `NODE_MOD_${modIdx++}`,
        component_code: code,
        comp,
        schema,
        label: qty > 1 ? `${comp.name_vi} #${i}` : comp.name_vi,
      });
    }
  }

  // Sort by highest constraint priority: I2C -> SPI -> UART_AUX -> ADC -> PWM -> ONEWIRE -> DIGITAL_OUT -> DIGITAL_IN
  const priorityScore = (inst) => {
    const t = inst.schema.interface_type;
    if (t === "I2C") return 1;
    if (t === "SPI") return 2;
    if (t === "UART_AUX") return 3;
    if (t === "ADC") return 4;
    if (t === "PWM") return 5;
    if (t === "ONEWIRE" || t === "DIGITAL_ARRAY" || t === "DIGITAL_DUAL") return 6;
    if (t === "DIGITAL_OUT") return 7;
    if (t === "DIGITAL_IN") return 8;
    return 9;
  };
  instances.sort((a, b) => priorityScore(a) - priorityScore(b));

  // BR-05: pair every relay load with its own relay channel: EXT_5V -> COM, NO -> load (+)
  const relayInstances = instances.filter((i) => i.component_code === RELAY_CODE);
  const relayLoads = instances.filter((i) => isRelayLoad(i.schema));
  const relayOfLoad = new Map(relayLoads.map((load, i) => [load.instance_key, relayInstances[i]]));
  const loadOfRelay = new Map(relayLoads.map((load, i) => [relayInstances[i].instance_key, load]));

  const allocatePin = (cap, preferredPinId, allowDigitalFallback = false) => {
    const isOk = (p, requiredCap) =>
      p &&
      !forbidden.has(p.pin_id) &&
      !usedPins.has(p.pin_id) &&
      (p.caps ?? []).includes(requiredCap) &&
      !(requiredCap === "DIGITAL_OUT" && p.input_only) &&
      !(requiredCap === "PWM" && p.input_only);

    if (preferredPinId && isOk(pinMap.get(preferredPinId), cap)) {
      usedPins.add(preferredPinId);
      return pinMap.get(preferredPinId);
    }
    // Prefer input_only pins (GPIO34-39) first for DIGITAL_IN to save versatile pins!
    const ordered = [...pins].sort((a, b) => {
      if (cap === "DIGITAL_IN" && Boolean(a.input_only) !== Boolean(b.input_only)) return a.input_only ? -1 : 1;
      if (Boolean(a.boot_sensitive) !== Boolean(b.boot_sensitive)) return a.boot_sensitive ? 1 : -1;
      return 0;
    });
    const match = ordered.find((p) => isOk(p, cap));
    if (match) {
      usedPins.add(match.pin_id);
      return match;
    }
    if (allowDigitalFallback) {
      const fb = ordered.find((p) => isOk(p, "DIGITAL_IN"));
      if (fb) {
        usedPins.add(fb.pin_id);
        return { ...fb, used_fallback_digital: true };
      }
    }
    return null;
  };

  /** @type {{macro_name: string, pin_number_in_code: string, pin_id: string, board_label: string, component_code: string, instance_key: string, terminal: string, connects_to: string, digital_fallback?: boolean, drives_component_code?: string, drives_instance_key?: string}[]} */
  const pinConstants = [];
  /** @type {any[]} */
  const wires = [];
  /** @type {any[]} */
  const powerWarnings = [];
  const moduleNodes = [];
  const activeLeft = new Set(["3V3", "GND"]);
  const activeRight = new Set(["5V", "GND"]);
  let wireIdx = 1;
  let colorIdx = 0;

  if (needsExternal5V) {
    powerWarnings.push({
      severity: "HIGH",
      title_vi: "Bắt buộc dùng Nguồn phụ 5V ngoài & Nối chung GND",
      message_vi: `Mạch tiêu thụ dòng đỉnh cao (${totalBoardRailMa} mA trên rail mạch hoặc có Bơm/Quạt/Rơ-le/${servoCount} Servo). Tuyệt đối không lấy nguồn trực tiếp từ chân 5V của ${mcu.name_vi}; hãy cấp bằng Nguồn phụ 5V-2A và BẮT BUỘC nối chung dây GND với mạch.`,
    });
  }

  if (relayLoads.length) {
    powerWarnings.push({
      severity: "HIGH",
      title_vi: "Thử Rơ-le trước khi nối Bơm/Quạt",
      message_vi: "Dương nguồn phụ 5V vào chân COM, chân NO của Rơ-le ra cực dương Bơm/Quạt. Nạp code và kiểm tra Rơ-le nhả khi chưa kích rồi mới nối tải; nếu Rơ-le đóng ngay lúc nghỉ thì module kích mức THẤP, hãy đổi RELAY_MUC_BAT trong code thành LOW.",
    });
  }

  for (const inst of instances) {
    const terminals = inst.schema.module_terminals ?? [];
    const drivenLoad = loadOfRelay.get(inst.instance_key);
    moduleNodes.push({
      node_id: inst.node_id,
      component_code: inst.component_code,
      instance_label_vi: inst.label,
      terminals: [...terminals.map((t) => t.terminal), ...(drivenLoad ? ["COM", "NO"] : [])],
    });
    if (drivenLoad) {
      wires.push({ wire_id: `W-${String(wireIdx++).padStart(2, "0")}`, from_node: inst.node_id, from_terminal: "COM", to_node: "NODE_MCU", to_terminal: "EXT_5V", wire_role: "EXT_5V", color_hex: WIRE_COLORS.EXT_5V.hex, color_name_vi: WIRE_COLORS.EXT_5V.name });
      activeRight.add("EXT_5V");
    }

    if (inst.component_code === "COM_RFID_RC522") {
      powerWarnings.push({
        severity: "HIGH",
        title_vi: "Cảnh báo điện áp 3.3V cho RFID RC522",
        message_vi: inst.schema.voltage_warning_vi ?? "Chân 3.3V của RFID RC522 BẮT BUỘC cắm vào chân 3V3 (cấm cắm 5V gây cháy chip).",
      });
    }

    // Reserve I2C bus if I2C module
    if (inst.schema.interface_type === "I2C") {
      const addr = inst.schema.i2c_address ?? "0x27";
      if (usedI2cAddresses.has(addr)) {
        return { ok: false, httpStatus: 422, code: "ERR_I2C_ADDRESS_CONFLICT", message_vi: `Xung đột địa chỉ I2C (${addr}) giữa 2 thiết bị dùng chung bus I2C.` };
      }
      usedI2cAddresses.add(addr);
      if (!i2cClaimed && mcuSchema.i2c_default) {
        usedPins.add(mcuSchema.i2c_default.sda);
        usedPins.add(mcuSchema.i2c_default.scl);
        i2cClaimed = true;
      }
    }

    // Reserve SPI bus if SPI module
    if (inst.schema.interface_type === "SPI" && !spiClaimed && mcuSchema.spi_default) {
      usedPins.add(mcuSchema.spi_default.mosi);
      usedPins.add(mcuSchema.spi_default.miso);
      usedPins.add(mcuSchema.spi_default.sck);
      spiClaimed = true;
    }

    for (const term of terminals) {
      const cto = term.connects_to;
      if (cto === "GND") {
        wires.push({ wire_id: `W-${String(wireIdx++).padStart(2, "0")}`, from_node: inst.node_id, from_terminal: term.terminal, to_node: "NODE_MCU", to_terminal: "GND", wire_role: "GND", color_hex: WIRE_COLORS.GND.hex, color_name_vi: WIRE_COLORS.GND.name });
        continue;
      }
      if (cto === "POWER_3V3") {
        wires.push({ wire_id: `W-${String(wireIdx++).padStart(2, "0")}`, from_node: inst.node_id, from_terminal: term.terminal, to_node: "NODE_MCU", to_terminal: "3V3", wire_role: "POWER_3V3", color_hex: WIRE_COLORS.POWER_3V3.hex, color_name_vi: WIRE_COLORS.POWER_3V3.name });
        continue;
      }
      const relay = relayOfLoad.get(inst.instance_key);
      if (relay && (cto === "POWER_5V" || cto === "EXT_5V")) {
        wires.push({ wire_id: `W-${String(wireIdx++).padStart(2, "0")}`, from_node: inst.node_id, from_terminal: term.terminal, to_node: relay.node_id, to_terminal: "NO", wire_role: "EXT_5V", color_hex: WIRE_COLORS.EXT_5V.hex, color_name_vi: WIRE_COLORS.EXT_5V.name });
        continue;
      }
      if (cto === "POWER_5V" || cto === "EXT_5V") {
        const useExt = cto === "EXT_5V" || (needsExternal5V && (inst.component_code === "ACT_SERVO_SG90" || inst.component_code === "ACT_RELAY_1CH"));
        wires.push({
          wire_id: `W-${String(wireIdx++).padStart(2, "0")}`,
          from_node: inst.node_id,
          from_terminal: term.terminal,
          to_node: "NODE_MCU",
          to_terminal: useExt ? "EXT_5V" : "5V",
          wire_role: useExt ? "EXT_5V" : "POWER_5V",
          color_hex: WIRE_COLORS.POWER_5V.hex,
          color_name_vi: useExt ? WIRE_COLORS.EXT_5V.name : WIRE_COLORS.POWER_5V.name,
        });
        if (useExt) activeRight.add("EXT_5V");
        continue;
      }
      if (cto === "I2C_SDA" || cto === "I2C_SCL") {
        const pinId = cto === "I2C_SDA" ? mcuSchema.i2c_default?.sda : mcuSchema.i2c_default?.scl;
        const p = pinMap.get(pinId);
        activeRight.add(pinId);
        wires.push({
          wire_id: `W-${String(wireIdx++).padStart(2, "0")}`,
          from_node: inst.node_id,
          from_terminal: term.terminal,
          to_node: "NODE_MCU",
          to_terminal: pinId,
          wire_role: cto,
          color_hex: WIRE_COLORS[cto].hex,
          color_name_vi: WIRE_COLORS[cto].name,
        });
        pinConstants.push({
          macro_name: `PIN_${macroBase(inst.instance_key)}_${term.terminal}`,
          pin_number_in_code: p?.code_id ?? pinId,
          pin_id: pinId,
          board_label: p?.label ?? pinId,
          component_code: inst.component_code,
          instance_key: inst.instance_key,
          terminal: term.terminal,
          connects_to: cto,
        });
        continue;
      }
      if (cto === "SPI_MOSI" || cto === "SPI_MISO" || cto === "SPI_SCK") {
        const key = cto.replace("SPI_", "").toLowerCase();
        const pinId = mcuSchema.spi_default?.[key];
        const col = SIGNAL_PALETTE[colorIdx++ % SIGNAL_PALETTE.length];
        activeRight.add(pinId);
        wires.push({ wire_id: `W-${String(wireIdx++).padStart(2, "0")}`, from_node: inst.node_id, from_terminal: term.terminal, to_node: "NODE_MCU", to_terminal: pinId, wire_role: "SIGNAL_GPIO", color_hex: col.hex, color_name_vi: col.name });
        pinConstants.push({
          macro_name: `PIN_${macroBase(inst.instance_key)}_${macroBase(term.terminal)}`,
          pin_number_in_code: pinMap.get(pinId)?.code_id ?? pinId,
          pin_id: pinId,
          board_label: pinMap.get(pinId)?.label ?? pinId,
          component_code: inst.component_code,
          instance_key: inst.instance_key,
          terminal: term.terminal,
          connects_to: cto,
        });
        continue;
      }
      if (cto === "UART_RX" || cto === "UART_TX") {
        const aux = mcuSchema.uart_aux?.[0];
        if (!aux) return { ok: false, httpStatus: 422, code: "ERR_INSUFFICIENT_PINS", message_vi: `Mạch ${mcu.name_vi} không có cổng UART phụ cho ${inst.label}.` };
        const pinId = cto === "UART_RX" ? aux.rx : aux.tx;
        if (!uartClaimed) {
          if (usedPins.has(aux.rx) || usedPins.has(aux.tx)) {
            return { ok: false, httpStatus: 422, code: "ERR_INSUFFICIENT_PINS", message_vi: `Chân UART phụ (${aux.rx}/${aux.tx}) đã bị chiếm bởi linh kiện khác.` };
          }
          usedPins.add(aux.rx);
          usedPins.add(aux.tx);
          uartClaimed = true;
        }
        const p = pinMap.get(pinId);
        const col = SIGNAL_PALETTE[colorIdx++ % SIGNAL_PALETTE.length];
        activeLeft.add(pinId);
        wires.push({ wire_id: `W-${String(wireIdx++).padStart(2, "0")}`, from_node: inst.node_id, from_terminal: term.terminal, to_node: "NODE_MCU", to_terminal: pinId, wire_role: "SIGNAL_GPIO", color_hex: col.hex, color_name_vi: col.name });
        pinConstants.push({
          macro_name: `PIN_${macroBase(inst.instance_key)}_${term.terminal}`,
          pin_number_in_code: p?.code_id ?? pinId,
          pin_id: pinId,
          board_label: p?.label ?? pinId,
          component_code: inst.component_code,
          instance_key: inst.instance_key,
          terminal: term.terminal,
          connects_to: cto,
        });
        continue;
      }

      // Single GPIO / ADC / PWM / ONEWIRE pin
      const preferred = prevMap.get(`${inst.instance_key}:${term.terminal}`);
      const allocated = allocatePin(cto, preferred, Boolean(inst.schema.supports_digital_fallback));
      if (!allocated) {
        return {
          ok: false,
          httpStatus: 422,
          code: "ERR_INSUFFICIENT_PINS",
          message_vi: `Mạch ${mcu.name_vi} không đủ chân loại ${cto} cho linh kiện "${inst.label}". Hãy đổi lên mạch ESP32 DevKit V1 hoặc giảm bớt chức năng phụ.`,
          resolution_options: mcu.component_code !== "MCU_ESP32_DEVKIT_V1" ? [{ action: "SWITCH_MCU", target_mcu: "MCU_ESP32_DEVKIT_V1", label_vi: "Đổi sang ESP32 DevKit V1 (nhiều chân GPIO & 6 chân ADC1)" }] : [],
        };
      }
      // An analog module read as a digital threshold is wired from its DO pin, not from A0
      const terminalName = allocated.used_fallback_digital ? "DO" : term.terminal;
      const col = SIGNAL_PALETTE[colorIdx++ % SIGNAL_PALETTE.length];
      if (allocated.input_only || cto === "ADC") activeLeft.add(allocated.pin_id);
      else activeRight.add(allocated.pin_id);
      wires.push({
        wire_id: `W-${String(wireIdx++).padStart(2, "0")}`,
        from_node: inst.node_id,
        from_terminal: terminalName,
        to_node: "NODE_MCU",
        to_terminal: allocated.pin_id,
        wire_role: "SIGNAL_GPIO",
        color_hex: col.hex,
        color_name_vi: col.name,
        note_vi: allocated.used_fallback_digital ? "Đã tự động chuyển sang chân đọc ngưỡng Digital (xoay biến trở xanh trên module)." : undefined,
      });
      pinConstants.push({
        macro_name: `PIN_${macroBase(inst.instance_key)}_${macroBase(terminalName)}`,
        pin_number_in_code: allocated.code_id ?? allocated.pin_id,
        pin_id: allocated.pin_id,
        board_label: allocated.label ?? allocated.pin_id,
        component_code: inst.component_code,
        instance_key: inst.instance_key,
        terminal: terminalName,
        connects_to: cto,
        ...(allocated.used_fallback_digital ? { digital_fallback: true } : {}),
        ...(drivenLoad ? { drives_component_code: drivenLoad.component_code, drives_instance_key: drivenLoad.instance_key } : {}),
      });
    }
  }

  // Step-by-step wiring checklist (Safety first: GND -> 3.3V -> 5V/EXT_5V -> Signals)
  const sortedWires = [...wires].sort((a, b) => {
    const rank = (r) => (r === "GND" ? 1 : r === "POWER_3V3" ? 2 : r === "POWER_5V" || r === "EXT_5V" ? 3 : 4);
    return rank(a.wire_role) - rank(b.wire_role);
  });
  const stepByStepChecklist = sortedWires.map((w, idx) => {
    const mod = moduleNodes.find((m) => m.node_id === w.from_node);
    const target = w.to_terminal === "EXT_5V" ? "Nguồn phụ 5V ngoài" : w.to_node === "NODE_MCU" ? mcu.name_vi : (moduleNodes.find((m) => m.node_id === w.to_node)?.instance_label_vi ?? w.to_node);
    const phase =
      w.wire_role === "GND"
        ? "Bước nối đất chung (GND)"
        : w.wire_role === "POWER_3V3"
          ? "Bước cấp nguồn 3.3V (Lưu ý chống cháy)"
          : w.wire_role === "POWER_5V" || w.wire_role === "EXT_5V"
            ? "Bước cấp nguồn 5V"
            : "Bước đấu dây tín hiệu";
    return {
      step_id: `STEP-${String(idx + 1).padStart(2, "0")}`,
      phase_vi: `${idx === 0 ? "Rút cáp USB trước khi cắm • " : ""}${phase}`,
      wire_id: w.wire_id,
      instruction_vi: `Dùng dây màu ${w.color_name_vi} nối chân ${w.from_terminal} của ${mod?.instance_label_vi ?? w.from_node} vào chân ${w.to_terminal} trên ${target}.${w.note_vi ? ` (${w.note_vi})` : ""}`,
    };
  });

  // Compute 2-group BOM (BR-07)
  const reusedItems = [];
  const toBuyItems = [];
  let totalAdditionalCostVnd = 0;
  let totalSavedVnd = 0;
  for (const [code, qtyRequired] of tally.entries()) {
    const comp = componentsMap.get(code);
    const qtyOwned = ownedMap.get(code) ?? 0;
    const qtyReused = Math.min(qtyRequired, qtyOwned);
    const qtyToBuy = Math.max(0, qtyRequired - qtyOwned);
    const unitPrice = Number(comp.reference_price_vnd ?? 0);
    if (qtyReused > 0) {
      totalSavedVnd += qtyReused * unitPrice;
      reusedItems.push({ component_code: code, name_vi: comp.name_vi, qty: qtyReused, unit_price_vnd: unitPrice, cost_vnd: 0 });
    }
    if (qtyToBuy > 0) {
      const lineCost = qtyToBuy * unitPrice;
      totalAdditionalCostVnd += lineCost;
      toBuyItems.push({ component_code: code, name_vi: comp.name_vi, qty: qtyToBuy, unit_price_vnd: unitPrice, cost_vnd: lineCost, purchase_url: comp.purchase_url ?? "" });
    }
  }

  const unusedOwnedItems = [];
  for (const [code, qtyOwned] of ownedMap.entries()) {
    const qtyUsed = tally.get(code) ?? 0;
    const qtyUnused = qtyOwned - qtyUsed;
    if (qtyUnused > 0) {
      const comp = componentsMap.get(code);
      unusedOwnedItems.push({
        component_code: code,
        name_vi: comp?.name_vi ?? code,
        qty: qtyUnused,
      });
    }
  }
  const extraOwnedItems = Array.isArray(specCard.extra_owned_items) ? specCard.extra_owned_items : [];

  // Diff summary against previous snapshot (UC-05)
  let diffSummary = null;
  if (previousSnapshot) {
    const prevBom = parseJson(previousSnapshot.bom_json, {});
    const prevWiring = parseJson(previousSnapshot.wiring_view_json, {});
    const prevCounts = new Map();
    for (const x of [...(prevBom.reused_items ?? []), ...(prevBom.to_buy_items ?? [])]) {
      prevCounts.set(x.component_code, (prevCounts.get(x.component_code) ?? 0) + x.qty);
    }
    const addedComponents = [];
    const removedComponents = [];
    for (const [code, qty] of tally.entries()) {
      const oldQty = prevCounts.get(code) ?? 0;
      if (qty > oldQty) addedComponents.push({ component_code: code, name_vi: componentsMap.get(code)?.name_vi ?? code, delta_qty: qty - oldQty });
    }
    for (const [code, oldQty] of prevCounts.entries()) {
      const newQty = tally.get(code) ?? 0;
      if (oldQty > newQty) removedComponents.push({ component_code: code, name_vi: componentsMap.get(code)?.name_vi ?? code, delta_qty: oldQty - newQty });
    }
    const sig = (w) => `${w.from_terminal}->${w.to_terminal}:${w.wire_role}`;
    const oldWireSet = new Set((prevWiring.wires ?? []).map(sig));
    const newWireSet = new Set(wires.map(sig));
    const wiresUnchanged = wires.filter((w) => oldWireSet.has(sig(w))).length;
    const wiresAdded = wires.filter((w) => !oldWireSet.has(sig(w))).map((w) => `${w.from_terminal} → ${w.to_terminal} (${w.color_name_vi})`);
    const wiresRemoved = (prevWiring.wires ?? []).filter((w) => !newWireSet.has(sig(w))).map((w) => `${w.from_terminal} → ${w.to_terminal}`);
    diffSummary = {
      compared_to_version: previousSnapshot.version_number,
      added_components: addedComponents,
      removed_components: removedComponents,
      wires_unchanged_count: wiresUnchanged,
      wires_added: wiresAdded,
      wires_removed: wiresRemoved,
    };
  }

  return {
    ok: true,
    lockedSpec: { ...specCard, mcu_component_code: mcu.component_code, connectivity_mode: mode, required_components_tally: [...tally.entries()].map(([component_code, qty_required]) => ({ component_code, qty_required })) },
    bom: {
      reused_items: reusedItems,
      to_buy_items: toBuyItems,
      unused_owned_items: unusedOwnedItems,
      extra_owned_items: extraOwnedItems,
      total_additional_cost_vnd: totalAdditionalCostVnd,
      total_saved_vnd: totalSavedVnd,
    },
    wiringView: {
      layout_mode: "HUB_AND_SPOKE_2D",
      power_warnings: powerWarnings,
      board_node: { node_id: "NODE_MCU", component_code: mcu.component_code, title_vi: `Mạch chính: ${mcu.name_vi}`, active_pins_left: [...activeLeft], active_pins_right: [...activeRight] },
      module_nodes: moduleNodes,
      wires,
      pin_constants: pinConstants,
      step_by_step_checklist: stepByStepChecklist,
    },
    pinConstants,
    diffSummary,
  };
}

export { validateFirmwareOutputGate } from "./output-gate.js";
