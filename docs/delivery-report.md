# Báo cáo bàn giao

> Do report.mjs viết từ kết quả chạy thật lúc 2026-12-15 15:22 UTC. Không sửa các bảng; chạy lại lệnh để cập nhật.

## 1. Commands

| Command | Exit | Summary |
|---|---|---|
| npm run lint | 0 | 0 error(s) (58 warnings, 24 infos across existing/scaffold files) |
| npm run typecheck | 0 | Clean (`backend/tsconfig.json` + `frontend/tsconfig.json`) |
| npm test | 0 | 85 pass, 0 fail (`node --test tests/*.test.js`) |
| npm run build | 0 | ✓ built in 1.37s (`86 modules transformed`) |
| npm run verify | 0 | lint + typecheck + test (85/85) + build all passed |
| validate-srs-doc.mjs docs/SRS.md --require-rtm --strict | 0 | File: docs/SRS.md [FR=20, NFR=8, BR=16, TC=16] PASS (0 warning(s)) |
| arduino-cli compile --fqbn esp8266:esp8266:nodemcuv2 | 0 | Compiled ESP8266 Blynk + SEN_RAIN + ACT_SERVO_SG90 + SEN_DHT11 cleanly (253,956 bytes flash / 29,248 bytes RAM) |
| arduino-cli compile --fqbn arduino:avr:uno | 0 | Compiled Uno OFFLINE + SEN_DHT11 + ACT_FAN_DC_5V (via RELAY_MUC_BAT) cleanly (5,410 bytes flash / 307 bytes RAM); Uno + Servo skipped due to missing `Servo` user lib; ESP32 chưa biên dịch thử (thiếu core `esp32:esp32`) |
| node scratch/audit.mjs (bản sao seeded DB) | 0 | `#1 project 1 "Nhà thông minh chống cháy & mở cửa RFID" v1: OK` (0 vấn đề) |
| node scratch/stress.mjs (bản sao DB, 67 tổ hợp) | 0 | `cases=67 ok=55 rejected=12 crashed=0 { ERR_INSUFFICIENT_PINS: 12 }` (0 `[CODE≠DÂY]`, 0 `[HƯỚNG DẪN≠CODE]`, 0 `[BIÊN DỊCH]`, 0 `[RUNTIME]`, 0 `[BỊA CHÂN]`) |
| node scripts/validators/lint-motion.mjs frontend/src --strict | 0 | Baseline 2026-12-17: ✓ motion lint: 52 files, 0 warning(s) |
| node <skills>/user-stories/scripts/validate-user-stories.mjs docs/user-stories.md --strict --require-req | 0 | Baseline 2026-12-15: 14 stories, PASS (0 warning(s)) |
| node <skills>/business-rules-checklist/scripts/validate-checklist.mjs docs/business-rules-checklist.md | 0 | Baseline 2026-12-15: 35 with evidence, 3 N/A |
| node <skills>/business-rules-checklist/scripts/probe-api.mjs check docs/probes.json | 0 | Baseline 2026-12-15: 22 attack probes refused |
| npx --yes harness-score --min-level 4 | 0 | Baseline 2026-12-15: L4 · 103/103 |

## 2. Browser flows

| Flow | Viewport | Result | Evidence |
|---|---|---|---|
| Sinh viên UX/UI E2E (15 mục đợt 1) | desktop 1366×768 & 375×812 | PASS | Browser subagent pass (`http://localhost:5173`, trước đợt nâng cấp B3b/E3) |
| Kiểm tra B3b / S-03 nguồn 5V ngoài / BOM / nhãn `VIN (5V)` / `VP/VN` | desktop 1366×800 & 375×812 | PASS | Kiểm tra lại 2026-12-17 bằng trình duyệt thật: câu hỏi "Nhóm đã có nguồn 5V ngoài chưa?" ở S-03 (đồng bộ với thẻ Nguồn phụ, `aria-pressed` đúng); đồ án mới #54 sinh bằng Gemini (gate PASS lần 1) có cảnh báo nguồn phụ + GND chung, servo/LCD nối `EXT_5V`, BOM mua thêm 53.000 đ gồm Nguồn phụ; ghi chú `VIN (5V)` và `VP/VN`; không tràn ngang ở 375px (`scrollWidth = 375`) |
| Quản trị viên: 4 màn (Kho linh kiện, Chủ đề & Quota, Thống kê vận hành…) | desktop 1280px & 375px | PASS | Baseline 2026-12-15 (`docs/ui-audit/quan-tri-vien-S-06-*.jpg`) |

