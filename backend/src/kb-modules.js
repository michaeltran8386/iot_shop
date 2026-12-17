// Which parts of the knowledge base (schema `kb`) the Rule Engine can really wire, and how each pin is used.
// Numbers (voltage, current, I2C address) are NOT written here: sync-kb.js reads them from kb.specifications and checks them.
//
// pins: our terminal name → [pin_name in kb.pins, what it connects to]
//   POWER_LOGIC = the rail equal to the logic level of the chosen board (3V3 on ESP, 5V on Uno)
// firmware_as: the driver in firmware-template.js; without it the sketch says openly that this module has no sample code yet
// signal_in_max_v: highest level the module accepts on its signal pins; signal_out_v: level it sends
const CHIP = "Dữ liệu chân theo chip trần: hãy mua board breakout của chip này và nối theo nhãn in trên board.";
const i2c = (extra, over = {}) => ({
  category: "SENSOR", interface_type: "I2C", pins: { VDD: ["VDD", "POWER_3V3"], GND: ["GND", "GND"], SDA: ["SDA", "I2C_SDA"], SCL: ["SCL", "I2C_SCL"], ...extra }, signal_in_max_v: 3.6, note_vi: CHIP, ...over,
});
/** Bosch parts: I2C mode needs CSB high, and SDO low selects address 0x76 */
const bosch = (gnd, over = {}) => ({
  ...i2c({}, over), pins: { VDD: ["VDD", "POWER_3V3"], VDDIO: ["VDDIO", "POWER_3V3"], CSB: ["CSB", "POWER_3V3"], GND: [gnd, "GND"], SDO: ["SDO", "GND"], SDA: ["SDI", "I2C_SDA"], SCL: ["SCK", "I2C_SCL"] },
});
const one = (category, interface_type, vcc, gnd, signal, over = {}) => ({ category, interface_type, pins: { VCC: vcc, GND: [gnd, "GND"], ...signal }, ...over });

export const KB_MODULES = {
  // I2C sensors on 3.3 V
  bme280: bosch("GND", { firmware_as: "BME280" }),
  bme680: bosch("GND"),
  bmp390: bosch("VSS"),
  "sht31-dis": i2c({ GND: ["VSS", "GND"], ADDR: ["ADDR", "GND"], R: ["R", "GND"] }, { firmware_as: "SHT31" }),
  "sht40-ad1b": i2c({ GND: ["VSS", "GND"] }),
  scd41: i2c({ VDDH: ["VDDH", "POWER_3V3"] }),
  tmp117aidrv: i2c({ VDD: ["V+", "POWER_3V3"], ADD0: ["ADD0", "GND"] }, { signal_in_max_v: 5.5 }),
  opt3001dnp: i2c({ ADDR: ["ADDR", "GND"] }, { signal_in_max_v: 5.5 }),
  veml7700: i2c({}, { firmware_as: "VEML7700" }),
  "dfrobot-dfr0486": i2c({ VDD: undefined, VCC: ["VCC", "POWER_LOGIC"] }, { category: "DISPLAY", firmware_as: "SSD1306", signal_in_max_v: undefined, note_vi: "Nối theo nhãn in trên board: số thứ tự chân trong tài liệu của hãng không thống nhất." }),

  // one-signal sensors
  ekmc1609111: one("SENSOR", "DIGITAL_IN", ["Vdd", "POWER_LOGIC"], "GND", { OUT: ["OUT", "DIGITAL_IN"] }, { firmware_as: "SEN_PIR_HCSR501", note_vi: "Sau khi cấp nguồn, chờ khoảng 30 giây cho cảm biến ổn định." }),
  "dfrobot-sen0171": one("SENSOR", "DIGITAL_IN", ["VCC", "POWER_LOGIC"], "GND", { OUT: ["OUT", "DIGITAL_IN"] }, { firmware_as: "SEN_PIR_HCSR501" }),
  "dfrobot-sen0193": one("SENSOR", "ADC", ["VCC", "POWER_LOGIC"], "GND", { AOUT: ["AOUT", "ADC"] }, { firmware_as: "SEN_SOIL_MOISTURE", note_vi: "Phải đo mốc khô và ướt rồi chỉnh ngưỡng trong code." }),
  "dfrobot-dfr0076": one("SENSOR", "ADC", ["VCC", "POWER_LOGIC"], "GND", { AOUT: ["D", "ADC"] }, { signal_label_vi: "Mức hồng ngoại của lửa", note_vi: "Ánh nắng và đèn sợi đốt gây báo sai. Không dùng làm thiết bị báo cháy thật." }),
  "dfrobot-dfr0034": one("SENSOR", "ADC", ["VCC", "POWER_LOGIC"], "GND", { AOUT: ["Signal", "ADC"] }, { signal_label_vi: "Cường độ âm thanh" }),
  lm35dz: one("SENSOR", "ADC", ["+VS", "POWER_5V"], "GND", { VOUT: ["VOUT", "ADC"] }, { firmware_as: "LM35", note_vi: "Thứ tự chân là của vỏ TO-92, nhìn từ dưới lên." }),
  "dfrobot-dfr0198": one("SENSOR", "ONEWIRE", ["VCC", "POWER_LOGIC"], "GND", { DATA: ["DATA", "ONEWIRE"] }, { firmware_as: "DS18B20", note_vi: "Chân DATA cần điện trở kéo lên VCC; tài liệu của hãng không nêu giá trị, hãy kiểm tra board đi kèm đã có chưa." }),
  "dfrobot-sen0388": one("SENSOR", "ONEWIRE", ["VCC", "POWER_LOGIC"], "GND", { SIG: ["D", "ONEWIRE"] }, { note_vi: "TRIG và ECHO dùng chung một chân." }),

  // modules that send 5 V: only for the 5 V board
  "hc-sr04": one("SENSOR", "DIGITAL_DUAL", ["VCC", "POWER_5V"], "GND", { TRIG: ["TRIG", "DIGITAL_OUT"], ECHO: ["ECHO", "DIGITAL_IN"] }, { firmware_as: "SEN_HCSR04", signal_out_v: 5 }),
  "dfrobot-sen0137": one("SENSOR", "ONEWIRE", ["VCC", "POWER_5V"], "GND", { DATA: ["S", "ONEWIRE"] }, { firmware_as: "SEN_DHT22", signal_out_v: 5 }),
  "dfrobot-sen0127": one("SENSOR", "ADC", ["5V", "POWER_5V"], "GND", { AOUT: ["Output", "ADC"] }, { firmware_as: "SEN_MQ2", signal_out_v: 5, note_vi: "Không dùng làm thiết bị báo rò khí chính." }),
  "dfrobot-sen0204": one("SENSOR", "DIGITAL_IN", ["VCC (brown)", "POWER_5V"], "GND (blue)", { OUT: ["OUT (yellow)", "DIGITAL_IN"] }, { signal_out_v: 5, note_vi: "Dây đen (ADJ) để chỉnh độ nhạy, không nối vào mạch." }),

  // actuators on the external 5 V supply
  "parallax-900-00005": one("ACTUATOR", "PWM", ["Vservo (red)", "EXT_5V"], "Ground (black)", { PWM: ["Signal (white)", "PWM"] }, { firmware_as: "ACT_SERVO_SG90", requires_external_power: true }),
  "adafruit-169": one("ACTUATOR", "PWM", ["V+", "EXT_5V"], "GND", { PWM: ["Signal", "PWM"] }, { firmware_as: "ACT_SERVO_SG90", requires_external_power: true, note_vi: "Tài liệu của hãng không nêu màu dây và mức tín hiệu, hãy kiểm tra trước khi cắm." }),
  "dfrobot-dfr0473": one("ACTUATOR", "DIGITAL_OUT", ["VCC", "EXT_5V"], "GND", { IN: ["D", "DIGITAL_OUT"] }, { firmware_as: "ACT_RELAY_1CH", requires_external_power: true, note_vi: "Tiếp điểm tối đa 30 VDC. Không dùng cho điện lưới 220V." }),
  "adafruit-1201": { category: "ACTUATOR", interface_type: "RELAY_LOAD", pins: { "+5V": ["+", "EXT_5V"], GND: ["-", "GND"] }, requires_external_power: true },

  // communication
  "dfrobot-dfr0231": { category: "COMMUNICATION", interface_type: "UART_AUX", pins: { VCC: ["+5V", "POWER_5V"], GND: ["GND", "GND"], TX: ["TX", "UART_RX"], RX: ["RX", "UART_TX"] }, signal_in_max_v: 3.6 },
};

