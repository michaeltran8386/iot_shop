// Component & MCU hardware overrides merged on top of crawled iot_components data.
// Keeping these in one module guarantees re-crawls of seed-data.js or existing DB rows stay accurate at read and seed time.

export const COMPONENT_OVERRIDES = {
  MCU_ARDUINO_UNO_R3: {
    add_pins: [
      { pin_id: "A4", label: "A4 (Analog / I2C SDA)", code_id: "A4", caps: ["DIGITAL_IN", "DIGITAL_OUT", "ADC", "I2C_SDA"] },
      { pin_id: "A5", label: "A5 (Analog / I2C SCL)", code_id: "A5", caps: ["DIGITAL_IN", "DIGITAL_OUT", "ADC", "I2C_SCL"] },
    ],
    add_caps_when: (p) => (!p.input_only && (p.caps ?? []).includes("DIGITAL_IN") ? ["DIGITAL_IN_PULLUP"] : []),
    board_silkscreen: { "5V": "5V", "3V3": "3V3", GND: "GND" },
    silkscreen_note_vi: "Trên Arduino Uno R3, chân nguồn 5V in trực tiếp là 5V.",
  },
  MCU_ESP8266_NODEMCU: {
    add_pins: [
      {
        pin_id: "D0",
        label: "D0 (GPIO16 / Wake)",
        code_id: "D0",
        caps: ["DIGITAL_IN", "DIGITAL_OUT"],
        no_pullup: true,
        prefer_simple_output: true,
      },
    ],
    pin_overrides: {
      D3: { boot_sensitive: true, boot_level: "HIGH", boot_note_vi: "D3 (GPIO0) bắt buộc giữ HIGH khi bật nguồn để không kẹt nạp flash" },
      D4: { boot_sensitive: true, boot_level: "HIGH", boot_note_vi: "D4 (GPIO2) bắt buộc giữ HIGH khi bật nguồn để ESP8266 boot" },
      D8: { boot_sensitive: true, boot_level: "LOW", boot_note_vi: "D8 (GPIO15) bắt buộc giữ LOW khi bật nguồn" },
      A0: { no_pullup: true },
    },
    add_caps_when: (p) => (!p.input_only && !p.no_pullup && (p.caps ?? []).includes("DIGITAL_IN") ? ["DIGITAL_IN_PULLUP"] : []),
    board_silkscreen: { "5V": "VIN", "3V3": "3V3", GND: "GND" },
    silkscreen_note_vi: "Trên NodeMCU ESP8266 chân nguồn 5V in là VIN (hoặc VU trên bản LoLin V3).",
  },
  MCU_ESP32_DEVKIT_V1: {
    add_caps_when: (p) => (!p.input_only && (p.caps ?? []).includes("DIGITAL_IN") ? ["DIGITAL_IN_PULLUP"] : []),
    add_forbidden_pins: ["GPIO0", "GPIO2", "GPIO5", "GPIO12", "GPIO15"],
    board_silkscreen: { "5V": "VIN", "3V3": "3V3", GND: "GND", GPIO36: "VP", GPIO39: "VN" },
    silkscreen_note_vi: "Chân 36/39 in là VP/VN trên board; chân nguồn 5V in là VIN.",
  },
  SEN_DHT11: {
    schema_extra: { active_level: "LOW", idle_level: "HIGH", push_pull_output: true },
  },
  SEN_DHT22: {
    schema_extra: { active_level: "LOW", idle_level: "HIGH", push_pull_output: true },
  },
  SEN_MQ2: {
    schema_extra: { active_level: "LOW", idle_level: "HIGH", push_pull_output: true, active_meaning_vi: "DO xuống LOW khi vượt ngưỡng khí gas/khói" },
  },
  SEN_SOIL_MOISTURE: {
    schema_extra: { active_level: "HIGH", idle_level: "LOW", push_pull_output: true, active_meaning_vi: "DO lên HIGH khi đất khô" },
  },
  SEN_FLAME: {
    schema_extra: { active_level: "LOW", idle_level: "HIGH", push_pull_output: true, active_meaning_vi: "có lửa (DO = LOW)", inactive_meaning_vi: "không có lửa (DO = HIGH)" },
  },
  SEN_PIR_HCSR501: {
    schema_extra: { active_level: "HIGH", idle_level: "LOW", push_pull_output: true, active_meaning_vi: "có người/chuyển động (OUT = HIGH)", inactive_meaning_vi: "không có người (OUT = LOW)" },
  },
  SEN_HCSR04: {
    terminal_overrides: {
      ECHO: { active_level: "HIGH", idle_level: "LOW", push_pull_output: true },
    },
    schema_extra: { active_level: "HIGH", idle_level: "LOW", push_pull_output: true },
  },
  SEN_IR_OBSTACLE: {
    schema_extra: { active_level: "LOW", idle_level: "HIGH", push_pull_output: true, active_meaning_vi: "có vật cản (OUT = LOW)", inactive_meaning_vi: "không có vật cản (OUT = HIGH)" },
  },
  SEN_RAIN: {
    schema_extra: { active_level: "LOW", idle_level: "HIGH", push_pull_output: true, active_meaning_vi: "có nước mưa/ướt (DO = LOW)", inactive_meaning_vi: "khô ráo (DO = HIGH)" },
  },
  SEN_LDR_LIGHT: {
    schema_extra: {
      active_level: "LOW",
      idle_level: "HIGH",
      dark_level: "HIGH",
      push_pull_output: true,
      active_meaning_vi: "trời sáng (DO = LOW)",
      inactive_meaning_vi: "trời tối (DO = HIGH)",
    },
  },
  SEN_KEYPAD_4X4: {
    terminal_overrides: {
      R1: { connects_to: "DIGITAL_IN_PULLUP" },
      R2: { connects_to: "DIGITAL_IN_PULLUP" },
      R3: { connects_to: "DIGITAL_IN_PULLUP" },
      R4: { connects_to: "DIGITAL_IN_PULLUP" },
      C1: { connects_to: "DIGITAL_OUT" },
      C2: { connects_to: "DIGITAL_OUT" },
      C3: { connects_to: "DIGITAL_OUT" },
      C4: { connects_to: "DIGITAL_OUT" },
    },
    schema_extra: { supports_internal_pullup: true },
  },
  ACT_LED_MODULE: {
    schema_extra: { idle_output_level: "LOW", output_safe_for_low_boot: true },
  },
  ACT_BUZZER_ACTIVE: {
    schema_extra: { idle_output_level: "LOW", output_safe_for_low_boot: true },
  },
  ACT_SERVO_SG90: {
    schema_extra: { idle_output_level: "LOW", output_safe_for_low_boot: false },
  },
  ACT_RELAY_1CH: {
    add_terminals: [
      { terminal: "COM", connects_to: "RELAY_COM" },
      { terminal: "NO", connects_to: "RELAY_NO" },
    ],
    schema_extra: { active_level: "HIGH", idle_output_level: "LOW", output_safe_for_low_boot: true },
  },
};

