// T1 AI Client for IOT102 Studio: guided Spec Card extraction + .ino / Blynk / Supabase Mức 1 generation + Output Gate bounded repair.
// Supports both real OpenAI-compatible/Gemini endpoints (when AI_API_KEY + AI_MODEL are configured) and a rich deterministic offline engine.
import { randomUUID } from "node:crypto";
import { audit } from "./audit.js";
import { buildFirmware } from "./firmware-template.js";
import { RELAY_ACTIVE_MACRO, RELAY_ACTIVE_VALUE, RELAY_IDLE_MACRO, SENSOR_DIGITAL_LOGIC } from "./hardware-engine.js";
import { extractCodeVirtualPins, extractGuideVirtualPins, validateFirmwareOutputGate } from "./output-gate.js";

const UNMET_PATTERNS = [
  { re: /camera|esp32[\s-]*cam|nhan dien khuon mat|bien so/i, keyword: "Camera AI ESP32-CAM", alt: "Module đọc thẻ từ RFID RC522 hoặc Cảm biến vân tay AS608" },
  { re: /bui min|pm2\.?5/i, keyword: "Cảm biến bụi mịn PM2.5", alt: "Cảm biến khí gas & khói MQ-2" },
  { re: /nhip tim|spo2|max30102/i, keyword: "Cảm biến nhịp tim SpO2 MAX30102", alt: "Chưa hỗ trợ nhóm cảm biến y tế trong Kho IOT102 bản v1.0" },
  { re: /\bgps\b|dinh vi|sim800|gsm|\b4g\b/i, keyword: "Module định vị GPS / SIM 4G", alt: "Kết nối WiFi qua Blynk / Supabase trên ESP8266 hoặc ESP32" },
  { re: /loadcell|can nang|hx711/i, keyword: "Cảm biến cân nặng Loadcell HX711", alt: "Cảm biến vật cản hồng ngoại IR hoặc Siêu âm HC-SR04" },
];

/**
 * Replaces raw catalog codes (SEN_RAIN, PWR_EXT_5V_2A, ACT_SERVO_SG90...) in AI replies
 * with friendly Vietnamese component names from the catalog without touching schema data.
 * @param {string} text
 * @param {Array<{ component_code?: string, name_vi?: string }>} components
 * @returns {string}
 */
export function humanizeComponentCodesInText(text, components) {
  let out = String(text ?? "");
  if (!out || !Array.isArray(components) || components.length === 0) return out;
  const sorted = [...components]
    .filter((c) => c?.component_code && c?.name_vi)
    .sort((a, b) => b.component_code.length - a.component_code.length);
  for (const c of sorted) {
    const escaped = c.component_code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Strip redundant parenthesized/backticked codes after a name, e.g. "Cảm biến mưa (`SEN_RAIN`)" -> "Cảm biến mưa"
    out = out.replace(new RegExp(`\\s*\\(\`?${escaped}\`?\\)`, "g"), "");
    // Replace standalone or backticked codes with Vietnamese name
    out = out.replace(new RegExp(`\`?\\b${escaped}\\b\`?`, "g"), c.name_vi);
  }
  return out;
}

async function callOpenAiCompatible(messages, { jsonMode = true, timeoutMs = 15000 } = {}) {
  const key = process.env.AI_API_KEY;
  const model = process.env.AI_MODEL;
  if (!key || !model || process.env.LLM_PROVIDER === "mock") return null;
  const url = process.env.AI_URL ?? "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
  const r = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(timeoutMs),
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
      messages,
    }),
  });
  if (!r.ok) throw new Error(`LLM HTTP ${r.status}`);
  const payload = /** @type {{ choices?: { message?: { content?: string } }[], usage?: { prompt_tokens?: number, completion_tokens?: number } }} */ (await r.json());
  return {
    content: payload.choices?.[0]?.message?.content ?? "",
    model,
    prompt_tokens: payload.usage?.prompt_tokens ?? 0,
    completion_tokens: payload.usage?.completion_tokens ?? 0,
  };
}

const cloneSpec = (spec) => JSON.parse(JSON.stringify(spec ?? { functions: [], required_components_tally: [] }));

function addOrReplaceFunc(spec, fn) {
  const idx = spec.functions.findIndex((f) => f.func_id === fn.func_id || f.title_vi === fn.title_vi);
  if (idx >= 0) spec.functions[idx] = fn;
  else spec.functions.push(fn);
}

function recomputeTally(spec) {
  const counts = new Map();
  if (spec.mcu_component_code) counts.set(spec.mcu_component_code, 1);
  for (const f of spec.functions ?? []) {
    if (f.enabled === false) continue;
    for (const c of [...(f.input_component_codes ?? []), ...(f.output_component_codes ?? [])]) {
      counts.set(c, Math.max(counts.get(c) ?? 0, f.qty_hint?.[c] ?? 1));
    }
  }
  spec.required_components_tally = [...counts.entries()].map(([component_code, qty_required]) => ({ component_code, qty_required }));
}

const foldVi = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();

const modelKey = (s) => foldVi(s).replace(/[^a-z0-9]/g, "");
/** modules the student calls by their model name: "BME280", "DHT11", "DS18B20", "SEN0193", "OLED" */
export function namedComponents(message, activeComponents, ownedCodes = []) {
  const text = foldVi(message).replace(/(?<=[a-z])-(?=\d)/g, "");
  const said = new Set(text.split(/[^a-z0-9]+/).filter(Boolean));
  const found = new Map(); // model → the modules that carry it
  for (const c of activeComponents) {
    if (c.category === "MCU") continue;
    const models = [...String(c.name_vi).matchAll(/\b[A-Za-z]{2,}-?\d[A-Za-z0-9]*\b|\bOLED\b/g)].map((m) => modelKey(m[0])).filter((m) => m.length >= 3);
    for (const m of models) if (said.has(m)) found.set(m, [...(found.get(m) ?? []), c]);
  }
  // one model, several products: what the student owns, then the school's standard part, then the first one
  const pick = (list) => list.find((c) => ownedCodes.includes(c.component_code)) ?? list.find((c) => !c.component_code.includes("_KB_")) ?? list[0];
  return [...new Map([...found.values()].map(pick).map((c) => [c.component_code, c])).values()];
}