Console errors: 0 (các lần tải trang mới ngày 2026-12-17; 2 lỗi `ReferenceError` còn trong log là từ lần Vite HMR khi file đang sửa dở, đã hết sau khi sửa xong)

## 3. Real provider check

| Provider | Model | Result | Latency | Trace |
|---|---|---|---|---|
| OpenAI-compatible (Gemini) — Live Chat (3 probes) | `gemini-3.1-flash-lite` | PASS (3/3 LLM thật, `used_fallback=false`) | 1928–14962 ms | `3812af1c`, `7f0a653a`, `50da5641` |
| OpenAI-compatible (Gemini) — UI E2E đồ án #54 (chat + sinh firmware) | `gemini-3.1-flash-lite` | PASS | ~10701 ms (generate) | `e03701ea` (gate PASS, 1 attempt; audit snapshot 0 lỗi) |
| OpenAI-compatible (Gemini) — Live FW Case 0 (ESP32 BLYNK) | `gemini-3.1-flash-lite` | FALLBACK (3 attempts, gate FALLBACK → code tất định, audit 0 lỗi) | 20670 ms | `8b160d59` |
| OpenAI-compatible (Gemini) — Live FW Case 1 (ESP32 SUPABASE_WEB) | `gemini-3.1-flash-lite` | FALLBACK (3 attempts, gate FALLBACK từ chối thiếu WiFi/HTTP & `delay(1000)`) | 14949 ms | `6cb0fc9c` |
| OpenAI-compatible (Gemini) — Live FW Case 2 (ESP8266 BLYNK) | `gemini-3.1-flash-lite` | PASS (2 attempts) | 12066 ms | `a5837c36` |
| OpenAI-compatible (Gemini) — Live FW Case 3 (Arduino Uno OFFLINE) | `gemini-3.1-flash-lite` | PASS (1 attempt) | 5622 ms | `1eeb7fa9` |

## 4. Assumed decisions

- D-16 `[ASSUMED]`: Stack chạy bản sản phẩm hoàn chỉnh bằng React + Express + SQLite tích hợp Node.js 24 (tương thích chuyển đổi PostgreSQL về sau).
- E3 `[ASSUMED]`: Tên chân in trên mặt board thực tế (`board_silkscreen`: `"VIN"` cho chân `"5V"` trên ESP32 DOIT DevKit V1 / NodeMCU ESP8266, `"VU"` trên một số bản LoLin V3, `"VP"`/`"VN"` cho GPIO36/GPIO39 ESP32, `"5V"` cho Arduino Uno R3) — chưa đối chiếu ảnh chụp board thật của bộ kit phòng Lab.
- B3b `[ASSUMED]`: Danh sách nguồn thay thế 5V ngoài gợi ý cho sinh viên (Adapter 5V-2A, sạc dự phòng 5V cắt dây, pin 18650 kèm mạch hạ áp 5V) và ngưỡng an toàn dòng trực tiếp trên rail mạch `BOARD_RAIL_SAFE_MA = 300 mA` (khi kết hợp thêm quy tắc mọi module 5V / `>= 1` Servo dùng `PWR_EXT_5V_2A` đã được chủ dự án chốt ở `D-17`).

## 5. Known gaps