function parsePinSchema(raw) {
  if (raw && typeof raw === "object") return JSON.parse(JSON.stringify(raw));
  try {
    return JSON.parse(String(raw ?? "{}")) ?? {};
  } catch {
    return {};
  }
}

/**
 * Deep-merges supplemental pin/electrical/silkscreen overrides into a catalog row without altering teammates' base fields.
 * @template {Record<string, any> | null | undefined} T
 * @param {T} row
 * @returns {T}
 */
export function applyComponentOverride(row) {
  if (!row?.component_code) return row;
  const ov = COMPONENT_OVERRIDES[row.component_code];
  if (!ov) return row;

  const schema = parsePinSchema(row.pin_schema_json);

  if (Array.isArray(schema.pins) || ov.add_pins) {
    const existing = new Map();
    const list = [];
    for (const p of schema.pins ?? []) {
      const cloned = { ...p, caps: [...(p.caps ?? [])] };
      existing.set(cloned.pin_id, cloned);
      list.push(cloned);
    }
    for (const addP of ov.add_pins ?? []) {
      const target = existing.get(addP.pin_id);
      if (target) {
        Object.assign(target, addP, { caps: [...new Set([...(target.caps ?? []), ...(addP.caps ?? [])])] });
      } else {
        const cloned = { ...addP, caps: [...(addP.caps ?? [])] };
        existing.set(cloned.pin_id, cloned);
        list.push(cloned);
      }
    }
    for (const p of list) {
      const po = ov.pin_overrides?.[p.pin_id];
      if (po) {
        Object.assign(p, po, po.caps ? { caps: [...po.caps] } : {});
      }
      if (typeof ov.add_caps_when === "function") {
        const extraCaps = ov.add_caps_when(p) ?? [];
        if (extraCaps.length) p.caps = [...new Set([...(p.caps ?? []), ...extraCaps])];
      }
    }
    schema.pins = list;
  }

  if (ov.add_forbidden_pins?.length) {
    schema.forbidden_pins = [...new Set([...(schema.forbidden_pins ?? []), ...ov.add_forbidden_pins])];
  }
  if (ov.board_silkscreen) {
    schema.board_silkscreen = { ...(schema.board_silkscreen ?? {}), ...ov.board_silkscreen };
  }
  if (ov.silkscreen_note_vi) {
    schema.silkscreen_note_vi = ov.silkscreen_note_vi;
  }

  if (Array.isArray(schema.module_terminals) || ov.add_terminals) {
    const terms = (schema.module_terminals ?? []).map((t) => ({ ...t, ...(ov.terminal_overrides?.[t.terminal] ?? {}) }));
    const seen = new Set(terms.map((t) => t.terminal));
    for (const addT of ov.add_terminals ?? []) {
      if (!seen.has(addT.terminal)) {
        terms.push({ ...addT });
        seen.add(addT.terminal);
      }
    }
    schema.module_terminals = terms;
  }

  if (ov.schema_extra) {
    Object.assign(schema, ov.schema_extra);
  }

  return {
    ...row,
    pin_schema_json: JSON.stringify(schema),
  };
}

/**
 * Merges overrides across an array of iot_components rows.
 * @param {any[]} rows
 * @returns {any[]}
 */
export function mergeComponentsCatalog(rows) {
  return (rows ?? []).map((r) => applyComponentOverride(r));
}