/** parts that stay in the knowledge base only, with the reason shown by `npm run sync:kb` */
const LOOSE = "linh kiện rời, không phải module cắm dây trực tiếp";
const DRIVER = "cần mạch lái riêng, Rule Engine chưa hỗ trợ";
const V12 = "cần nguồn 12V, Rule Engine chỉ có nguồn phụ 5V";
export const KB_NOT_WIRED = {
  "raspberry-pi-pico-w": "ngoài 3 dòng mạch trong phạm vi SRS", "raspberry-pi-pico-2": "ngoài 3 dòng mạch trong phạm vi SRS", "raspberry-pi-pico": "ngoài 3 dòng mạch trong phạm vi SRS",
  "esp32-devkitc-32e": "web đã có ESP32 DevKit V1", "arduino-uno-r3": "web đã có Arduino Uno R3", "adafruit-276": "web đã có nguồn phụ 5V-2A",
  ina219a: "cần điện trở shunt và đường tải riêng", ina226aidgs: "cần điện trở shunt và đường tải riêng", drv5023ajlpg: "ngõ ra hở cực máng, cần thêm điện trở kéo lên",
  "adafruit-4547": "bơm 3V, cấp 5V sẽ quá áp", "adafruit-412": V12, "adafruit-997": V12, "dfrobot-fit0441": V12,
  "soyo-sy42sth47-1206a": DRIVER, "pololu-2212": DRIVER, "omron-g5le-1-dc5": DRIVER, "samesky-cem-1203-42": DRIVER,
  drv8825pwp: LOOSE, drv8833pwp: LOOSE, uln2003an: LOOSE, sn74ahct125n: LOOSE, bss138: LOOSE, irlz44: LOOSE, "1n4001": LOOSE, "1n4007": LOOSE, "1n5819": LOOSE, "bourns-mf-r050": LOOSE, "vishay-mbb0207": LOOSE, "vishay-k104-x7r": LOOSE,
  "samesky-pj-002a": LOOSE, "jst-b2b-ph-k-s": LOOSE, "busboard-bb830": LOOSE, "energizer-a91": LOOSE, "adafruit-1578": LOOSE, bq21040dbv: LOOSE, "tlv1117-33": LOOSE, "lm2596t-5.0": LOOSE,
};