- Kết quả `/verify` chạy lại 2026-12-17 (trước khi push): lint/typecheck/test/build, ba-session, decisions, SRS, user-stories, drawio, eval (6/6, Gemini thật), charter, design-refs, identity, lint-motion đều exit `0`. Các bước CÒN LỖI, đã có từ trước (chạy lại trên `HEAD 7f312f6` cũng lỗi y hệt), không do đợt sửa này gây ra:
  - `scripts/validators/validate-checklist.mjs` (bản vendored) exit `1`: thiếu file `scripts/resources/business-rules-checklist.template.md`. Bản trong skill `business-rules-checklist` chạy exit `0` (35 có bằng chứng, 3 N/A).
  - `ui-ux-blueprint ux.mjs check` / `heuristics.mjs check` exit `1`: thiếu `.harness/ux-blueprint.json` và `docs/2-thiet-ke/heuristics.md`.
  - `release-deploy release.mjs check` exit `1`: thiếu `API_URL` trong `.env.example`, thiếu `docs/3-ban-giao/release.md` và `docs/3-ban-giao/retro.md`.
  - `validate-delivery-report.mjs --motion` exit `1`: chưa có mục `## 6. Motion` (chưa đo measure-transition.js).
  - `npx harness-score --min-level 4` exit `1`: hiện chỉ đạt L2, thiếu CI (`ci ≥ 50%`); repo chưa có `.github/workflows`. Con số L4 · 103/103 ở bảng Commands là kết quả cũ ngày 2026-12-15.
- `npm run lint` hiện đã đạt exit `0` (`0` lỗi, còn `58` cảnh báo và `19` thông tin từ mã nguồn khung ban đầu).
- Phạm vi kiểm chứng hôm nay (2026-12-17) tập trung vào 15 mục UX/UI luồng Sinh viên, `npm run verify` (exit `0`), `lint-motion.mjs --strict` (exit `0`), và E2E trình duyệt ở `1366×768` & `375×812`. Các kiểm tra doc validators/probe-api/harness-score trong bảng trên giữ lại từ lần chạy 2026-12-15.
<!-- yours -->
### Cập nhật nâng cấp Firmware Contract Gate, An toàn điện, Chat AI, Overrides & Board Rules (A1–E5 — 2026-12-17)

- **Phần A (`output-gate.js`, `iot-ai.js`, `firmware-template.js`, `component-overrides.js`):**
  - `A1a–f`: Mở rộng `validateFirmwareOutputGate` thành **Firmware Contract Gate** (kiểm tra V-pin 2 chiều với `virtual_pins`/`guide`, header Blynk 2.0 trước `#include` & cấm `BLYNK_DEVICE_NAME`, Supabase WiFi+HTTP POST, Offline cấm WiFi/Blynk, non-blocking `loop()` + `millis()`/`BlynkTimer` + cấm `Blynk.begin()`, rơ-le qua `#define RELAY_MUC_BAT` & nhả trong `setup()`, dùng hết hằng chân khóa trừ SPI/I2C mặc định, RFID kiểm tra mảng UID hợp lệ, đúng thư viện theo MCU).
  - `A2–A4`: Hết ≤ 2 lượt sửa vẫn trượt gate thì fallback sạch sang `buildFirmware()` (`gate=FALLBACK`, không trả 502) kèm hướng dẫn đồng bộ V-pin từ cùng nguồn code; lưu `active_level`/`idle_level` cảm biến số vào `component-overrides.js` và test `SEN_LDR_LIGHT` `"trời tối bật đèn"` bật khi `DO = HIGH`.
- **Phần B (`hardware-engine.js`, `component-overrides.js`, `S-03.jsx`, `S-05.jsx`):**
  - `B1` & `B2`: Cảnh báo mức `HIGH` + ghi chú cầu chia áp `1 kΩ + 2 kΩ` cho tín hiệu 5V (`HC-SR04 ECHO`) nối MCU 3.3V (không báo nhầm `PIR HC-SR501` 3.3V), và cảnh báo chuyển mức `5V → 3.3V` cho `RFID RC522` trên Uno.
  - `B3` & `B3b` (`D-17`): Mọi tổ hợp có linh kiện 5V / `>= 1` Servo / tải rơ-le / `> 300 mA` đều dùng `PWR_EXT_5V_2A` + nối chung `GND` (không nối dây module vào chân `5V`/`VIN` board); thêm câu hỏi `"Nhóm đã có nguồn 5V ngoài chưa?"` ở `S-03.jsx` và tách `0 đ` (`reused_items`) vs `to_buy_items` kèm ghi chú ở Tab 1 BOM (`S-05.jsx`).
  - `B4`: Bổ sung `A4/A5` (Uno) và `COM/NO` (`ACT_RELAY_1CH`) trong `component-overrides.js`, giữ nguyên `iot_components` trong `seed-data.js` như `HEAD`.