function deterministicChat({ project, mcu, message, activeComponents, ownedCodes, currentSpec }) {
  const spec = cloneSpec(currentSpec);
  spec.mcu_component_code = project.mcu_component_code;
  spec.connectivity_mode = spec.connectivity_mode ?? project.connectivity_mode ?? "OFFLINE";
  spec.functions = Array.isArray(spec.functions) ? spec.functions : [];

  const activeSet = new Set(activeComponents.map((c) => c.component_code));
  const activeMap = new Map(activeComponents.map((c) => [c.component_code, c]));
  const ownedSet = new Set(ownedCodes);
  const resolvedMcu = mcu ?? activeMap.get(project.mcu_component_code);
  const hasWifi = Boolean(Number(resolvedMcu?.has_builtin_wifi ?? 0));
  const rawText = String(message ?? "").trim();
  const text = foldVi(rawText);
  const addedNotes = [];
  const unmet = [];
  const named = namedComponents(rawText, activeComponents, ownedCodes);
  const namedClimate = named.find((c) => /DHT|BME|SHT|DS18|TMP117|LM35|SCD4/i.test(`${c.component_code} ${c.name_vi}`))?.component_code;
  const display = named.find((c) => c.category === "DISPLAY")?.component_code ?? "DSP_LCD_1602_I2C";

  for (const u of UNMET_PATTERNS) {
    if (u.re.test(text)) {
      unmet.push({ requested_keyword: u.keyword, suggested_alternative: u.alt });
    }
  }

  if (/blynk/i.test(text)) {
    if (!hasWifi) {
      spec.connectivity_mode = currentSpec?.connectivity_mode === "OFFLINE" ? "OFFLINE" : (currentSpec?.connectivity_mode ?? "OFFLINE");
      if (spec.connectivity_mode === "BLYNK" || spec.connectivity_mode === "SUPABASE_WEB") spec.connectivity_mode = "OFFLINE";
      addedNotes.push(
        `giữ chế độ **Offline** vì ${resolvedMcu?.name_vi ?? "Arduino Uno R3"} không có WiFi tích hợp nên không nối được Blynk (gợi ý đổi mạch sang **ESP32 DevKit V1** hoặc **ESP8266 NodeMCU** nếu cần điều khiển qua mạng)`,
      );
    } else {
      spec.connectivity_mode = "BLYNK";
      addedNotes.push("chuyển chế độ điều khiển từ xa sang **Blynk**");
    }
  } else if (/supabase|\bweb\b/i.test(text)) {
    if (!hasWifi) {
      spec.connectivity_mode = "OFFLINE";
      addedNotes.push(
        `giữ chế độ **Offline** vì ${resolvedMcu?.name_vi ?? "Arduino Uno R3"} không có WiFi tích hợp nên không gửi được Web Supabase (gợi ý đổi mạch sang **ESP32 DevKit V1** hoặc **ESP8266 NodeMCU**)`,
      );
    } else {
      spec.connectivity_mode = "SUPABASE_WEB";
      addedNotes.push("chuyển chế độ điều khiển sang **Web Supabase (Mức 1)**");
    }
  } else if (/offline|tai cho/i.test(text)) {
    spec.connectivity_mode = "OFFLINE";
    addedNotes.push("chuyển về chế độ **Offline tự động tại chỗ**");
  }

  // a number that is free, so a new function never replaces one that is already agreed
  const nextId = () => {
    let i = spec.functions.length + 1;
    while (spec.functions.some((f) => f.func_id === `FN-${String(i).padStart(2, "0")}`)) i++;
    return `FN-${String(i).padStart(2, "0")}`;
  };
  const isParkingCtx = /(bai do|\bo do\b|barie|barrier|do xe|\bxe\b)/i.test(text);
  const isTrashCtx = /(thung rac|mo nap|rac)/i.test(text);
  const isDryingCtx = /(sao phoi|phoi do|keo sao|thu sao)/i.test(text);

  if (/chay|khoi|\bgas\b|mq2|mq-2|bao chay/i.test(text) && activeSet.has("SEN_MQ2")) {
    addOrReplaceFunc(spec, {
      func_id: nextId(),
      title_vi: "Phát hiện khói & khí gas báo cháy",
      enabled: true,
      input_component_codes: ["SEN_MQ2"],
      condition_vi: "Nồng độ khói vượt ngưỡng an toàn (MQ-2 > ngưỡng cảnh báo)",
      output_component_codes: [activeSet.has("ACT_BUZZER_ACTIVE") ? "ACT_BUZZER_ACTIVE" : "ACT_LED_MODULE"].filter((c) => activeSet.has(c)),
      remote_sync: spec.connectivity_mode === "OFFLINE" ? "Cảnh báo còi tại chỗ" : `Gửi cảnh báo cháy lên ${spec.connectivity_mode}`,
    });
    addedNotes.push("Báo cháy bằng cảm biến khói MQ-2 + còi Buzzer");
  }
  if (/lua|flame|ngon lua/i.test(text) && activeSet.has("SEN_FLAME")) {
    addOrReplaceFunc(spec, {
      func_id: nextId(),
      title_vi: "Phát hiện ngọn lửa trực tiếp",
      enabled: true,
      input_component_codes: ["SEN_FLAME"],
      condition_vi: "Cảm biến Flame phát hiện tia hồng ngoại ngọn lửa",
      output_component_codes: ["ACT_BUZZER_ACTIVE"].filter((c) => activeSet.has(c)),
      remote_sync: "Kích hoạt còi báo động khẩn cấp",
    });
    addedNotes.push("Phát hiện lửa (Flame)");
  }
  const namedSensor = named.some((c) => c.category === "SENSOR");
  if ((/(co nguoi|chuyen dong|pir|\bden\b|troi toi|\bldr\b)/i.test(text) || (/anh sang/i.test(text) && !namedSensor)) && !isDryingCtx && (activeSet.has("SEN_PIR_HCSR501") || activeSet.has("SEN_LDR_LIGHT"))) {
    const inputs = [];
    if (/nguoi|chuyen dong|pir/i.test(text) && activeSet.has("SEN_PIR_HCSR501")) inputs.push("SEN_PIR_HCSR501");
    if (/toi|anh sang|ldr/i.test(text) && activeSet.has("SEN_LDR_LIGHT")) inputs.push("SEN_LDR_LIGHT");
    if (!inputs.length && activeSet.has("SEN_PIR_HCSR501")) inputs.push("SEN_PIR_HCSR501");
    addOrReplaceFunc(spec, {
      func_id: nextId(),
      title_vi: inputs.includes("SEN_LDR_LIGHT") && !inputs.includes("SEN_PIR_HCSR501") ? "Tự động bật đèn khi trời tối" : "Tự động bật đèn khi có người / trời tối",
      enabled: true,
      input_component_codes: inputs,
      condition_vi: inputs.includes("SEN_LDR_LIGHT") ? (inputs.includes("SEN_PIR_HCSR501") ? "Trời tối và phát hiện chuyển động" : "Trời tối (LDR DO = HIGH)") : "Phát hiện có người di chuyển (PIR = HIGH)",
      output_component_codes: ["ACT_LED_MODULE"].filter((c) => activeSet.has(c)),
      remote_sync: "Hiển thị trạng thái đèn lên giao diện điều khiển",
    });
    addedNotes.push("Bật đèn thông minh theo PIR/LDR");
  }
  if ((namedClimate || /(nhiet do|do am(?! dat)|quat|dht)/i.test(text)) && (namedClimate || activeSet.has("SEN_DHT11") || activeSet.has("SEN_DHT22"))) {
    const sen = namedClimate ?? (ownedSet.has("SEN_DHT11") || !activeSet.has("SEN_DHT22") ? "SEN_DHT11" : "SEN_DHT22");
    const outs = /quat|fan|mat/i.test(text) && activeSet.has("ACT_FAN_DC_5V") ? ["ACT_FAN_DC_5V"] : activeSet.has(display) ? [display] : ["ACT_LED_MODULE"];
    addOrReplaceFunc(spec, {
      func_id: nextId(),
      title_vi: /quat/i.test(text) ? "Đo nhiệt độ tự động bật quạt" : "Giám sát nhiệt độ & độ ẩm",
      enabled: true,
      input_component_codes: [sen],
      condition_vi: /quat/i.test(text) ? "Nhiệt độ > 30°C tự động kích Rơ-le bật quạt DC" : "Cập nhật nhiệt độ & độ ẩm mỗi 2 giây",
      output_component_codes: outs.filter((c) => activeSet.has(c)),
      remote_sync: "Gửi dữ liệu nhiệt độ/độ ẩm lên Virtual Pin / Supabase",
    });
    addedNotes.push(`Đọc nhiệt độ/độ ẩm bằng ${activeMap.get(sen)?.name_vi ?? sen}${ownedSet.has(sen) ? " (tận dụng đồ trường phát)" : ""}`);
  }
  const wantsExplicitAuth = /(rfid|the tu|van tay|as608|mat khau|keypad|ban phim|mo cua|\bcua\b)/i.test(text);
  const wantsBarrierAuth = /(barie|barrier|cong)/i.test(text) && !/(sieu am|hcsr04|hong ngoai|\bir\b)/i.test(text);
  if (wantsExplicitAuth || wantsBarrierAuth) {
    const useFinger = /van tay|as608/i.test(text) && activeSet.has("SEN_FINGERPRINT_AS608");
    const useKeypad = /keypad|mat khau|ban phim/i.test(text) && activeSet.has("SEN_KEYPAD_4X4");
    const inp = useFinger ? "SEN_FINGERPRINT_AS608" : useKeypad ? "SEN_KEYPAD_4X4" : "COM_RFID_RC522";
    if (activeSet.has(inp)) {
      addOrReplaceFunc(spec, {
        func_id: nextId(),
        title_vi: isParkingCtx || /barie|barrier|cong/i.test(text) ? "Mở barie bãi đỗ xe bằng xác thực" : "Mở cửa thông minh",
        enabled: true,
        input_component_codes: [inp],
        condition_vi: inp === "COM_RFID_RC522" ? "Quẹt đúng thẻ từ UID hợp lệ" : inp === "SEN_FINGERPRINT_AS608" ? "Khớp dấu vân tay đã đăng ký" : "Nhập đúng mã PIN 4 ký tự",
        output_component_codes: ["ACT_SERVO_SG90"].filter((c) => activeSet.has(c)),
        remote_sync: "Ghi lịch sử mở cổng/cửa",
      });
      addedNotes.push(`Điều khiển Servo bằng ${activeMap.get(inp)?.name_vi ?? inp}${ownedSet.has(inp) ? " (tận dụng đồ sẵn có)" : ""}`);
    }
  }
  if (/(mua|sao phoi|phoi do|troi mua)/i.test(text) && activeSet.has("SEN_RAIN")) {
    addOrReplaceFunc(spec, {
      func_id: nextId(),
      title_vi: "Thu sào phơi đồ tự động khi trời mưa",
      enabled: true,
      input_component_codes: ["SEN_RAIN"],
      condition_vi: "Cảm biến mưa phát hiện nước mưa (DO = LOW)",
      output_component_codes: ["ACT_SERVO_SG90", "ACT_BUZZER_ACTIVE"].filter((c) => activeSet.has(c)),
      remote_sync: "Gửi thông báo trời mưa lên điện thoại",
    });
    addedNotes.push("Thu sào phơi bằng cảm biến mưa + Servo SG90");
  }
  if (/(tuoi cay|do am dat|may bom|bom nuoc)/i.test(text) && activeSet.has("SEN_SOIL_MOISTURE")) {
    addOrReplaceFunc(spec, {
      func_id: nextId(),
      title_vi: "Tưới cây tự động theo độ ẩm đất",
      enabled: true,
      input_component_codes: ["SEN_SOIL_MOISTURE"],
      condition_vi: "Độ ẩm đất khô hơn ngưỡng (< 40%)",
      output_component_codes: ["ACT_PUMP_MINI_5V"].filter((c) => activeSet.has(c)),
      remote_sync: "Hiển thị độ ẩm đất & bật/tắt bơm từ xa",
    });
    addedNotes.push("Đo độ ẩm đất kích máy bơm mini qua Rơ-le (hệ thống sẽ tự thêm nguồn phụ 5V nếu cần khi chốt)");
  }
  if ((isParkingCtx || /hong ngoai|cho trong/i.test(text)) && /(hong ngoai|cho trong|\bir\b|\bo do\b|bai do)/i.test(text) && activeSet.has("SEN_IR_OBSTACLE")) {
    addOrReplaceFunc(spec, {
      func_id: nextId(),
      title_vi: "Phát hiện xe & đếm chỗ trống bãi đỗ",
      enabled: true,
      input_component_codes: ["SEN_IR_OBSTACLE"],
      condition_vi: "Cảm biến hồng ngoại phát hiện xe vào ô đỗ (OUT = LOW)",
      output_component_codes: [display].filter((c) => activeSet.has(c)),
      remote_sync: "Cập nhật số ô trống lên LCD & Blynk/Web",
      qty_hint: { SEN_IR_OBSTACLE: /3/.test(text) ? 3 : 2 },
    });
    addedNotes.push("Đếm ô đỗ xe bằng cảm biến hồng ngoại + LCD 1602");
  }
  if ((isParkingCtx || /(sieu am|hcsr04)/i.test(text)) && /(sieu am|hcsr04)/i.test(text) && activeSet.has("SEN_HCSR04")) {
    const parkingBarrier = isParkingCtx && !isTrashCtx;
    addOrReplaceFunc(spec, {
      func_id: nextId(),
      title_vi: parkingBarrier ? "Đóng/mở barie bãi đỗ xe tự động" : "Tự động mở nắp thùng rác khi có người lại gần",
      enabled: true,
      input_component_codes: ["SEN_HCSR04"],
      condition_vi: parkingBarrier ? "Xe tiến gần cổng barie (HC-SR04 < 25 cm)" : "Khoảng cách siêu âm HC-SR04 < 25 cm",
      output_component_codes: ["ACT_SERVO_SG90"].filter((c) => activeSet.has(c)),
      remote_sync: parkingBarrier ? "Theo dõi lượt mở barie" : "Theo dõi số lần mở nắp",
    });
    addedNotes.push(parkingBarrier ? "Mở barie bãi đỗ xe bằng cảm biến siêu âm HC-SR04 + Servo" : "Mở nắp thùng rác Servo bằng cảm biến siêu âm HC-SR04");
  }
  if (/lcd|man hinh|oled/i.test(text) && activeSet.has(display) && !spec.functions.some((f) => (f.output_component_codes ?? []).includes(display))) {
    addOrReplaceFunc(spec, {
      func_id: nextId(),
      title_vi: "Hiển thị trạng thái hệ thống lên màn hình LCD",
      enabled: true,
      input_component_codes: [],
      condition_vi: "Cập nhật mỗi 2 giây theo trạng thái cảm biến",
      output_component_codes: [display],
      remote_sync: "Đồng bộ nội dung màn hình tại chỗ",
    });
    addedNotes.push(display === "DSP_LCD_1602_I2C" ? "Thêm màn hình LCD 1602 I2C" : `Thêm màn hình ${named.find((c) => c.component_code === display)?.name_vi}`);
  }
  // a module that was named but fits none of the rules above still gets its own card
  for (const c of named) {
    if (spec.functions.some((f) => [...(f.input_component_codes ?? []), ...(f.output_component_codes ?? [])].includes(c.component_code))) continue;
    const output = ["ACTUATOR", "DISPLAY", "POWER_ACCESSORY"].includes(c.category);
    addOrReplaceFunc(spec, {
      func_id: nextId(),
      title_vi: `${output ? "Điều khiển" : "Đọc dữ liệu"} ${c.name_vi}`.slice(0, 120),
      enabled: true,
      input_component_codes: output ? [] : [c.component_code],
      condition_vi: output ? "Bật/tắt bằng tay" : "Cập nhật số liệu mỗi 2 giây",
      output_component_codes: output ? [c.component_code] : [],
      remote_sync: spec.connectivity_mode === "OFFLINE" ? "Xử lý tại chỗ" : `Đồng bộ ${spec.connectivity_mode}`,
    });
    addedNotes.push(`Thêm ${c.name_vi}`);
  }

  recomputeTally(spec);

  const replyParts = [];
  if (unmet.length) {
    replyParts.push(
      `⚠️ Lưu ý kho linh kiện: Hệ thống chỉ hỗ trợ sinh sơ đồ cho các linh kiện đã kiểm định trong Kho IOT102 (không hỗ trợ **${unmet.map((u) => u.requested_keyword).join(", ")}**). Mình đã ghi nhận nhu cầu này cho Admin và đề xuất giải pháp thay thế chạy ổn định: **${unmet.map((u) => u.suggested_alternative).join("; ")}**.`,
    );
  }
  if (addedNotes.length) {
    replyParts.push(`Mình đã cập nhật Bảng phương án chốt (Spec Card): ${addedNotes.join("; ")}.`);
  } else if (!unmet.length) {
    const ownedNames = ownedCodes.map((c) => activeMap.get(c)?.name_vi ?? c);
    replyParts.push(
      `Bạn muốn bổ sung chức năng cụ thể nào (ví dụ: *báo cháy MQ-2, có người bật đèn PIR, đo nhiệt độ DHT11 bật quạt, mở cửa thẻ từ RFID, điều khiển qua Blynk/Supabase*)? Mình sẽ ưu tiên tận dụng đồ trường phát bạn đã khai báo (${ownedNames.length ? ownedNames.join(", ") : "chưa khai báo đồ sẵn có"}).`,
    );
  }
  if (spec.functions.length && addedNotes.length) {
    replyParts.push("Bạn kiểm tra lại từng thẻ chức năng trên Bảng phương án chốt (Spec Card) và chế độ kết nối rồi bấm **Xác nhận chốt & Sinh giải pháp** nhé.");
  }

  return {
    assistant_reply_vi: replyParts.join("\n\n"),
    updated_spec_card: spec,
    unmet_requests: unmet,
  };
}

