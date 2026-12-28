// Pure deterministic Lab Companion Engine (WP-1):
// Generates Arduino setup kits, offline bring-up diagnostic sketches, defense Q&A, filtered troubleshooting, and Wokwi diagram JSON.

const BOARD_PROFILES = {
  MCU_ESP32_DEVKIT_V1: {
    board_manager_url: "https://espressif.github.io/arduino-esp32/package_esp32_index.json",
    board_menu_vi: "Tools > Board > esp32 > DOIT ESP32 DEVKIT V1 (hoặc ESP32 Dev Module)",
    upload_speed_note_vi: "Chọn Upload Speed: 115200 hoặc 921600; nếu báo Connecting... quá 5 giây hãy nhấn giữ nút BOOT trên mạch ESP32.",
  },
  MCU_ESP8266_NODEMCU: {
    board_manager_url: "http://arduino.esp8266.com/stable/package_esp8266com_index.json",
    board_menu_vi: "Tools > Board > esp8266 > NodeMCU 1.0 (ESP-12E Module)",
    upload_speed_note_vi: "Cài driver CH340/CP2102 nếu chưa thấy cổng COM; chọn Upload Speed 115200.",
  },
  MCU_ARDUINO_UNO_R3: {
    board_manager_url: null,
    board_menu_vi: "Tools > Board > Arduino AVR Boards > Arduino Uno",
    upload_speed_note_vi: "Rút dây ở chân 0 (RX) / 1 (TX) nếu có trước khi bấm Upload.",
  },
};

const CORE_BUILTIN_LIBS = new Set(["wifi", "esp8266wifi", "wire", "spi"]);

const KNOWN_COMPONENT_LIBS = {
  SEN_DHT11: [
    { name: "DHT sensor library", include: "DHT.h" },
    { name: "Adafruit Unified Sensor", include: "Adafruit_Sensor.h" },
  ],
  SEN_DHT22: [
    { name: "DHT sensor library", include: "DHT.h" },
    { name: "Adafruit Unified Sensor", include: "Adafruit_Sensor.h" },
  ],
  COM_RFID_RC522: [{ name: "MFRC522", include: "MFRC522.h" }],
  DSP_LCD_1602_I2C: [{ name: "LiquidCrystal I2C", include: "LiquidCrystal_I2C.h" }],
  SEN_FINGERPRINT_AS608: [{ name: "Adafruit Fingerprint Sensor Library", include: "Adafruit_Fingerprint.h" }],
  SEN_KEYPAD_4X4: [{ name: "Keypad", include: "Keypad.h" }],
};

const KNOWN_DRIVER_LIBS = {
  BME280: [
    { name: "Adafruit BME280 Library", include: "Adafruit_BME280.h" },
    { name: "Adafruit Unified Sensor", include: "Adafruit_Sensor.h" },
  ],
  SHT31: [{ name: "Adafruit SHT31 Library", include: "Adafruit_SHT31.h" }],
  VEML7700: [{ name: "Adafruit VEML7700 Library", include: "Adafruit_VEML7700.h" }],
  DS18B20: [
    { name: "OneWire", include: "OneWire.h" },
    { name: "DallasTemperature", include: "DallasTemperature.h" },
  ],
  OLED_SSD1306: [
    { name: "Adafruit SSD1306", include: "Adafruit_SSD1306.h" },
    { name: "Adafruit GFX Library", include: "Adafruit_GFX.h" },
  ],
};

const WOKWI_MCU_MAP = {
  MCU_ESP32_DEVKIT_V1: { type: "board-esp32-devkit-c-v4", supported: true },
  MCU_ARDUINO_UNO_R3: { type: "wokwi-arduino-uno", supported: true },
  MCU_ESP8266_NODEMCU: { type: "board-esp8266-nodemcu", supported: false },
};

const WOKWI_PART_MAP = {
  SEN_DHT11: { type: "wokwi-dht22" },
  SEN_DHT22: { type: "wokwi-dht22" },
  SEN_HCSR04: { type: "wokwi-hc-sr04" },
  SEN_PIR_HCSR501: { type: "wokwi-pir-motion-sensor" },
  SEN_LDR_LIGHT: { type: "wokwi-photoresistor-sensor" },
  SEN_MQ2: { type: "wokwi-gas-sensor" },
  ACT_LED_MODULE: { type: "wokwi-led", attrs: { color: "red" } },
  ACT_BUZZER_ACTIVE: { type: "wokwi-buzzer" },
  ACT_SERVO_SG90: { type: "wokwi-servo" },
  ACT_RELAY_1CH: { type: "wokwi-relay-module" },
  DSP_LCD_1602_I2C: { type: "wokwi-lcd1602", attrs: { pins: "i2c" } },
};

/**
 * Safely parses JSON from string or returns object/fallback.
 * @param {any} raw
 * @param {any} fallback
 * @returns {any}
 */