- **Phần C (`iot-ai.js`, `routes.js`):** Hậu kiểm câu trả lời theo Spec thật & quy tắc nguồn phụ 5V (`C1`), chặn xác nhận gán chân thủ công (`C2`), chặn chuyển sang Blynk/Supabase trên Uno ở `deterministicChat` & LLM, tách rạch ròi ý định 5 chủ đề mẫu (`barie bãi đỗ xe` ≠ `thùng rác mở nắp`), tăng timeout chat `25s` và gắn `used_fallback` (`C3`).
- **Phần D (`seed-data.js`, `seed.js`, `db.js`, `routes.js`):** Sinh snapshot mẫu Project #1 từ `runHardwareRuleEngine + buildFirmware` (`D1`), thêm khóa đồng bộ trước `await` trên `POST /generate` & `insertUniqueSnapshot` chặn trùng `(project_id, version_number)` khi bấm 2 lần song song (`D2`).
- **Phần E (`component-overrides.js`, `hardware-engine.js`, `firmware-template.js`, `S-05.jsx`):**
  - `E1`: Đổi `SEN_KEYPAD_4X4` thành `R1..R4 = DIGITAL_IN_PULLUP`, `C1..C4 = DIGITAL_OUT`, cấm `GPIO34..39` trên ESP32 và `D0/A0` trên ESP8266.
  - `E2`: Bảo vệ chân boot ESP8266 (`D3=HIGH`, `D4=HIGH`, `D8=LOW`), bổ sung `D0/GPIO16` cho đầu ra đơn giản, cấm gán cảm biến đẩy-kéo vào chân boot trái mức, giữ strapping pins `0, 2, 5, 12, 15` trong `forbidden_pins` ESP32.
  - `E3`: Nhãn in mặt board `VIN (5V)` và ghi chú `Chân 36/39 in là VP/VN trên board` trên sơ đồ/checklist/hướng dẫn.
  - `E4`: Bổ sung thông báo `severity: INFO` giải thích chân `DO` ngưỡng biến trở & gợi ý ESP32 khi cần giá trị analog/`%` trên ESP8266 (đọc bằng `digitalRead` đúng `active_level`).
  - `E5`: Bộ test `backend/tests/board-rules.test.js` kiểm tra toàn bộ tổ hợp trên 3 MCU.
- **Lưu ý / phần còn mở:**
  - Kiểm thử trình duyệt thật cho UI mới (câu hỏi 5V ở S-03, ghi chú BOM, nhãn `VIN (5V)`, `VP/VN` ở `1366×768` & `375×812`) tạm bị chặn do subagent `browser` (`flash`) trả về lỗi `429 RESOURCE_EXHAUSTED`.
  - `arduino-cli` biên dịch thành công cho **ESP8266** (`exit 0`) và **Uno** với DHT+Relay (`exit 0`); ESP32 chưa biên dịch thử do môi trường chưa cài core `esp32:esp32`, Uno + Servo thiếu thư viện `Servo` người dùng.
  - Ghi chú về `audit.mjs` / `stress.mjs`: các mục `[MỨC LOGIC]` (do `audit.mjs` đọc `operating_voltage` thay vì `logic_voltage_v`/`power_warnings`), `[THIẾU DÂY] ACT_RELAY_1CH.COM/NO` (do `audit.mjs` chỉ kiểm tra chiều `from_node`) và `[CODE BỎ SÓT] SDA/SCL/MOSI/MISO/SCK` trên Uno dùng thư viện bus cứng `Wire.begin()`/`SPI.begin()` là hành vi thiết kế/giới hạn của script `audit.mjs` cũ, không còn lỗi `[CODE≠DÂY]`, `[HƯỚNG DẪN≠CODE]`, `[BIÊN DỊCH]`, `[RUNTIME]` hay `[BỊA CHÂN]`.

### Cập nhật đợt sửa UX/UI luồng Sinh viên (15 mục — 2026-12-17)