const PIN_MENTION_RE = /\b(?:gpio\s*\d+|chan\s*(?:[ad]?\d+|gpio\s*\d+|sda|scl|tx|rx|pwm)|d\d{1,2}|a\d)\b/i;

/**
 * C1 & C2: Post-check chat reply against real spec, ext 5V rule, and automatic pin assignment rule.
 */
function alignChatReply({ reply, studentMessage, spec, mcu, activeComponents, llmFailed }) {
  let out = humanizeComponentCodesInText(reply, activeComponents);
  const activeMap = new Map(activeComponents.map((c) => [c.component_code, c]));
  const foldedMsg = foldVi(studentMessage);

  // C3 (WiFi guard): if MCU has no WiFi, never let LLM free-text claim it switched to BLYNK/SUPABASE_WEB
  if (mcu && !Number(mcu.has_builtin_wifi ?? 0)) {
    const claimedSwitch = /(?:đã|mình đã|hệ thống đã)\s*chuyển\s*(?:chế\s*độ|sang)?[^.\n]*(?:BLYNK|SUPABASE|WEB)/i.test(out);
    if (claimedSwitch || /(?:blynk|supabase)/i.test(foldedMsg)) {
      out = out.replace(/[^.!?\n]*(?:đã|mình đã|hệ thống đã)\s*chuyển\s*(?:chế\s*độ|sang)?[^.!?\n]*(?:BLYNK|SUPABASE|WEB)[^.!?\n]*\.?/gi, "").trim();
      const wifiNotice = `Mạch ${mcu.name_vi} không có WiFi tích hợp nên hệ thống giữ chế độ Offline (gợi ý đổi sang ESP32 DevKit V1 hoặc ESP8266 NodeMCU nếu cần kết nối Blynk/Supabase).`;
      if (!out.includes("không có WiFi tích hợp")) out = out ? `${wifiNotice}\n\n${out}` : wifiNotice;
    }
  }

  // C1: Never let AI falsely claim it manually added external 5V supply — system enforces it on lock.
  if (/(?:đã|mình|tôi|sẽ)\s*(?:thêm|bổ sung|cộng thêm)[^.\n]*nguồn phụ 5v/i.test(out) || /nguồn phụ 5v/i.test(out)) {
    out = out.replace(/(?:đã|mình đã)\s+(?:tự động\s+)?(?:thêm|bổ sung)[^.\n]*nguồn phụ 5v[^.\n]*\.?/gi, "hệ thống sẽ tự thêm nguồn phụ nếu cần khi chốt.");
    if (!/hệ thống sẽ tự thêm nguồn phụ nếu cần khi chốt/i.test(out)) {
      out += "\n\nLưu ý nguồn phụ: **hệ thống sẽ tự thêm nguồn phụ nếu cần khi chốt** (khi có từ 1 Servo, Bơm/Quạt/Rơ-le hoặc tổng dòng > 300 mA).";
    }
  }

  // C2: Never acknowledge manual pin numbers; remind student pins are allocated automatically by Rule Engine.
  const askedPin = PIN_MENTION_RE.test(foldVi(studentMessage));
  const wronglyConfirmedPin = /đã\s+ghi\s+nhận\s+chân|ghi\s+nhận\s+dùng\s+chân/i.test(out);
  if (wronglyConfirmedPin) {
    out = out.replace(/đã\s+ghi\s+nhận\s+chân[^.;!\n]*/gi, "không tự cố định số chân thủ công");
  }
  if (askedPin || wronglyConfirmedPin) {
    const notice = "Chân cắm do hệ thống tự phân bổ để tránh xung đột; xem sơ đồ sau khi chốt.";
    if (!out.includes(notice)) out = `${notice}\n\n${out}`;
  }

  // C3: Inform student cleanly when offline fallback handled a real LLM error/timeout.
  if (llmFailed) {
    out = `*(Đang trả lời bằng chế độ dự phòng do kết nối AI trực tuyến chậm hoặc tạm gián đoạn)*\n\n${out}`;
  }

  // C1: Deterministic truth summary derived strictly from updated_spec_card.
  const enabledFns = (spec?.functions ?? []).filter((f) => f.enabled !== false);
  const fnLines = enabledFns.map((f) => {
    const ins = (f.input_component_codes ?? []).map((c) => activeMap.get(c)?.name_vi ?? c).join(" + ");
    const outs = (f.output_component_codes ?? []).map((c) => activeMap.get(c)?.name_vi ?? c).join(" + ");
    const flow = [ins, outs].filter(Boolean).join(" → ");
    return flow ? `${f.title_vi} (${flow})` : f.title_vi;
  });
  if (!/Phương án hiện tại gồm:/i.test(out)) {
    const modeLabel = spec?.connectivity_mode === "BLYNK" ? "Blynk" : spec?.connectivity_mode === "SUPABASE_WEB" ? "Web Supabase" : "Offline";
    out += `\n\n**Phương án hiện tại gồm:** ${fnLines.length ? fnLines.join("; ") : "Chưa có chức năng nào"} *(Chế độ: ${modeLabel})*.`;
  }
  return out;
}