function safeParseJson(raw, fallback) {
  if (raw && typeof raw === "object") return raw;
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * Looks up a component row in either a Map or plain dictionary.
 * @param {any} componentsMap
 * @param {string} code
 * @returns {any}
 */
function getComponent(componentsMap, code) {
  if (!componentsMap || !code) return null;
  if (typeof componentsMap.get === "function") return componentsMap.get(code) ?? null;
  return componentsMap[code] ?? null;
}

/**
 * Strips accents and non-ASCII characters so Serial.print strings stay clean on Arduino Serial Monitor.
 * @param {any} text
 * @returns {string}
 */
function toAsciiSafe(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^\x20-\x7e]/g, " ")
    .replace(/["\\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Collects unique component codes present in a locked spec and wiring view.
 * @param {any} lockedSpec
 * @param {any} wiringView
 * @returns {Set<string>}
 */
function collectProjectComponentCodes(lockedSpec, wiringView) {
  const codes = new Set();
  for (const item of lockedSpec?.required_components_tally ?? []) {
    const code = typeof item === "string" ? item : item?.component_code;
    if (code) codes.add(code);
  }
  for (const fn of lockedSpec?.functions ?? []) {
    if (!fn || fn.enabled === false) continue;
    for (const c of fn.input_component_codes ?? []) {
      if (c) codes.add(c);
    }
    for (const c of fn.output_component_codes ?? []) {
      if (c) codes.add(c);
    }
  }
  for (const node of wiringView?.module_nodes ?? []) {
    if (node?.component_code) codes.add(node.component_code);
  }
  for (const pc of wiringView?.pin_constants ?? []) {
    if (pc?.component_code) codes.add(pc.component_code);
  }
  return codes;
}

/**
 * Builds Board Manager settings and deduplicated Arduino library install commands for a locked project.
 * @param {any} params
 * @returns {{ board_manager_url: string | null, board_menu_vi: string, upload_speed_note_vi: string, libraries: Array<{ name: string, include: string, used_by_vi: string[], cli_command: string }>, cli_one_liner: string }}
 */
export function buildArduinoSetupKit({ mcu, lockedSpec, componentsMap }) {
  const mcuCode = mcu?.component_code ?? lockedSpec?.mcu_component_code ?? "MCU_ARDUINO_UNO_R3";
  const profile = BOARD_PROFILES[mcuCode] ?? BOARD_PROFILES.MCU_ARDUINO_UNO_R3;
  const isEsp32 = mcuCode === "MCU_ESP32_DEVKIT_V1";

  /** @type {Map<string, { name: string, include: string, usedBySet: Set<string>, cli_command: string }>} */
  const libMap = new Map();

  /**
   * @param {string} name
   * @param {string} include
   * @param {string} usedByVi
   */
  const addLib = (name, include, usedByVi) => {
    const cleanName = String(name ?? "").trim();
    if (!cleanName) return;
    const norm = cleanName.toLowerCase();
    if (CORE_BUILTIN_LIBS.has(norm)) return;

    let entry = libMap.get(norm);
    if (!entry) {
      entry = {
        name: cleanName,
        include: String(include ?? "").trim(),
        usedBySet: new Set(),
        cli_command: `arduino-cli lib install "${cleanName}"`,
      };
      libMap.set(norm, entry);
    } else if (!entry.include && include) {
      entry.include = String(include).trim();
    }
    if (usedByVi) entry.usedBySet.add(usedByVi);
  };

  if (lockedSpec?.connectivity_mode === "BLYNK") {
    addLib("Blynk", "BlynkSimpleEsp32.h / BlynkSimpleEsp8266.h", "Điều khiển từ xa Blynk");
  }

  const orderedCodes = [];
  const seenCodes = new Set();
  const pushCode = (code) => {
    if (!code || seenCodes.has(code)) return;
    seenCodes.add(code);
    orderedCodes.push(code);
  };

  for (const item of lockedSpec?.required_components_tally ?? []) {
    pushCode(typeof item === "string" ? item : item?.component_code);
  }
  for (const fn of lockedSpec?.functions ?? []) {
    if (!fn || fn.enabled === false) continue;
    for (const c of fn.input_component_codes ?? []) pushCode(c);
    for (const c of fn.output_component_codes ?? []) pushCode(c);
  }

  for (const code of orderedCodes) {
    if (code.startsWith("MCU_")) continue;
    const comp = getComponent(componentsMap, code);
    if (comp?.category === "MCU") continue;
    const usedByVi = comp?.name_vi ?? code;

    if (code === "ACT_SERVO_SG90") {
      if (isEsp32) {
        addLib("ESP32Servo", "ESP32Servo.h", usedByVi);
      } else {
        addLib("Servo", "Servo.h", usedByVi);
      }
      continue;
    }

    const parsedLibs = safeParseJson(comp?.arduino_libraries_json, []);
    const validParsed = Array.isArray(parsedLibs)
      ? parsedLibs.filter((item) => item && typeof item.name === "string" && item.name.trim())
      : [];

    for (const lib of validParsed) {
      if (lib.name.trim() === "ESP32Servo / Servo") {
        addLib(isEsp32 ? "ESP32Servo" : "Servo", isEsp32 ? "ESP32Servo.h" : "Servo.h", usedByVi);
      } else {
        addLib(lib.name, lib.include ?? "", usedByVi);
      }
    }

    if (KNOWN_COMPONENT_LIBS[code]) {
      for (const lib of KNOWN_COMPONENT_LIBS[code]) {
        addLib(lib.name, lib.include, usedByVi);
      }
    } else if (validParsed.length === 0) {
      const schema = safeParseJson(comp?.pin_schema_json, {});
      const driverLibs = KNOWN_DRIVER_LIBS[schema?.firmware_as];
      if (driverLibs) {
        for (const lib of driverLibs) {
          addLib(lib.name, lib.include, usedByVi);
        }
      }
    }
  }

  const libraries = [...libMap.values()].map((entry) => ({
    name: entry.name,
    include: entry.include,
    used_by_vi: [...entry.usedBySet],
    cli_command: entry.cli_command,
  }));

  const cli_one_liner = libraries.length > 0 ? libraries.map((l) => l.cli_command).join(" && ") : "";

  return {
    board_manager_url: profile.board_manager_url,
    board_menu_vi: profile.board_menu_vi,
    upload_speed_note_vi: profile.upload_speed_note_vi,
    libraries,
    cli_one_liner,
  };
}

/**
 * Generates a standalone offline hardware bring-up test sketch (test_phan_cung.ino) matching all locked pin macros.
 * @param {any} params
 * @returns {string}
 */
export function buildDiagnosticSketch({ mcu, wiringView }) {
  const mcuCode = mcu?.component_code ?? wiringView?.board_node?.component_code ?? "MCU_ARDUINO_UNO_R3";
  const mcuLabel = toAsciiSafe(mcu?.name_vi ?? mcuCode)
    .replace(/\b(wifi|blynk)\b/gi, "Wireless")
    .replace(/\s+/g, " ")
    .trim();
  const pinConstants = Array.isArray(wiringView?.pin_constants) ? wiringView.pin_constants : [];

  const sdaPin = pinConstants.find((pc) => pc.connects_to === "I2C_SDA") ?? null;
  const sclPin = pinConstants.find((pc) => pc.connects_to === "I2C_SCL") ?? null;
  const hasI2c = Boolean(sdaPin || sclPin);

  const inputPins = pinConstants.filter((pc) => ["DIGITAL_IN", "DIGITAL_IN_PULLUP", "ADC", "ONEWIRE"].includes(pc.connects_to));
  const outputPins = pinConstants.filter((pc) => ["DIGITAL_OUT", "PWM"].includes(pc.connects_to));
  const pulsePins = pinConstants.filter((pc) => pc.connects_to === "DIGITAL_OUT");

  const lines = [
    "// ============================================================================",
    "// Offline Hardware Bring-Up Test Sketch (test_phan_cung.ino)",
    "// Generated by IOT102 Studio - Standalone Diagnostic Mode (115200 baud)",
    `// Target Board: ${mcuLabel}`,
    "// Purpose: Verify wiring, I2C addresses, digital/analog sensors, and outputs",
    "//          completely offline without any network/cloud dependency.",
    "// ============================================================================",
    "",
  ];

  if (hasI2c) {
    lines.push("#include <Wire.h>", "");
  }

  lines.push("// ===== Locked Pin Macros (100% matched with main firmware) =====");
  if (pinConstants.length === 0) {
    lines.push("// (Chua co chan tin hieu nao duoc gan trong wiringView.pin_constants)");
  } else {
    for (const pc of pinConstants) {
      lines.push(`#define ${pc.macro_name} ${pc.pin_number_in_code} // ${toAsciiSafe(pc.board_label)} - ${toAsciiSafe(pc.terminal)}`);
    }
  }

  lines.push("", "unsigned long lastPrintMs = 0;");

  if (hasI2c) {
    lines.push(
      "",
      "void scanI2CDevices() {",
      '  Serial.println("[I2C] Scanning addresses 0x01..0x7E...");',
      "  int foundCount = 0;",
      "  for (byte addr = 0x01; addr <= 0x7E; addr++) {",
      "    Wire.beginTransmission(addr);",
      "    byte err = Wire.endTransmission();",
      "    if (err == 0) {",
      '      Serial.print("[I2C] Found device at 0x");',
      '      if (addr < 16) Serial.print("0");',
      "      Serial.println(addr, HEX);",
      "      foundCount++;",
      "    }",
      "  }",
      "  if (foundCount == 0) {",
      '    Serial.println("[I2C] No I2C device found. Check SDA/SCL and VCC/GND.");',
      "  }",
      "}",
    );
  }

  lines.push("", "void setup() {", "  Serial.begin(115200);", "  delay(200);");
  lines.push('  Serial.println("=== IOT102 Studio: Offline Hardware Bring-Up Test ===");');

  if (hasI2c) {
    if (mcuCode !== "MCU_ARDUINO_UNO_R3" && sdaPin && sclPin) {
      lines.push(`  Wire.begin(${sdaPin.macro_name}, ${sclPin.macro_name});`);
    } else {
      lines.push("  Wire.begin();");
    }
    lines.push("  scanI2CDevices();");
  }

  if (inputPins.length > 0) {
    lines.push("", "  // Configure input pins");
    for (const pc of inputPins) {
      const mode = pc.connects_to === "DIGITAL_IN_PULLUP" ? "INPUT_PULLUP" : "INPUT";
      lines.push(`  pinMode(${pc.macro_name}, ${mode});`);
    }
  }

  if (outputPins.length > 0) {
    lines.push("", "  // Configure output pins in safe idle LOW state");
    for (const pc of outputPins) {
      lines.push(`  pinMode(${pc.macro_name}, OUTPUT);`);
      lines.push(`  digitalWrite(${pc.macro_name}, LOW);`);
    }
  }

  if (pulsePins.length > 0) {
    lines.push("", "  // Brief 150ms safe pulse test for DIGITAL_OUT pins");
    for (const pc of pulsePins) {
      const label = toAsciiSafe(`${pc.macro_name} (${pc.board_label})`);
      lines.push(`  Serial.println("[TEST] Pulse 150ms HIGH -> LOW on ${label}");`);
      lines.push(`  digitalWrite(${pc.macro_name}, HIGH);`);
      lines.push("  delay(150);");
      lines.push(`  digitalWrite(${pc.macro_name}, LOW);`);
      lines.push("  delay(150);");
    }
  }

  lines.push('  Serial.println("[READY] Entering 1Hz non-blocking sensor monitor loop...");', "}");

  lines.push("", "void loop() {", "  if (millis() - lastPrintMs >= 1000) {", "    lastPrintMs = millis();");
  if (inputPins.length === 0) {
    lines.push('    Serial.println("[DIAG] No input pins configured; heartbeat OK.");');
  } else {
    lines.push('    Serial.print("[DIAG] ");');
    inputPins.forEach((pc, idx) => {
      const sep = idx > 0 ? 'Serial.print(" | "); ' : "";
      const readExpr = pc.connects_to === "ADC" && !pc.digital_fallback ? `analogRead(${pc.macro_name})` : `digitalRead(${pc.macro_name})`;
      lines.push(`    ${sep}Serial.print("${pc.macro_name}="); Serial.print(${readExpr});`);
    });
    lines.push("    Serial.println();");
  }
  lines.push("  }", "}", "");

  return lines.join("\n");
}

/**
 * Generates tailored defense Q&A cards explaining engineering decisions for the student's exact circuit.
 * @param {any} params
 * @returns {Array<{ id: string, category_vi: string, question_vi: string, answer_vi: string }>}
 */
export function buildDefenseQa({ mcu, lockedSpec, wiringView, bom }) {
  const mcuCode = mcu?.component_code ?? lockedSpec?.mcu_component_code ?? "MCU_ARDUINO_UNO_R3";
  const mcuName = mcu?.name_vi ?? mcuCode;
  const pinConstants = Array.isArray(wiringView?.pin_constants) ? wiringView.pin_constants : [];
  const usedPinSummary = pinConstants.length
    ? pinConstants
        .slice(0, 6)
        .map((p) => `${p.macro_name} (${p.board_label})`)
        .join(", ")
    : "các chân GPIO an toàn";

  let pinSafetyAnswer = "";
  if (mcuCode === "MCU_ESP8266_NODEMCU") {
    pinSafetyAnswer = `Mạch ${mcuName} được gán vào ${usedPinSummary}. Hệ thống chủ động tránh các chân boot strap nhạy cảm (D3/GPIO0, D4/GPIO2, D8/GPIO15) để mạch không bị kẹt chế độ nạp flash khi bật nguồn, đồng thời lưu ý NodeMCU chỉ có duy nhất 1 chân ADC là A0 (nếu nhiều cảm biến analog sẽ tự chuyển sang chân DO ngưỡng biến trở).`;
  } else if (mcuCode === "MCU_ESP32_DEVKIT_V1") {
    pinSafetyAnswer = `Mạch ${mcuName} sử dụng ${usedPinSummary}. Các cảm biến analog được ưu tiên gán vào nhóm chân ADC1 (GPIO32–GPIO39) vì ADC1 hoạt động ổn định song song với WiFi (trong khi ADC2 xung đột với driver WiFi). Các chân GPIO34–GPIO39 (VP/VN) là input-only nên chỉ dùng đọc cảm biến, không gán điều khiển đầu ra, và tránh các chân flash/boot (GPIO0, 2, 5, 6–12, 15).`;
  } else {
    pinSafetyAnswer = `Mạch ${mcuName} sử dụng ${usedPinSummary}. Hệ thống khóa không dùng D0 (RX) và D1 (TX) để tránh xung đột cổng nạp code USB, giữ A4/A5 cho bus I2C và ưu tiên các chân PWM (~) như D3, D5, D6, D9, D10, D11 cho Servo/điều xung.`;
  }

  const wires = Array.isArray(wiringView?.wires) ? wiringView.wires : [];
  const hasExt5v = Boolean(bom?.external_5v_required) || wires.some((w) => w.wire_role === "EXT_5V" || w.to_terminal === "EXT_5V");

  const powerAnswer = hasExt5v
    ? `Các tải công suất 5V (như Servo, Relay, Bơm hoặc Quạt DC) có dòng đỉnh vượt giới hạn ổn áp trên bo mạch nên phải cấp qua Nguồn phụ 5V-2A ngoài để tránh sụt áp (brownout) làm reset ${mcuName}. Bắt buộc nối chung dây GND (Common GND) giữa nguồn phụ 5V và ${mcuName} để tạo cùng một mốc điện áp tham chiếu 0V cho tín hiệu điều khiển.`
    : `Tổng dòng tiêu thụ ước tính của các module nằm trong ngưỡng an toàn 300 mA của rail nguồn trên ${mcuName}, nên có thể lấy nguồn trực tiếp qua thanh nguồn breadboard và nối chung mass (GND) cho toàn bộ cảm biến.`;

  const codes = collectProjectComponentCodes(lockedSpec, wiringView);
  const comparatorCodes = ["SEN_RAIN", "SEN_LDR_LIGHT", "SEN_FLAME", "SEN_IR_OBSTACLE", "SEN_MQ2"].filter((c) => codes.has(c));
  const hasRfid = codes.has("COM_RFID_RC522");

  let logicAnswer = "";
  if (comparatorCodes.length > 0 || hasRfid) {
    const parts = [];
    if (comparatorCodes.length > 0) {
      parts.push(
        `Các module so sánh LM393 (${comparatorCodes.join(", ")}) xuất tín hiệu số DO tích cực mức THẤP (Active-LOW: DO = LOW khi phát hiện mưa/sáng/lửa/vật cản/khói) nên code đọc đảo mức tương ứng và chỉnh độ nhạy bằng biến trở xanh trên module.`,
      );
    }
    if (hasRfid) {
      parts.push(
        "Module RFID RC522 dùng chip logic 3.3V giao tiếp SPI nên BẮT BUỘC cấp nguồn vào chân 3V3 (cắm 5V sẽ làm hỏng chip RC522).",
      );
    }
    logicAnswer = parts.join(" ");
  } else {
    logicAnswer = `Hệ thống kiểm tra mức điện áp logic giữa ${mcuName} (${mcu?.logic_voltage_v ?? 3.3}V) và từng cảm biến/chấp hành để đảm bảo đọc đúng ngưỡng tín hiệu (ví dụ chia áp bảo vệ chân vào 3.3V nếu cảm biến xuất 5V, hoặc giữ chu kỳ đọc tối thiểu theo datasheet).`;
  }

  const mode = lockedSpec?.connectivity_mode ?? "OFFLINE";
  let connectivityAnswer = "";
  if (mode === "BLYNK") {
    connectivityAnswer =
      "Hệ thống dùng chế độ BLYNK với WiFi.begin() + Blynk.config() không chặn vòng lặp: dữ liệu cảm biến và nút điều khiển đồng bộ qua Virtual Pin mỗi 2 giây, nhưng nếu mất WiFi thì các luật tự động tại chỗ vẫn tiếp tục bảo vệ hệ thống bình thường.";
  } else if (mode === "SUPABASE_WEB") {
    connectivityAnswer =
      "Hệ thống dùng chế độ SUPABASE_WEB gửi telemetry định kỳ mỗi 10 giây qua HTTPS REST API với khóa anon công khai và chính sách RLS. Nếu kết nối WiFi gián đoạn, vòng điều khiển tự động tại chỗ vẫn vận hành độc lập không bị treo.";
  } else {
    connectivityAnswer =
      "Hệ thống vận hành ở chế độ OFFLINE hoàn toàn tại chỗ, không phụ thuộc mạng WiFi hay máy chủ ngoài, đồng thời hỗ trợ gửi lệnh kiểm tra thủ công qua Serial Monitor (115200 baud) khi bảo vệ đồ án.";
  }

  return [
    {
      id: "QA-PIN-BOOT",
      category_vi: "Phân chân & An toàn Boot",
      question_vi: `Tại sao đồ án lại chọn các chân GPIO này trên ${mcuName} mà không dùng tùy ý các chân khác?`,
      answer_vi: pinSafetyAnswer,
    },
    {
      id: "QA-POWER-GND",
      category_vi: "Nguồn điện & Nối chung GND",
      question_vi: hasExt5v
        ? "Tại sao phải dùng Nguồn phụ 5V ngoài và bắt buộc nối chung dây GND với vi điều khiển?"
        : "Cách cấp nguồn qua breadboard cho đồ án này đảm bảo an toàn dòng điện như thế nào?",
      answer_vi: powerAnswer,
    },
    {
      id: "QA-SENSOR-LOGIC",
      category_vi: "Mức logic & Điện áp cảm biến",
      question_vi: "Nguyên lý mức tín hiệu kích hoạt (Active-LOW/HIGH) và bảo vệ điện áp của các module trong mạch là gì?",
      answer_vi: logicAnswer,
    },
    {
      id: "QA-NON-BLOCKING",
      category_vi: "Kiến trúc Firmware Non-blocking",
      question_vi: "Tại sao firmware dùng biến thời gian millis() thay vì hàm delay() dài trong loop()?",
      answer_vi:
        "Dùng millis() để định thời đọc cảm biến và đồng bộ dữ liệu giúp CPU không bị đứng chờ (non-blocking), phản ứng tức thời khi có sự cố khẩn cấp hoặc lệnh bấm tay, đồng thời tránh lỗi Watchdog Timer (WDT reset) trên ESP32/ESP8266.",
    },
    {
      id: "QA-CONNECTIVITY",
      category_vi: "Kết nối & Khả năng chịu lỗi mạng",
      question_vi: `Chế độ kết nối ${mode} hoạt động ra sao và mạch có bị treo khi mất WiFi không?`,
      answer_vi: connectivityAnswer,
    },
  ];
}

/**
 * Generates a filtered troubleshooting checklist matching the project's exact MCU, connectivity mode, and modules.
 * @param {any} params
 * @returns {Array<{ id: string, symptom_vi: string, cause_vi: string, fix_steps_vi: string[], severity: "HIGH" | "MEDIUM" | "INFO" }>}
 */
export function buildTroubleshootingGuide({ mcu, lockedSpec, wiringView }) {
  const mcuCode = mcu?.component_code ?? lockedSpec?.mcu_component_code ?? "MCU_ARDUINO_UNO_R3";
  const mode = lockedSpec?.connectivity_mode ?? "OFFLINE";
  const codes = collectProjectComponentCodes(lockedSpec, wiringView);
  const pinConstants = Array.isArray(wiringView?.pin_constants) ? wiringView.pin_constants : [];

  /** @type {Array<{ id: string, symptom_vi: string, cause_vi: string, fix_steps_vi: string[], severity: "HIGH" | "MEDIUM" | "INFO" }>} */
  const items = [];

  if (mcuCode === "MCU_ESP32_DEVKIT_V1") {
    items.push({
      id: "TS-UPLOAD-ESP32",
      symptom_vi: "Lỗi nạp code ESP32: Timed out waiting for packet header / Failed to connect",
      cause_vi: "ESP32 chưa vào chế độ Bootloader khi Arduino IDE gửi lệnh nạp hoặc cáp USB chỉ hỗ trợ sạc (không có dây dữ liệu).",
      fix_steps_vi: [
        "Khi Serial/Terminal hiện dòng 'Connecting.......', nhấn và giữ nút BOOT trên bo mạch ESP32 khoảng 2-3 giây cho đến khi thấy phần trăm % nạp chạy.",
        "Kiểm tra lại cáp Micro-USB / Type-C có truyền dữ liệu được không và đã cài driver CP2102/CH340 đúng cổng COM.",
        "Thử hạ Upload Speed xuống 115200 trong Tools > Upload Speed.",
      ],
      severity: "HIGH",
    });
  } else if (mcuCode === "MCU_ESP8266_NODEMCU") {
    items.push({
      id: "TS-UPLOAD-ESP8266",
      symptom_vi: "Không thấy cổng COM hoặc lỗi esptool khi nạp ESP8266 NodeMCU",
      cause_vi: "Thiếu driver chip USB-UART (CH340/CP2102), cáp USB lỗi, hoặc có dây cắm nhầm vào chân boot D3/D4/D8 kéo sai mức.",
      fix_steps_vi: [
        "Cài đặt driver CH340 hoặc CP2102 phù hợp với bo NodeMCU và kiểm tra lại trong Device Manager > Ports (COM & LPT).",
        "Thử rút bớt các dây cắm trên chân D3, D4, D8 (nếu có) trước khi nạp code.",
        "Chọn đúng Board 'NodeMCU 1.0 (ESP-12E Module)' và Upload Speed '115200'.",
      ],
      severity: "HIGH",
    });
  } else {
    items.push({
      id: "TS-UPLOAD-UNO",
      symptom_vi: "Lỗi nạp code Arduino Uno R3: avrdude: stk500_getsync() not in sync",
      cause_vi: "Chân 0 (RX) hoặc 1 (TX) đang bị thiết bị khác chiếm dụng, hoặc chọn nhầm cổng COM / loại Board.",
      fix_steps_vi: [
        "Rút toàn bộ dây cắm ở chân 0 (RX) và 1 (TX) trên Arduino Uno trước khi bấm Upload.",
        "Kiểm tra Tools > Board là 'Arduino Uno' và Tools > Port đúng cổng COM của mạch.",
        "Thử rút cáp USB cắm lại hoặc bấm nút Reset trên mạch ngay trước lúc nạp.",
      ],
      severity: "HIGH",
    });
  }

  if (mode !== "OFFLINE") {
    items.push({
      id: "TS-WIFI-24GHZ",
      symptom_vi: "Mạch không kết nối được WiFi hoặc không lên được Blynk/Web",
      cause_vi:
        "ESP32/ESP8266 chỉ hỗ trợ WiFi băng tần 2.4 GHz (không bắt được WiFi 5 GHz) hoặc mạng trường học có Captive Portal yêu cầu đăng nhập trình duyệt.",
      fix_steps_vi: [
        "Phát WiFi bằng Hotspot điện thoại và bật chế độ tương thích 2.4 GHz (Maximize Compatibility / AP Band 2.4 GHz).",
        "Kiểm tra chính xác từng ký tự hoa/thường của WIFI_SSID và WIFI_PASS (không có khoảng trắng thừa).",
        "Mở Serial Monitor ở tốc độ 115200 baud để theo dõi trạng thái kết nối WiFi.",
      ],
      severity: "HIGH",
    });
  }

  const hasI2c = codes.has("DSP_LCD_1602_I2C") || pinConstants.some((p) => p.connects_to === "I2C_SDA" || p.connects_to === "I2C_SCL");
  if (hasI2c) {
    items.push({
      id: "TS-LCD-I2C",
      symptom_vi: "Màn hình LCD 1602 sáng đèn nền nhưng chỉ hiện ô vuông trắng hoặc không hiện chữ",
      cause_vi: "Biến trở chỉnh độ tương phản mặt sau chưa vặn đúng mức, sai địa chỉ I2C (0x27 vs 0x3F), hoặc cắm ngược dây SDA/SCL.",
      fix_steps_vi: [
        "Dùng tua-vít vặn nhẹ biến trở màu xanh dương ở mặt sau module I2C cho đến khi chữ hiển thị rõ nét.",
        "Nạp sketch test_phan_cung.ino và mở Serial Monitor (115200 baud) để xem kết quả I2C Scanner (0x27 hay 0x3F).",
        "Nếu scanner trả về 0x3F, sửa LiquidCrystal_I2C lcd(0x27, 16, 2) thành 0x3F; nếu không quét thấy thiết bị nào, kiểm tra lại dây SDA, SCL và nguồn 5V/GND.",
      ],
      severity: "MEDIUM",
    });
  }

  const hasActuatorPower = ["ACT_SERVO_SG90", "ACT_RELAY_1CH", "ACT_PUMP_MINI_5V", "ACT_FAN_DC_5V"].some((c) => codes.has(c));
  if (hasActuatorPower) {
    items.push({
      id: "TS-ACTUATOR-BROWNOUT",
      symptom_vi: "Vi điều khiển tự reset (Brownout) khi Servo quay / Relay đóng tải, hoặc Relay đóng ngược trạng thái",
      cause_vi: "Thiếu nguồn phụ 5V ngoài hoặc quên nối chung GND khiến sụt áp; một số module Relay kích mức LOW thay vì HIGH.",
      fix_steps_vi: [
        "Cấp dương (+) cho Servo/Relay/Bơm/Quạt từ Nguồn phụ 5V-2A ngoài (không lấy 5V từ cổng USB máy tính/chân VIN).",
        "Đảm bảo cực âm (-) của nguồn phụ 5V đã nối chung về thanh -GND của breadboard cùng với chân GND của MCU.",
        "Thử nghiệm Relay khi CHƯA nối tải Bơm/Quạt: nếu Relay đóng ngay khi ở trạng thái nghỉ, đổi #define RELAY_MUC_BAT HIGH thành LOW.",
      ],
      severity: "HIGH",
    });
  }

  const hasThresholdSensor = ["SEN_RAIN", "SEN_LDR_LIGHT", "SEN_IR_OBSTACLE", "SEN_FLAME", "SEN_MQ2"].some((c) => codes.has(c));
  if (hasThresholdSensor) {
    items.push({
      id: "TS-SENSOR-THRESHOLD",
      symptom_vi: "Cảm biến luôn báo đang kích hoạt hoặc không bao giờ kích hoạt dù đã thử tác động",
      cause_vi: "Biến trở chỉnh ngưỡng trên bo mạch so sánh LM393 chưa cân chỉnh theo ánh sáng/môi trường phòng lab hiện tại.",
      fix_steps_vi: [
        "Quan sát đèn LED trạng thái DO trên module cảm biến và xoay nhẹ biến trở xanh bằng tua-vít đến ngưỡng vừa tắt ở trạng thái nghỉ.",
        "Kiểm tra thử bằng cách che sáng/đưa lửa/nhỏ giọt nước/đưa vật cản để thấy đèn LED DO bật tắt dứt khoát.",
        "Nạp sketch test_phan_cung.ino để xem giá trị digitalRead (0 hoặc 1) thay đổi trực tiếp trên Serial Monitor.",
      ],
      severity: "MEDIUM",
    });
  }

  if (codes.has("COM_RFID_RC522")) {
    items.push({
      id: "TS-RFID-3V3",
      symptom_vi: "Module RFID RC522 không đọc được thẻ từ hoặc bị nóng chip",
      cause_vi: "Cắm nhầm chân nguồn sang 5V (gây hỏng chip 3.3V) hoặc lỏng các dây SPI (SDA/SCK/MOSI/MISO/RST).",
      fix_steps_vi: [
        "Kiểm tra chân 3.3V trên RC522 PHẢI nối vào thanh +3V3 (tuyệt đối không cắm 5V).",
        "Kiểm tra lại đủ 5 dây tín hiệu SPI (MOSI, MISO, SCK, SDA/SS, RST) cắm chắc chắn trên breadboard.",
        "Mở Serial Monitor 115200 baud khi quẹt thẻ để lấy đúng mã UID gán vào firmware.",
      ],
      severity: "HIGH",
    });
  }

  return items;
}

/**
 * Converts wiringView terminal names to Wokwi board pin IDs.
 * @param {string} mcuCode
 * @param {string} terminal
 * @returns {string}
 */
function toWokwiMcuPin(mcuCode, terminal) {
  const t = String(terminal ?? "").trim();
  if (!t) return "GND.1";
  if (t === "GND") return "GND.1";
  if (t === "EXT_5V" || t === "5V") return mcuCode === "MCU_ESP32_DEVKIT_V1" ? "VIN" : "5V";
  if (t === "3V3") return mcuCode === "MCU_ARDUINO_UNO_R3" ? "3.3V" : "3V3";
  if (t.startsWith("GPIO")) return t.slice(4);
  if (mcuCode === "MCU_ARDUINO_UNO_R3" && /^D\d+$/.test(t)) return t.slice(1);
  return t;
}

/**
 * Converts module terminal names to Wokwi part pin IDs.
 * @param {string} componentCode
 * @param {string} terminal
 * @returns {string}
 */
function toWokwiPartPin(componentCode, terminal) {
  const t = String(terminal ?? "")
    .trim()
    .toUpperCase();
  if (componentCode === "ACT_LED_MODULE") {
    if (t === "IN" || t === "VCC") return "A";
    if (t === "GND") return "C";
  }
  if (componentCode === "ACT_BUZZER_ACTIVE") {
    if (t === "IN" || t === "VCC") return "1";
    if (t === "GND") return "2";
  }
  if (componentCode === "ACT_SERVO_SG90") {
    if (t === "VCC") return "V+";
    if (t === "GND") return "GND";
    if (t === "PWM") return "PWM";
  }
  return terminal;
}

/**
 * Generates a Wokwi-compatible diagram.json and simulation instructions while safely skipping unsupported KB modules.
 * @param {any} params
 * @returns {{ supported: boolean, diagram_json: { version: number, author: string, editor: string, parts: any[], connections: any[] }, unsupported_modules_vi: string[], instructions_vi: string }}
 */
export function buildWokwiProject({ mcu, wiringView, firmwareInoCode }) {
  const mcuCode = mcu?.component_code ?? wiringView?.board_node?.component_code ?? "MCU_ARDUINO_UNO_R3";
  const mcuSpec = WOKWI_MCU_MAP[mcuCode] ?? { type: "wokwi-arduino-uno", supported: false };
  const supported = Boolean(mcuSpec.supported);

  const moduleNodes = Array.isArray(wiringView?.module_nodes) ? wiringView.module_nodes : [];
  const wires = Array.isArray(wiringView?.wires) ? wiringView.wires : [];

  /** @type {any[]} */
  const parts = [
    {
      type: mcuSpec.type,
      id: "mcu",
      top: 0,
      left: 0,
      attrs: {},
    },
  ];

  /** @type {string[]} */
  const unsupported_modules_vi = [];
  /** @type {Map<string, string>} */
  const mappedNodeCode = new Map();

  let gridIndex = 0;
  for (const mod of moduleNodes) {
    const code = mod?.component_code;
    if (!code || code === "PWR_EXT_5V_2A") continue;

    const partSpec = WOKWI_PART_MAP[code];
    if (!partSpec) {
      unsupported_modules_vi.push(mod?.instance_label_vi ?? code);
      continue;
    }

    const col = gridIndex % 2;
    const row = Math.floor(gridIndex / 2);
    gridIndex++;

    mappedNodeCode.set(mod.node_id, code);
    parts.push({
      type: partSpec.type,
      id: mod.node_id,
      top: row * 160,
      left: 260 + col * 240,
      attrs: partSpec.attrs ? { ...partSpec.attrs } : {},
    });
  }

  /** @type {any[]} */
  const connections = [];
  for (const w of wires) {
    if (!w) continue;
    const fromNode = w.from_node;
    const toNode = w.to_node && w.to_node !== "NODE_MCU" ? w.to_node : "mcu";

    const fromCode = mappedNodeCode.get(fromNode);
    if (!fromCode) continue;

    let toEndpoint = "";
    if (toNode === "mcu") {
      toEndpoint = `mcu:${toWokwiMcuPin(mcuCode, w.to_terminal)}`;
    } else {
      const toCode = mappedNodeCode.get(toNode);
      if (!toCode) continue;
      toEndpoint = `${toNode}:${toWokwiPartPin(toCode, w.to_terminal)}`;
    }

    const fromEndpoint = `${fromNode}:${toWokwiPartPin(fromCode, w.from_terminal)}`;
    connections.push([fromEndpoint, toEndpoint, w.color_hex ?? "green", []]);
  }

  const diagram_json = {
    version: 1,
    author: "IOT102 Studio",
    editor: "wokwi",
    parts,
    connections,
  };

  const hasFirmware = Boolean(String(firmwareInoCode ?? "").trim());
  const unsupportedNote =
    unsupported_modules_vi.length > 0
      ? ` Lưu ý: ${unsupported_modules_vi.length} linh kiện chưa có mô hình Wokwi (${unsupported_modules_vi.join(", ")}) đã được bỏ qua tự động khỏi sơ đồ mô phỏng.`
      : "";

  const instructions_vi = supported
    ? `Truy cập wokwi.com, tạo project mới cho ${mcu?.name_vi ?? mcuCode}, dán nội dung diagram.json vào tab diagram.json và dán ${hasFirmware ? "mã firmware .ino vừa tạo" : "mã sketch .ino"} vào tab sketch.ino rồi bấm Start Simulation.${unsupportedNote}`
    : `Wokwi bản web miễn phí hiện chưa hỗ trợ mô phỏng trực tiếp bo mạch ${mcu?.name_vi ?? mcuCode}. Bạn vẫn có thể tham khảo diagram_json bên dưới, hoặc chuyển MCU sang ESP32 DevKit V1 / Arduino Uno R3 để chạy mô phỏng trên Wokwi, hoặc nạp trực tiếp file test_phan_cung.ino lên mạch thật.${unsupportedNote}`;

  return {
    supported,
    diagram_json,
    unsupported_modules_vi,
    instructions_vi,
  };
}