- **Các mục đã hoàn tất (1–15):**
  1. Đồng bộ nguồn dữ liệu trái/phải Breadboard & rail `-GND`/`+3V3`/`+5V`/`+5V*` giữa `backend/src/hardware-engine.js` và sơ đồ 2D `S-05.jsx` (`@spec REQ-13`).
  2. Tạo bộ render Markdown an toàn không dùng `dangerouslySetInnerHTML` (`MarkdownText.jsx`, hỗ trợ heading, bold, italic, list, inline code, fenced code, link `http(s)`, `<hr>`), bổ sung hướng dẫn từng bước đầy đủ cho Blynk / Supabase / Offline trong `backend/src/firmware-template.js` (`@spec REQ-14, REQ-15`), ghép khung tất định vào `iot-ai.js`, và thêm ghi chú thay `TMPLxxxxxx` / `your_token_here` ở Tab 3 (`S-05.jsx`).
  3. Sinh chú thích màu dây tự động theo các màu đang có trong sơ đồ (`WireColorLegend` trong `S-05.jsx`), thêm viền sáng kép cho chấm màu tối (`.wire-swatch`), viết lại mô tả thanh nguồn dọc Breadboard rõ nghĩa.
  4. Thêm hộp thoại xác nhận lượt sinh (`"Thao tác này dùng 1 lượt sinh (còn N/5). Tiếp tục?"`) cho `"Chốt & Sinh giải pháp"` (`S-04.jsx`) và `"Chỉnh sửa & Tái sinh phiên bản mới"` (`S-05.jsx`).
  5. Ẩn mã/thuật ngữ nội bộ (`BR-xx`, `Output Gate Verified`, `Rule Engine`, `system-welcome`, `user`, tên model AI, mã linh kiện `SEN_...`/`ACT_...`/`DSP_...`) khỏi giao diện sinh viên và hậu xử lý tên tiếng Việt cho câu trả lời + ghi chú AI trong `backend/src/iot-ai.js` (`@spec REQ-06, REQ-08`).
  6. Dùng chung `<MarkdownText />` cho mọi bong bóng chat trong `S-04.jsx` (bao gồm tin nhắn chào).
  7. Lưu trạng thái thu gọn/mở banner lễ hội vào `localStorage` (`Layout.jsx`), mặc định thu gọn 1 dòng ở các màn làm việc và luôn thu gọn dưới `768px`; hạ `.holiday-effects-canvas` xuống `z-index: 0` dưới nội dung, giảm mật độ hạt và tắt khi `prefers-reduced-motion`.
  8. Mở rộng tỉ lệ `.bom-split` và bọc cuộn ngang cho bảng BOM trên desktop, chuyển bảng BOM sang dạng thẻ trên mobile `<= 768px`, đổi tiêu đề thành `"Linh kiện có sẵn (không tốn tiền)"` và tách riêng pill tiết kiệm (`S-05.jsx`).
  9. Form đăng ký `S-09` (`S-09.jsx`, `AuthForm.jsx`, `AuthPortalChrome.jsx`): thống nhất bố cục 2 cột với `S-01`, thêm placeholder, bật `noValidate` + kiểm tra tiếng Việt từng trường (`aria-invalid`, `aria-describedby`), focus đúng ô lỗi đầu tiên và xóa lặp nhãn.
  10. `OnboardingTour.jsx`: cuộn phần tử mục tiêu vào giữa màn hình trước khi đo, đo kích thước thật trước khi hiển thị và khóa tọa độ đã kẹp trong viewport (tránh cắt mép trên, bám sát nút ở Bước 5, không nhảy vị trí sau animation), làm rõ chữ Bước 4.
  11. `S-03.jsx`: tránh rớt dòng badge `"Gợi ý"` (`white-space: nowrap`) và thêm nút sửa nhanh `"Đổi sang ESP32"` / `"Đổi sang Offline"` trên cảnh báo xung đột Arduino Uno + WiFi.
  12. Mobile `<= 768px`: đổi `"Rê chuột vào dây"` → `"Chạm vào dây"` theo `@media (hover: none)`, xếp nút mở Checklist xuống dưới tiêu đề sơ đồ 2D, mở Checklist dạng bottom drawer từ dưới lên, và rút gọn logo header thành `"IOT102"` không bị cắt chữ.
  13. `S-04.jsx` & `kit.css`: khóa ô nhập/chip/nút gửi và hiện bong bóng `"AI đang trả lời…"` với 3 chấm nhấp nháy khi gửi AI; dời `.toasts` lên góc trên phải để không che khung nhập chat.
  14. Đổi hiển thị ngày phiên bản sang múi giờ `Asia/Ho_Chi_Minh` (`frontend/src/lib/format.js`, `S-05.jsx`) và ghi nhận `last_login_at` ngay khi sinh viên tự đăng ký trong `backend/src/auth.js` (`@spec REQ-01, REQ-16`).
  15. Bổ sung `aria-pressed` và `aria-label` cho các thẻ chọn vi điều khiển ở `S-03.jsx` cùng nhãn truy cập cho các nút chỉ có biểu tượng.