/**
 * Guided AI Chat turn (Task 1) with strict ACTIVE-catalog fence + trace logging.
 */
export async function runGuidedChatTurn({ user, project, message, activeComponents, ownedItems, currentSpec }) {
  const runId = randomUUID().slice(0, 8);
  const t0 = Date.now();
  const ownedCodes = ownedItems.filter((x) => Number(x.qty_owned) > 0).map((x) => x.component_code);
  const activeMap = new Map(activeComponents.map((c) => [c.component_code, c]));

  let out = null;
  let modelUsed = "mock-iot102";
  let tokensUsed = 0;
  let usedFallback = false;
  let llmFailed = false;
  const mcu = activeMap.get(project.mcu_component_code);
  const realLlmConfigured = Boolean(process.env.AI_API_KEY && process.env.AI_MODEL && process.env.LLM_PROVIDER !== "mock");

  try {
    const llmPrompt = [
      {
        role: "system",
        content: [
          "Bạn là Trợ lý Kỹ thuật IOT102 cho sinh viên Đại học FPT.",
          "CHỈ ĐƯỢC chọn component_code nằm trong DANH SÁCH LINH KIỆN ACTIVE bên dưới (không tự thêm PWR_EXT_5V_2A vào functions). TUYỆT ĐỐI KHÔNG tự bịa mã linh kiện lạ và KHÔNG tự gán số chân GPIO.",
          "Nếu mcu_has_builtin_wifi = false (Arduino Uno R3) mà sinh viên đòi Blynk/Supabase, KHÔNG chuyển sang BLYNK/SUPABASE_WEB; giữ nguyên OFFLINE và giải thích Uno không có WiFi, gợi ý đổi sang ESP32/ESP8266.",
          "Nếu sinh viên yêu cầu chân cụ thể (GPIO 5, D3, A0...), TUYỆT ĐỐI KHÔNG nói 'đã ghi nhận chân'; hãy trả lời: 'Chân cắm do hệ thống tự phân bổ để tránh xung đột; xem sơ đồ sau khi chốt.'",
          "Về nguồn phụ 5V: KHÔNG tự hứa đã thêm nguồn phụ; hãy nói: 'hệ thống sẽ tự thêm nguồn phụ nếu cần khi chốt'.",
          "Luôn kiểm tra kỹ danh sách active_components (ví dụ SEN_MQ2 là Cảm biến khí gas & khói MQ-2 CÓ SẴN TRONG KHO, chỉ báo thiếu khi hoàn toàn không có trong active_components).",
          "Ưu tiên các linh kiện sinh viên đã khai báo sẵn có (owned_codes).",
          "Khi viết assistant_reply_vi cho sinh viên, LUÔN dùng tên tiếng Việt thân thiện (name_vi, ví dụ: Cảm biến mưa, Động cơ Servo SG90, Nguồn phụ 5V ngoài), KHÔNG viết mã kỹ thuật nội bộ như SEN_RAIN hay PWR_EXT_5V_2A trong nội dung chat.",
          "Nếu sinh viên khai báo đồ dư khóa trước ngoài kho (extra_owned_items), hãy ghi nhận tên món đó trong lời khuyên và giải thích dùng món tương đương trong active_components nếu cần, tuyệt đối KHÔNG bịa mã linh kiện lạ vào updated_spec_card.",
          "Nếu sinh viên chỉ hỏi giải thích nguyên lý hoặc lỗi phần cứng (ví dụ: tại sao quạt yếu dần/tắt do sụt áp chân GPIO hoặc thiếu nguồn phụ 5V ngoài, nối chung GND, điện áp 3.3V/5V), hãy giải thích ngắn gọn rõ ràng trong assistant_reply_vi và GIỮ NGUYÊN current_spec (không tự ý xóa hoặc sửa chức năng hiện có).",
          "Nếu sinh viên đòi linh kiện ngoài danh sách ACTIVE, từ chối mềm trong assistant_reply_vi, gợi ý linh kiện tương đương trong kho, và ghi vào unmet_requests.",
          'Trả về JSON đúng cấu trúc: {"assistant_reply_vi":string,"updated_spec_card":{"mcu_component_code":string,"connectivity_mode":"OFFLINE"|"BLYNK"|"SUPABASE_WEB","functions":[{"func_id":string,"title_vi":string,"enabled":boolean,"input_component_codes":string[],"condition_vi":string,"output_component_codes":string[],"remote_sync":string}],"required_components_tally":[{"component_code":string,"qty_required":number}]},"unmet_requests":[{"requested_keyword":string,"suggested_alternative":string}]}.',
        ].join(" "),
      },
      {
        role: "user",
        content: JSON.stringify({
          project_title: project.project_title,
          mcu_component_code: project.mcu_component_code,
          mcu_has_builtin_wifi: Boolean(Number(mcu?.has_builtin_wifi ?? 0)),
          owned_codes: ownedCodes,
          extra_owned_items: Array.isArray(currentSpec?.extra_owned_items) ? currentSpec.extra_owned_items : [],
          current_spec: currentSpec,
          active_components: activeComponents.map((c) => ({ component_code: c.component_code, name_vi: c.name_vi, category: c.category })),
          student_message: message,
        }),
      },
    ];
    const res = await callOpenAiCompatible(llmPrompt, { jsonMode: true, timeoutMs: 25000 });
    if (res?.content) {
      const parsed = JSON.parse(res.content);
      if (typeof parsed?.assistant_reply_vi === "string" && parsed?.updated_spec_card) {
        // Fence: strip any non-ACTIVE component codes from LLM output
        const spec = parsed.updated_spec_card;
        spec.mcu_component_code = project.mcu_component_code;
        if (!Number(mcu?.has_builtin_wifi ?? 0) && (spec.connectivity_mode === "BLYNK" || spec.connectivity_mode === "SUPABASE_WEB") && currentSpec?.connectivity_mode !== spec.connectivity_mode) {
          spec.connectivity_mode = currentSpec?.connectivity_mode === "BLYNK" || currentSpec?.connectivity_mode === "SUPABASE_WEB" ? currentSpec.connectivity_mode : "OFFLINE";
        }
        spec.functions = (spec.functions ?? []).map((fn) => ({
          ...fn,
          input_component_codes: (fn.input_component_codes ?? []).filter((c) => activeMap.has(c)),
          output_component_codes: (fn.output_component_codes ?? []).filter((c) => activeMap.has(c) && c !== "PWR_EXT_5V_2A"),
        }));
        recomputeTally(spec);
        out = {
          assistant_reply_vi: parsed.assistant_reply_vi,
          updated_spec_card: spec,
          unmet_requests: Array.isArray(parsed.unmet_requests) ? parsed.unmet_requests : [],
        };
        modelUsed = res.model;
        tokensUsed = (res.prompt_tokens ?? 0) + (res.completion_tokens ?? 0);
      } else if (realLlmConfigured) {
        llmFailed = true;
      }
    } else if (realLlmConfigured) {
      llmFailed = true;
    }
  } catch (e) {
    llmFailed = true;
    console.warn(`[iot-ai chat ${runId}] fallback to deterministic engine: ${e.message}`);
  }

  if (!out) {
    usedFallback = true;
    out = deterministicChat({ project, mcu, message, activeComponents, ownedCodes, currentSpec });
  }
  out.assistant_reply_vi = alignChatReply({
    reply: out.assistant_reply_vi,
    studentMessage: message,
    spec: out.updated_spec_card,
    mcu,
    activeComponents,
    llmFailed,
  });
  if (Array.isArray(currentSpec?.extra_owned_items) && currentSpec.extra_owned_items.length && out?.updated_spec_card) {
    out.updated_spec_card.extra_owned_items = currentSpec.extra_owned_items;
  }

  await audit(user, "LLM_CHAT_CALL", "chat_messages", project.id, null, {
    run_id: runId,
    model: modelUsed,
    tokens: tokensUsed,
    used_fallback: usedFallback,
    llm_failed: llmFailed,
    latency_ms: Date.now() - t0,
    unmet_count: out.unmet_requests.length,
  });

  return { ...out, model_name: modelUsed, tokens_used: tokensUsed, used_fallback: usedFallback, run_id: runId };
}

