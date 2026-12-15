// T1 AI Client for IOT102 Studio: guided Spec Card extraction + .ino / Blynk / Supabase Mức 1 generation + Output Gate bounded repair.
// Supports both real OpenAI-compatible/Gemini endpoints (when AI_API_KEY + AI_MODEL are configured) and a rich deterministic offline engine.
import { randomUUID } from "node:crypto";
import { audit } from "./audit.js";
import { validateFirmwareOutputGate } from "./hardware-engine.js";

const UNMET_PATTERNS = [
  { re: /camera|esp32[\s-]*cam|nhan dien khuon mat|bien so/i, keyword: "Camera AI ESP32-CAM", alt: "Module đọc thẻ từ RFID RC522 (COM_RFID_RC522) hoặc Cảm biến vân tay AS608 (SEN_FINGERPRINT_AS608)" },
  { re: /bui min|pm2\.?5/i, keyword: "Cảm biến bụi mịn PM2.5", alt: "Cảm biến khí gas & khói MQ-2 (SEN_MQ2)" },
  { re: /nhip tim|spo2|max30102/i, keyword: "Cảm biến nhịp tim SpO2 MAX30102", alt: "Chưa hỗ trợ nhóm cảm biến y tế trong Kho IOT102 bản v1.0" },
  { re: /\bgps\b|dinh vi|sim800|gsm|\b4g\b/i, keyword: "Module định vị GPS / SIM 4G", alt: "Kết nối WiFi qua Blynk / Supabase trên ESP8266 hoặc ESP32" },
  { re: /loadcell|can nang|hx711/i, keyword: "Cảm biến cân nặng Loadcell HX711", alt: "Cảm biến vật cản hồng ngoại IR (SEN_IR_OBSTACLE) hoặc Siêu âm HC-SR04 (SEN_HCSR04)" },
];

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