- **Lưu ý / phần ngoài sandbox:**
  - `npm run verify`: chạy lại sau sửa cuối, trả về exit `0` (lint `0` lỗi, typecheck `0` lỗi, `72/72` test backend pass, Vite build `dist/` thành công).
  - Bổ sung hậu xử lý `humanizeComponentCodesInText` cho ghi chú AI ở Tab 4 và hỗ trợ render đường kẻ ngang `---` trong `MarkdownText.jsx` ngay sau khi phát hiện chi tiết nhỏ khi test E2E.
  - Phạm vi MVP v1.0 vẫn chưa bao gồm trình mô phỏng thời gian thực (Tinkercad/Wokwi), mã nguồn web dashboard Supabase Mức 2, thanh toán trực tuyến và vai trò Giảng viên.

### Gộp 27 module từ kho dữ liệu `kb` vào bản 17/12/2026

- Module kho theo cùng quy tắc với linh kiện chuẩn: nguồn phụ 5V (`D-17`, kể cả module dùng mức logic 5V trên Uno), chân boot ESP8266, rơ-le qua `RELAY_MUC_BAT`. Module kho lệch mức tín hiệu bị từ chối (`ERR_LOGIC_VOLTAGE`); linh kiện chuẩn giữ cảnh báo chia áp.
- Sửa trong Firmware Contract Gate: không đọc nhầm `DevKit V1` / `LoLin V3` thành Virtual Pin; nhận đúng `Wire.begin()`; nhiều module I2C dùng chung một cặp chân; module chưa có code mẫu được báo rõ trong hướng dẫn thay vì chặn sinh firmware.
- Sửa chat dự phòng: "nhiệt độ độ ẩm" không còn bị hiểu thành "ô đỗ".
- Kiểm tra 2026-12-17: `npm test` 95 pass, 0 fail (gồm 157 tổ hợp module × board × chế độ qua gate đầy đủ); lint 0 lỗi; typecheck và build đạt. Đã xem S-03 ở desktop, S-05 ở desktop và 375px với dữ liệu tạm.
- Chưa làm: gọi LLM thật sau khi gộp, biên dịch bằng `arduino-cli`, thử trên mạch thật. 27 module vẫn ở trạng thái `needs_review`.

### Đăng nhập Google, MSSV và báo cáo trùng (`FR-01`, `FR-21`, `FR-22`, `D-18`, `D-19`)

- `POST /api/auth/google` kiểm tra chữ ký RS256 bằng khóa công khai của Google, `aud`, `iss`, hạn dùng và email đã xác minh; không thêm thư viện. Test dùng cặp khóa riêng và có các ca giả mạo (`alg: none`, HS256, sai khóa, sửa nội dung, sai ứng dụng).
- Màn mới: `S-13` Khai báo MSSV, `S-14` Duyệt MSSV. Thêm bảng `notifications` vì chuông thông báo trước đây không có bảng để đọc.
- Kiểm tra 2026-12-17: `npm test` 107 pass, 0 fail; lint 0 lỗi; typecheck và build đạt. Đã đi trọn luồng đăng ký trùng → gửi ảnh → admin chuyển MSSV trên trình duyệt ở desktop và 375px với dữ liệu tạm.
- Chưa kiểm tra: đăng nhập bằng tài khoản Google thật (chưa có `GOOGLE_CLIENT_ID`), chính sách chặn ứng dụng ngoài của mail FPT, chạy trên PostgreSQL/Neon. Cần ít nhất một mail FPT thật để xác nhận mail có chứa MSSV (`D-19`).