/**
 * Task 2: Generate firmware .ino + Level-1 remote guide and enforce Firmware Contract Gate (max 2 repair attempts, then safe deterministic FALLBACK).
 */
export async function generateFirmwareWithOutputGate({ user, project, mcu, spec, pinConstants, components = [] }) {
  const runId = randomUUID().slice(0, 8);
  const t0 = Date.now();
  const deterministic = buildFirmware({ mcu, spec, pinConstants });
  const mode = spec?.connectivity_mode ?? "OFFLINE";
  const logicSummary = Object.entries(SENSOR_DIGITAL_LOGIC)
    .map(([k, v]) => `${k} (${v.terminal}): ${v.active_meaning_vi}; ${v.inactive_meaning_vi}`)
    .join(" | ");
  const hasRelay = pinConstants.some((c) => c.component_code === "ACT_RELAY_1CH" || c.driver === "ACT_RELAY_1CH" || Boolean(c.drives_component_code));
  const hasRfid = pinConstants.some((c) => c.component_code === "COM_RFID_RC522");

  const skeletonSnippet = [
    mode === "BLYNK"
      ? `#define BLYNK_TEMPLATE_ID "TMPLxxxxxx"\n#define BLYNK_TEMPLATE_NAME "IOT102_Project"\n#define BLYNK_AUTH_TOKEN "your_token_here"\n#include <BlynkSimpleEsp32.h>`
      : mode === "SUPABASE_WEB"
        ? `const char* SUPABASE_URL = "https://YOUR_PROJECT.supabase.co/rest/v1/iot_telemetry";\nconst char* SUPABASE_ANON_KEY = "YOUR_SUPABASE_ANON_KEY";`
        : "// OFFLINE mode: KHONG include WiFi/Blynk",
    "void setup() { /* WiFi.begin + Blynk.config (neu BLYNK), nha ro-le ve RELAY_MUC_TAT */ }",
    "void loop() { /* KHONG delay>=200ms, KHONG Blynk.begin; gui Blynk/HTTP theo millis() hoac BlynkTimer */ }",
  ].join("\n");

  const basePrompt = [
    {
      role: "system",
      content: [
        "Bạn là kỹ sư nhúng Arduino/ESP chuyên môn IOT102.",
        "1. BẮT BUỘC khai báo CHÍNH XÁC từng hằng #define trong locked_pin_constants ở đầu file .ino, KHÔNG ĐƯỢC đổi số chân, KHÔNG dùng số chân trần hay thanh ghi trực tiếp, và KHÔNG bỏ quên hằng chân đã khóa ngoài #define (trừ chân bus SPI MOSI/MISO/SCK hoặc I2C SDA/SCL mặc định trên Uno/ESP8266 khi gọi SPI.begin()/Wire.begin()).",
        `2. Chế độ kết nối (${mode}) & thư viện theo MCU (${mcu.component_code}): ESP32 dùng <WiFi.h>/<BlynkSimpleEsp32.h>/<HTTPClient.h>/<ESP32Servo.h>; ESP8266 dùng <ESP8266WiFi.h>/<BlynkSimpleEsp8266.h>/<ESP8266HTTPClient.h>/<Servo.h>; Arduino Uno dùng <Servo.h>. BLYNK bắt buộc #define BLYNK_TEMPLATE_ID, #define BLYNK_TEMPLATE_NAME, #define BLYNK_AUTH_TOKEN đặt TRƯỚC #include <Blynk...>, CẤM dùng BLYNK_DEVICE_NAME, CẤM dùng Blynk.begin() (dùng WiFi.begin + Blynk.config + if (WiFi.status() == WL_CONNECTED) Blynk.run()). SUPABASE_WEB bắt buộc WiFi.begin + HTTPClient/WiFiClientSecure gửi POST lên SUPABASE_URL với SUPABASE_ANON_KEY. OFFLINE CẤM dùng WiFi/Blynk.`,
        "3. BẮT BUỘC cài đặt ĐỦ tất cả Virtual Pin trong virtual_pins (dùng Blynk.virtualWrite hoặc BLYNK_WRITE tương ứng), KHÔNG tự bịa thêm V-pin khác; remote_setup_guide_md phải khớp 100% danh sách Virtual Pin của code.",
        "4. Non-blocking loop(): CẤM dùng delay() >= 200ms trong loop() hoặc các hàm loop() gọi tới; mọi lệnh Blynk.virtualWrite hoặc HTTP POST phải chạy theo chu kỳ millis() hoặc BlynkTimer.",
        hasRelay
          ? `5. Rơ-le: BẮT BUỘC khai báo #define ${RELAY_ACTIVE_MACRO} ${RELAY_ACTIVE_VALUE} và const int ${RELAY_IDLE_MACRO} = ${RELAY_ACTIVE_MACRO} == HIGH ? LOW : HIGH;; mọi digitalWrite lên chân rơ-le phải đi qua ${RELAY_ACTIVE_MACRO}/${RELAY_IDLE_MACRO}; setup() phải nhả rơ-le (${RELAY_IDLE_MACRO}) trước khi chạy.`
          : "5. Mọi chân OUTPUT phải được khởi tạo về trạng thái tắt an toàn trong setup().",
        hasRfid
          ? "6. Bảo mật RFID RC522: BẮT BUỘC khai báo mảng UID thẻ hợp lệ ở đầu file (ví dụ byte uidHopLe[4] = {...}; kèm comment hướng dẫn điền UID) và so sánh uid.uidByte (memcmp hoặc so từng byte) trước khi mở khóa — CẤM mở với mọi thẻ bất kỳ."
          : "6. Xử lý đầy đủ mọi chức năng enabled trong functions.",
        `7. Mức tích cực cảm biến số: ${logicSummary}. Chữ hiển thị lên LCD I2C BẮT BUỘC viết tiếng Việt KHÔNG DẤU (ASCII).`,
        'Trả về JSON: {"firmware_ino_code": string, "remote_setup_guide_md": string}.',
      ].join(" "),
    },
    {
      role: "user",
      content: JSON.stringify({
        mcu: mcu.component_code,
        connectivity_mode: mode,
        locked_pin_constants: pinConstants,
        virtual_pins: deterministic.virtual_pins,
        relay_active_macro: RELAY_ACTIVE_MACRO,
        sensor_digital_logic: SENSOR_DIGITAL_LOGIC,
        non_blocking_skeleton: skeletonSnippet,
        functions: spec.functions,
      }),
    },
  ];

  let modelUsed = "mock-iot102";
  let tokensUsed = 0;
  let attempts = 0;

  if (process.env.AI_API_KEY && process.env.AI_MODEL && process.env.LLM_PROVIDER !== "mock") {
    let lastErrors = [];
    for (let i = 0; i < 3; i++) {
      attempts++;
      const messages =
        i === 0
          ? basePrompt
          : [
              ...basePrompt,
              {
                role: "user",
                content: `Code lần trước vi phạm Firmware Contract Gate: ${lastErrors.join("; ")}. Hãy sửa lại đáp ứng 100% locked_pin_constants, virtual_pins và các quy tắc non-blocking/an toàn ở trên.`,
              },
            ];
      try {
        const res = await callOpenAiCompatible(messages, { jsonMode: true, timeoutMs: 25000 });
        if (res?.content) {
          const parsed = JSON.parse(res.content);
          modelUsed = res.model;
          tokensUsed += (res.prompt_tokens ?? 0) + (res.completion_tokens ?? 0);
          const gate = validateFirmwareOutputGate(parsed.firmware_ino_code, pinConstants, {
            spec,
            mcu,
            mode,
            virtualPins: deterministic.virtual_pins,
          });
          const aiNote = typeof parsed.remote_setup_guide_md === "string" ? humanizeComponentCodesInText(parsed.remote_setup_guide_md.trim(), components) : "";
          const gateErrors = [...gate.errors];
          if (gate.ok && mode === "BLYNK" && aiNote) {
            const codeVPins = extractCodeVirtualPins(parsed.firmware_ino_code);
            for (const gv of extractGuideVirtualPins(aiNote)) {
              if (!codeVPins.has(gv)) gateErrors.push(`Hướng dẫn LLM nhắc tới ${gv} không tồn tại trong code .ino`);
            }
          }
          if (gateErrors.length === 0 && typeof parsed.remote_setup_guide_md === "string") {
            const mergedGuide = aiNote
              ? `${deterministic.remote_setup_guide_md}\n\n---\n\n### Ghi chú bổ sung cho đồ án của bạn\n\n${aiNote}`
              : deterministic.remote_setup_guide_md;
            await audit(user, "LLM_GENERATE_CALL", "project_version_snapshots", project.id, null, {
              run_id: runId,
              model: modelUsed,
              tokens: tokensUsed,
              attempts,
              gate: "PASS",
              latency_ms: Date.now() - t0,
            });
            return { ok: true, firmware_ino_code: parsed.firmware_ino_code, remote_setup_guide_md: mergedGuide, virtual_pins: deterministic.virtual_pins, model_name: modelUsed, tokens_used: tokensUsed, attempts, gate_status: "PASS" };
          }
          lastErrors = gateErrors.length ? gateErrors : ["Thiếu remote_setup_guide_md hợp lệ"];
        }
      } catch (e) {
        lastErrors = [e.message];
      }
    }
    // A2 Fallback: after <= 2 repairs fail, fall back cleanly to verified deterministic firmware + guide instead of returning 502.
    const fallbackGate = validateFirmwareOutputGate(deterministic.firmware_ino_code, pinConstants, {
      spec,
      mcu,
      mode,
      virtualPins: deterministic.virtual_pins,
      guideMd: deterministic.remote_setup_guide_md,
      unsupported: deterministic.unsupported,
    });
    if (fallbackGate.ok) {
      await audit(user, "LLM_GENERATE_CALL", "project_version_snapshots", project.id, null, {
        run_id: runId,
        model: modelUsed,
        tokens: tokensUsed,
        attempts,
        gate: "FALLBACK",
        errors: lastErrors,
        latency_ms: Date.now() - t0,
      });
      return {
        ok: true,
        ...deterministic,
        model_name: modelUsed,
        tokens_used: tokensUsed,
        attempts,
        gate_status: "FALLBACK",
        gate_errors: lastErrors,
      };
    }
    await audit(user, "LLM_GENERATE_CALL", "project_version_snapshots", project.id, null, {
      run_id: runId,
      model: modelUsed,
      tokens: tokensUsed,
      attempts,
      gate: "FAIL",
      errors: [...lastErrors, ...fallbackGate.errors],
      latency_ms: Date.now() - t0,
    });
    return { ok: false, errors: [...lastErrors, ...fallbackGate.errors], run_id: runId };
  }

  // Deterministic mode (offline / mock)
  const fallback = deterministic;
  const gate = validateFirmwareOutputGate(fallback.firmware_ino_code, pinConstants, {
    spec,
    mcu,
    mode,
    virtualPins: fallback.virtual_pins,
    guideMd: fallback.remote_setup_guide_md,
    unsupported: fallback.unsupported,
  });
  await audit(user, "LLM_GENERATE_CALL", "project_version_snapshots", project.id, null, {
    run_id: runId,
    model: modelUsed,
    tokens: 0,
    attempts: 1,
    gate: gate.ok ? "PASS" : "FAIL",
    errors: gate.errors,
    latency_ms: Date.now() - t0,
  });
  if (!gate.ok) return { ok: false, errors: gate.errors, run_id: runId };
  return { ok: true, ...fallback, model_name: modelUsed, tokens_used: 0, attempts: 1, gate_status: "PASS" };
}