function deterministicChat({ project, message, activeComponents, ownedCodes, currentSpec }) {
  const spec = cloneSpec(currentSpec);
  spec.mcu_component_code = project.mcu_component_code;
  spec.connectivity_mode = spec.connectivity_mode ?? project.connectivity_mode ?? "OFFLINE";
  spec.functions = Array.isArray(spec.functions) ? spec.functions : [];

  const activeSet = new Set(activeComponents.map((c) => c.component_code));
  const ownedSet = new Set(ownedCodes);
  const rawText = String(message ?? "").trim();
  const text = foldVi(rawText);
  const addedNotes = [];
  const unmet = [];

  for (const u of UNMET_PATTERNS) {
    if (u.re.test(text)) {
      unmet.push({ requested_keyword: u.keyword, suggested_alternative: u.alt });
    }
  }

  if (/blynk/i.test(text)) {
    spec.connectivity_mode = "BLYNK";
    addedNotes.push("chuyển chế độ điều khiển từ xa sang **Blynk**");
  } else if (/supabase|web/i.test(text)) {
    spec.connectivity_mode = "SUPABASE_WEB";
    addedNotes.push("chuyển chế độ điều khiển sang **Web Supabase (Mức 1)**");
  } else if (/offline|tai cho/i.test(text)) {
    spec.connectivity_mode = "OFFLINE";
    addedNotes.push("chuyển về chế độ **Offline tự động tại chỗ**");
  }

  const nextId = () => `FN-${String(spec.functions.length + 1).padStart(2, "0")}`;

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
  if (/(co nguoi|chuyen dong|pir|den|troi toi|anh sang)/i.test(text) && (activeSet.has("SEN_PIR_HCSR501") || activeSet.has("SEN_LDR_LIGHT"))) {
    const inputs = [];
    if (/nguoi|chuyen dong|pir/i.test(text) && activeSet.has("SEN_PIR_HCSR501")) inputs.push("SEN_PIR_HCSR501");
    if (/toi|anh sang|ldr/i.test(text) && activeSet.has("SEN_LDR_LIGHT")) inputs.push("SEN_LDR_LIGHT");
    if (!inputs.length && activeSet.has("SEN_PIR_HCSR501")) inputs.push("SEN_PIR_HCSR501");
    addOrReplaceFunc(spec, {
      func_id: nextId(),
      title_vi: "Tự động bật đèn khi có người / trời tối",
      enabled: true,
      input_component_codes: inputs,
      condition_vi: inputs.includes("SEN_LDR_LIGHT") ? "Trời tối và phát hiện chuyển động" : "Phát hiện có người di chuyển (PIR = HIGH)",
      output_component_codes: ["ACT_LED_MODULE"].filter((c) => activeSet.has(c)),
      remote_sync: "Hiển thị trạng thái đèn lên giao diện điều khiển",
    });
    addedNotes.push("Bật đèn thông minh theo PIR/LDR");
  }
  if (/(nhiet do|do am|quat|dht)/i.test(text) && (activeSet.has("SEN_DHT11") || activeSet.has("SEN_DHT22"))) {
    const sen = ownedSet.has("SEN_DHT11") || !activeSet.has("SEN_DHT22") ? "SEN_DHT11" : "SEN_DHT22";
    const outs = /quat|fan|mat/i.test(text) && activeSet.has("ACT_FAN_DC_5V") ? ["ACT_FAN_DC_5V"] : activeSet.has("DSP_LCD_1602_I2C") ? ["DSP_LCD_1602_I2C"] : ["ACT_LED_MODULE"];
    addOrReplaceFunc(spec, {
      func_id: nextId(),
      title_vi: /quat/i.test(text) ? "Đo nhiệt độ tự động bật quạt" : "Giám sát nhiệt độ & độ ẩm",
      enabled: true,
      input_component_codes: [sen],
      condition_vi: /quat/i.test(text) ? "Nhiệt độ > 30°C tự động kích Rơ-le bật quạt DC" : "Cập nhật nhiệt độ & độ ẩm mỗi 2 giây",
      output_component_codes: outs.filter((c) => activeSet.has(c)),
      remote_sync: "Gửi dữ liệu nhiệt độ/độ ẩm lên Virtual Pin / Supabase",
    });
    addedNotes.push(`Đọc nhiệt độ/độ ẩm bằng ${sen}${ownedSet.has(sen) ? " (tận dụng đồ trường phát)" : ""}`);
  }
  if (/(cua|mo cua|rfid|the tu|van tay|mat khau|keypad|barrier|cong)/i.test(text)) {
    const useFinger = /van tay|as608/i.test(text) && activeSet.has("SEN_FINGERPRINT_AS608");
    const useKeypad = /keypad|mat khau|ban phim/i.test(text) && activeSet.has("SEN_KEYPAD_4X4");
    const inp = useFinger ? "SEN_FINGERPRINT_AS608" : useKeypad ? "SEN_KEYPAD_4X4" : "COM_RFID_RC522";
    if (activeSet.has(inp)) {
      addOrReplaceFunc(spec, {
        func_id: nextId(),
        title_vi: /barrier|bai do|cong/i.test(text) ? "Mở thanh chắn barrier bằng xác thực" : "Mở cửa thông minh",
        enabled: true,
        input_component_codes: [inp],
        condition_vi: inp === "COM_RFID_RC522" ? "Quẹt đúng thẻ từ UID hợp lệ" : inp === "SEN_FINGERPRINT_AS608" ? "Khớp dấu vân tay đã đăng ký" : "Nhập đúng mã PIN 4 ký tự",
        output_component_codes: ["ACT_SERVO_SG90"].filter((c) => activeSet.has(c)),
        remote_sync: "Ghi lịch sử mở cửa",
      });
      addedNotes.push(`Điều khiển Servo cửa bằng ${inp}${ownedSet.has(inp) ? " (tận dụng đồ sẵn có)" : ""}`);
    }
  }
  if (/(mua|sao phoi|phoi do)/i.test(text) && activeSet.has("SEN_RAIN")) {
    addOrReplaceFunc(spec, {
      func_id: nextId(),
      title_vi: "Thu sào phơi đồ tự động khi trời mưa",
      enabled: true,
      input_component_codes: ["SEN_RAIN"],
      condition_vi: "Cảm biến mưa phát hiện nước mưa (LOW/dưới ngưỡng)",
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
    addedNotes.push("Đo độ ẩm đất kích máy bơm mini qua Rơ-le + Nguồn phụ 5V");
  }
  if (/(bai do xe|o do xe|hong ngoai|cho trong)/i.test(text) && activeSet.has("SEN_IR_OBSTACLE")) {
    addOrReplaceFunc(spec, {
      func_id: nextId(),
      title_vi: "Phát hiện xe & đếm chỗ trống bãi đỗ",
      enabled: true,
      input_component_codes: ["SEN_IR_OBSTACLE"],
      condition_vi: "Cảm biến hồng ngoại phát hiện xe vào ô đỗ",
      output_component_codes: ["DSP_LCD_1602_I2C"].filter((c) => activeSet.has(c)),
      remote_sync: "Cập nhật số ô trống lên LCD & Blynk/Web",
      qty_hint: { SEN_IR_OBSTACLE: /3/.test(text) ? 3 : 2 },
    });
    addedNotes.push("Đếm ô đỗ xe bằng cảm biến hồng ngoại + LCD 1602");
  }
  if (/(thung rac|sieu am|hcsr04|mo nap)/i.test(text) && activeSet.has("SEN_HCSR04")) {
    addOrReplaceFunc(spec, {
      func_id: nextId(),
      title_vi: "Tự động mở nắp khi có người lại gần",
      enabled: true,
      input_component_codes: ["SEN_HCSR04"],
      condition_vi: "Khoảng cách siêu âm HC-SR04 < 25 cm",
      output_component_codes: ["ACT_SERVO_SG90"].filter((c) => activeSet.has(c)),
      remote_sync: "Theo dõi số lần mở nắp",
    });
    addedNotes.push("Mở nắp Servo bằng cảm biến siêu âm HC-SR04");
  }
  if (/lcd|man hinh/i.test(text) && activeSet.has("DSP_LCD_1602_I2C") && !spec.functions.some((f) => (f.output_component_codes ?? []).includes("DSP_LCD_1602_I2C"))) {
    addOrReplaceFunc(spec, {
      func_id: nextId(),
      title_vi: "Hiển thị trạng thái hệ thống lên màn hình LCD",
      enabled: true,
      input_component_codes: [],
      condition_vi: "Cập nhật mỗi 1 giây theo trạng thái cảm biến",
      output_component_codes: ["DSP_LCD_1602_I2C"],
      remote_sync: "Đồng bộ nội dung màn hình tại chỗ",
    });
    addedNotes.push("Thêm màn hình LCD 1602 I2C");
  }

  recomputeTally(spec);

  const replyParts = [];
  if (unmet.length) {
    replyParts.push(
      `⚠️ Lưu ý kho linh kiện: Hệ thống chỉ hỗ trợ sinh sơ đồ cho các linh kiện đã kiểm định trong Kho IOT102 (không hỗ trợ **${unmet.map((u) => u.requested_keyword).join(", ")}**). Mình đã ghi nhận nhu cầu này cho Admin và đề xuất giải pháp thay thế chạy ổn định: **${unmet.map((u) => u.suggested_alternative).join("; ")}**.`,
    );
  }
  if (addedNotes.length) {
    replyParts.push(`Mình đã cập nhật Bảng phương án chốt (Spec Card) bên phải: ${addedNotes.join("; ")}.`);
  } else if (!unmet.length) {
    replyParts.push(
      `Bạn muốn bổ sung chức năng cụ thể nào (ví dụ: *báo cháy MQ-2, có người bật đèn PIR, đo nhiệt độ DHT11 bật quạt, mở cửa thẻ từ RFID, điều khiển qua Blynk/Supabase*)? Mình sẽ ưu tiên tận dụng đồ trường phát bạn đã khai báo (${ownedCodes.length ? ownedCodes.join(", ") : "chưa khai báo đồ sẵn có"}).`,
    );
  }
  if (spec.functions.length && addedNotes.length) {
    replyParts.push("Bạn kiểm tra lại từng thẻ chức năng trên Spec Card và chế độ kết nối (Offline / Blynk / Supabase) rồi bấm **Xác nhận chốt & Sinh giải pháp** nhé.");
  }

  return {
    assistant_reply_vi: replyParts.join("\n\n"),
    updated_spec_card: spec,
    unmet_requests: unmet,
  };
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

  try {
    const llmPrompt = [
      {
        role: "system",
        content: [
          "Bạn là Trợ lý Kỹ thuật IOT102 cho sinh viên Đại học FPT.",
          "CHỈ ĐƯỢC chọn component_code nằm trong DANH SÁCH LINH KIỆN ACTIVE bên dưới. TUYỆT ĐỐI KHÔNG tự bịa mã linh kiện lạ và KHÔNG tự gán số chân GPIO.",
          "Luôn kiểm tra kỹ danh sách active_components (ví dụ SEN_MQ2 là Cảm biến khí gas & khói MQ-2 CÓ SẴN TRONG KHO, chỉ báo thiếu khi hoàn toàn không có trong active_components).",
          "Ưu tiên các linh kiện sinh viên đã khai báo sẵn có (owned_codes).",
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
          owned_codes: ownedCodes,
          extra_owned_items: Array.isArray(currentSpec?.extra_owned_items) ? currentSpec.extra_owned_items : [],
          current_spec: currentSpec,
          active_components: activeComponents.map((c) => ({ component_code: c.component_code, name_vi: c.name_vi, category: c.category })),
          student_message: message,
        }),
      },
    ];
    const res = await callOpenAiCompatible(llmPrompt, { jsonMode: true, timeoutMs: 15000 });
    if (res?.content) {
      const parsed = JSON.parse(res.content);
      if (typeof parsed?.assistant_reply_vi === "string" && parsed?.updated_spec_card) {
        // Fence: strip any non-ACTIVE component codes from LLM output
        const spec = parsed.updated_spec_card;
        spec.mcu_component_code = project.mcu_component_code;
        spec.functions = (spec.functions ?? []).map((fn) => ({
          ...fn,
          input_component_codes: (fn.input_component_codes ?? []).filter((c) => activeMap.has(c)),
          output_component_codes: (fn.output_component_codes ?? []).filter((c) => activeMap.has(c)),
        }));
        recomputeTally(spec);
        out = {
          assistant_reply_vi: parsed.assistant_reply_vi,
          updated_spec_card: spec,
          unmet_requests: Array.isArray(parsed.unmet_requests) ? parsed.unmet_requests : [],
        };
        modelUsed = res.model;
        tokensUsed = (res.prompt_tokens ?? 0) + (res.completion_tokens ?? 0);
      }
    }
  } catch (e) {
    console.warn(`[iot-ai chat ${runId}] fallback to deterministic engine: ${e.message}`);
  }

  if (!out) {
    out = deterministicChat({ project, message, activeComponents, ownedCodes, currentSpec });
  }
  if (Array.isArray(currentSpec?.extra_owned_items) && currentSpec.extra_owned_items.length && out?.updated_spec_card) {
    out.updated_spec_card.extra_owned_items = currentSpec.extra_owned_items;
  }

  await audit(user, "LLM_CHAT_CALL", "chat_messages", project.id, null, {
    run_id: runId,
    model: modelUsed,
    tokens: tokensUsed,
    latency_ms: Date.now() - t0,
    unmet_count: out.unmet_requests.length,
  });

  return { ...out, model_name: modelUsed, tokens_used: tokensUsed, run_id: runId };
}

function deterministicCodeAndGuide({ mcu, spec, pinConstants }) {
  const mode = spec.connectivity_mode ?? "OFFLINE";
  const isEsp32 = mcu.component_code === "MCU_ESP32_DEVKIT_V1";
  const hasCode = (prefix) => pinConstants.some((p) => p.component_code.startsWith(prefix));

  const lines = [];
  if (mode === "BLYNK") {
    lines.push('#define BLYNK_TEMPLATE_ID "TMPL_IOT102_FPT"');
    lines.push('#define BLYNK_TEMPLATE_NAME "IOT102_Project"');
    lines.push('#define BLYNK_AUTH_TOKEN "NHAP_TOKEN_BLYNK_CUA_BAN"');
    lines.push("");
    lines.push(isEsp32 ? "#include <WiFi.h>\n#include <BlynkSimpleEsp32.h>" : "#include <ESP8266WiFi.h>\n#include <BlynkSimpleEsp8266.h>");
  } else if (mode === "SUPABASE_WEB") {
    lines.push(isEsp32 ? "#include <WiFi.h>\n#include <HTTPClient.h>" : "#include <ESP8266WiFi.h>\n#include <ESP8266HTTPClient.h>");
  }

  if (hasCode("DSP_LCD_1602_I2C")) lines.push("#include <Wire.h>\n#include <LiquidCrystal_I2C.h>");
  if (hasCode("SEN_DHT")) lines.push("#include <DHT.h>");
  if (hasCode("COM_RFID_RC522")) lines.push("#include <SPI.h>\n#include <MFRC522.h>");
  if (hasCode("ACT_SERVO")) lines.push(isEsp32 ? "#include <ESP32Servo.h>" : "#include <Servo.h>");

  lines.push("", "// Bang chan khoa cung tu Backend Hardware Rule Engine (100% khop so do 2D)");
  for (const c of pinConstants) {
    lines.push(`#define ${c.macro_name} ${c.pin_number_in_code} // ${c.board_label}`);
  }

  if (mode !== "OFFLINE") {
    lines.push("", 'const char* WIFI_SSID = "TEN_WIFI_CUA_BAN";', 'const char* WIFI_PASS = "MAT_KHAU_WIFI";');
  }
  if (mode === "SUPABASE_WEB") {
    lines.push('const char* SUPABASE_URL = "https://YOUR_PROJECT.supabase.co/rest/v1/iot_telemetry";', 'const char* SUPABASE_ANON_KEY = "YOUR_SUPABASE_ANON_KEY";');
  }

  const setupLines = ['  Serial.begin(115200);'];
  const loopLines = [];

  for (const c of pinConstants) {
    if (/^(SEN_PIR|SEN_FLAME|SEN_IR|SEN_RAIN|SEN_LDR|SEN_KEYPAD.*_C)/.test(c.component_code)) {
      setupLines.push(`  pinMode(${c.macro_name}, INPUT);`);
    } else if (/^(ACT_LED|ACT_BUZZER|ACT_RELAY|SEN_KEYPAD.*_R)/.test(c.component_code) || c.terminal === "TRIG") {
      setupLines.push(`  pinMode(${c.macro_name}, OUTPUT);`);
    } else if (c.terminal === "ECHO") {
      setupLines.push(`  pinMode(${c.macro_name}, INPUT);`);
    } else if (c.component_code === "ACT_SERVO_SG90") {
      lines.push("Servo mainServo;");
      setupLines.push(`  mainServo.attach(${c.macro_name});`, "  mainServo.write(0);");
    } else if (c.component_code === "SEN_DHT11" || c.component_code === "SEN_DHT22") {
      lines.push(`DHT dht(${c.macro_name}, ${c.component_code === "SEN_DHT22" ? "DHT22" : "DHT11"});`);
      setupLines.push("  dht.begin();");
    } else if (c.component_code === "SEN_MQ2" || c.component_code === "SEN_SOIL_MOISTURE") {
      setupLines.push(`  pinMode(${c.macro_name}, INPUT);`);
      loopLines.push(`  int val_${c.component_code} = analogRead(${c.macro_name});`);
    }
  }

  if (hasCode("DSP_LCD_1602_I2C")) {
    lines.push("LiquidCrystal_I2C lcd(0x27, 16, 2);");
    setupLines.push(isEsp32 ? "  Wire.begin(PIN_DSP_LCD_1602_I2C_SDA, PIN_DSP_LCD_1602_I2C_SCL);" : "  Wire.begin();", "  lcd.init();", "  lcd.backlight();", '  lcd.print("IOT102 Ready");');
  }
  if (hasCode("COM_RFID_RC522")) {
    const ss = pinConstants.find((p) => p.component_code === "COM_RFID_RC522" && p.terminal === "SDA");
    const rst = pinConstants.find((p) => p.component_code === "COM_RFID_RC522" && p.terminal === "RST");
    if (ss && rst) {
      lines.push(`MFRC522 rfid(${ss.macro_name}, ${rst.macro_name});`);
      setupLines.push("  SPI.begin();", "  rfid.PCD_Init();");
    }
  }

  if (mode === "BLYNK") {
    lines.push("BlynkTimer timer;");
    setupLines.push("  Blynk.begin(BLYNK_AUTH_TOKEN, WIFI_SSID, WIFI_PASS);");
    setupLines.push("  timer.setInterval(2000L, []() {", '    Serial.println("Dong bo du lieu len Blynk");', "  });");
    loopLines.unshift("  Blynk.run();", "  timer.run();");
  } else if (mode === "SUPABASE_WEB") {
    setupLines.push("  WiFi.begin(WIFI_SSID, WIFI_PASS);", "  while (WiFi.status() != WL_CONNECTED) { delay(300); }");
    loopLines.push("  // Goi POST toi SUPABASE_URL dinh ky bang millis() de tranh treo mach");
  }

  for (const fn of spec.functions ?? []) {
    if (fn.enabled === false) continue;
    loopLines.push(`  // Chuc nang: ${fn.title_vi} (${fn.condition_vi})`);
  }

  lines.push("", "void setup() {", ...setupLines, "}", "", "void loop() {", ...(loopLines.length ? loopLines : ['  Serial.println("He thong dang hoat dong");']), "  delay(200);", "}", "");

  const guide =
    mode === "BLYNK"
      ? [
          "### Hướng dẫn Cấu hình Điều khiển qua Blynk (Mức 1)",
          "1. Mở **Arduino IDE** → vào *Sketch > Include Library > Manage Libraries*, cài đặt thư viện **Blynk** (Volodymyr Shymanskyy) cùng các thư viện cảm biến đi kèm.",
          "2. Truy cập [blynk.cloud](https://blynk.cloud), tạo **Template mới** và chọn phần cứng tương ứng (`ESP32` hoặc `ESP8266`).",
          "3. Tạo các **Datastream (Virtual Pin)** tương ứng với chức năng đã chốt:",
          ...(spec.functions ?? []).map((fn, idx) => `   - **V${idx + 1}** (\`${fn.title_vi}\`): Kiểu *Integer / Double* — ${fn.remote_sync || "Theo dõi trạng thái"}`),
          "4. Copy `BLYNK_TEMPLATE_ID`, `BLYNK_AUTH_TOKEN` và thông tin WiFi 2.4 GHz dán vào phần đầu file `.ino` rồi nạp code lên mạch.",
        ].join("\n")
      : mode === "SUPABASE_WEB"
        ? [
            "### Hướng dẫn Kết nối Dữ liệu Web trên Supabase (Mức 1)",
            "1. Tạo Project miễn phí trên [supabase.com](https://supabase.com), mở **SQL Editor** và chạy lệnh tạo bảng lưu cảm biến:",
            "```sql",
            "CREATE TABLE iot_telemetry (id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, metric_name TEXT NOT NULL, metric_value DOUBLE PRECISION, created_at TIMESTAMPTZ DEFAULT now());",
            "```",
            "2. Vào *Project Settings → API*, copy **Project URL** và **anon public key** dán vào `SUPABASE_URL` và `SUPABASE_ANON_KEY` trong file `.ino`.",
            "3. Ở bản mở rộng Phase 2, giao diện Web Dashboard sẽ đọc trực tiếp bảng `iot_telemetry` qua Supabase JS Client.",
          ].join("\n")
        : [
            "### Hướng dẫn Nạp Code & Kiểm tra Tại chỗ (Chế độ Offline)",
            "1. Mở file `.ino` bằng **Arduino IDE 2.x**, chọn đúng tên Board và cổng COM kết nối cáp USB.",
            "2. Bấm **Verify (✓)** để kiểm tra biên dịch, sau đó bấm **Upload (→)**.",
            "3. Mở **Serial Monitor** ở tốc độ `115200 baud` để xem thông số cảm biến theo thời gian thực.",
          ].join("\n");

  return { firmware_ino_code: lines.join("\n"), remote_setup_guide_md: guide };
}

/**
 * Task 2: Generate firmware .ino + Level-1 remote guide and enforce Output Gate (max 2 repair attempts, BR-06).
 */
export async function generateFirmwareWithOutputGate({ user, project, mcu, spec, pinConstants }) {
  const runId = randomUUID().slice(0, 8);
  const t0 = Date.now();
  const basePrompt = [
    {
      role: "system",
      content: [
        "Bạn là kỹ sư nhúng Arduino/ESP chuyên môn IOT102.",
        "BẮT BUỘC khai báo CHÍNH XÁC từng hằng số #define có trong locked_pin_constants ở đầu file .ino, KHÔNG ĐƯỢC đổi số chân và KHÔNG ĐƯỢC dùng số chân trần trong pinMode/digitalWrite/digitalRead/analogRead.",
        "Trả về JSON: {\"firmware_ino_code\": string, \"remote_setup_guide_md\": string}.",
      ].join(" "),
    },
    {
      role: "user",
      content: JSON.stringify({
        mcu: mcu.component_code,
        connectivity_mode: spec.connectivity_mode,
        locked_pin_constants: pinConstants,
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
                content: `Code lần trước vi phạm Output Gate: ${lastErrors.join("; ")}. Hãy sửa lại đúng 100% các #define trong locked_pin_constants.`,
              },
            ];
      try {
        const res = await callOpenAiCompatible(messages, { jsonMode: true, timeoutMs: 25000 });
        if (res?.content) {
          const parsed = JSON.parse(res.content);
          modelUsed = res.model;
          tokensUsed += (res.prompt_tokens ?? 0) + (res.completion_tokens ?? 0);
          const gate = validateFirmwareOutputGate(parsed.firmware_ino_code, pinConstants);
          if (gate.ok && typeof parsed.remote_setup_guide_md === "string") {
            await audit(user, "LLM_GENERATE_CALL", "project_version_snapshots", project.id, null, {
              run_id: runId,
              model: modelUsed,
              tokens: tokensUsed,
              attempts,
              gate: "PASS",
              latency_ms: Date.now() - t0,
            });
            return { ok: true, firmware_ino_code: parsed.firmware_ino_code, remote_setup_guide_md: parsed.remote_setup_guide_md, model_name: modelUsed, tokens_used: tokensUsed, attempts };
          }
          lastErrors = gate.errors;
        }
      } catch (e) {
        lastErrors = [e.message];
      }
    }
    await audit(user, "LLM_GENERATE_CALL", "project_version_snapshots", project.id, null, {
      run_id: runId,
      model: modelUsed,
      tokens: tokensUsed,
      attempts,
      gate: "FAIL",
      errors: lastErrors,
      latency_ms: Date.now() - t0,
    });
    return { ok: false, errors: lastErrors, run_id: runId };
  }

  // Deterministic mode (offline / mock)
  const fallback = deterministicCodeAndGuide({ mcu, spec, pinConstants });
  const gate = validateFirmwareOutputGate(fallback.firmware_ino_code, pinConstants);
  await audit(user, "LLM_GENERATE_CALL", "project_version_snapshots", project.id, null, {
    run_id: runId,
    model: modelUsed,
    tokens: 0,
    attempts: 1,
    gate: gate.ok ? "PASS" : "FAIL",
    latency_ms: Date.now() - t0,
  });
  if (!gate.ok) return { ok: false, errors: gate.errors, run_id: runId };
  return { ok: true, ...fallback, model_name: modelUsed, tokens_used: 0, attempts: 1 };
}
