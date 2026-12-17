# Tài liệu Đặc tả Kỹ thuật Chi tiết (Technical Specification)
## Nền tảng Web AI Tư vấn & Tự động Sinh Hồ sơ Giải pháp Đồ án IOT102

- **Phiên bản:** 1.0 (Bàn giao triển khai cho Đội Phát triển)
- **Tài liệu gốc:** [SRS.md](./SRS.md) · [ba-brief.md](./ba-brief.md) · [decisions.md](./decisions.md)
- **Kiến trúc tham chiếu:** `Next.js / React (TypeScript)` · `Node.js / TypeScript REST API` · `PostgreSQL 15+ (JSONB)` · `LLM Structured JSON Output (Gemini / OpenAI + Mock Provider)`

---

## 1. Kiến trúc Phân tách Trách nhiệm (AI vs. Deterministic Hardware Rule Engine)

Nguyên tắc sống còn của hệ thống là **không bao giờ để LLM tự gán chân GPIO hoặc tự bịa linh kiện ngoài kho**. Quy trình xử lý được chia cứng thành 4 chặng độc lập:

| Chặng | Thành phần đảm nhiệm | Đầu vào | Xử lý cốt lõi | Đầu ra xác định |
|---|---|---|---|---|
| **Chặng 1: Tư vấn & Trích xuất Spec** | `Chat Service` + `LLM (Task 1)` | Tin nhắn Sinh viên + Đồ trường phát (`project_owned_items`) + Danh mục linh kiện `ACTIVE` | Hỏi gạn theo khung `Input → Điều kiện → Output`, ưu tiên đồ sẵn có, từ chối mềm đồ ngoài kho | JSON `SpecCard` chỉ chứa các `component_code` hợp lệ trong Kho |
| **Chặng 2: Kiểm định & Phân bổ Phần cứng** | `Backend Hardware Rule Engine` *(100% thuật toán code cứng, không gọi AI)* | `SpecCard` + Hồ sơ chân `pin_schema_json` từ PostgreSQL + Bản chân phiên bản trước (nếu Regenerate) | Kiểm tra WiFi (`BR-03`), chia chân I2C/SPI/ADC1/PWM/Digital (`BR-04`), kiểm dòng & nguồn phụ 5V (`BR-05`), tính BOM 2 nhóm (`BR-07`) | `locked_pin_mapping` + `bom_json` + `wiring_view_json` (hoặc lỗi `HTTP 422` kèm nút gợi ý sửa) |
| **Chặng 3: Sinh Code & Hướng dẫn** | `Generator Service` + `LLM (Task 2)` | `locked_pin_mapping` (chỉ đọc) + Danh sách chức năng trên `SpecCard` + Chế độ `OFFLINE/BLYNK/SUPABASE_WEB` | Sinh code `.ino` gắn đúng hằng số chân đã khóa, chú thích tiếng Việt và viết hướng dẫn cấu hình Mức 1 | Bản nháp `firmware_ino_code` + `remote_setup_guide_md` |
| **Chặng 4: Hậu kiểm & Đóng gói Snapshot** | `Output Gate Validator` + `Snapshot Repository` | Bản nháp code `.ino` + `locked_pin_mapping` | Quét khai báo chân trong code đối chiếu `100%` với `locked_pin_mapping` (`BR-06`), tự gọi sửa tối đa `2` lần nếu lệch | Bản ghi bất biến `project_version_snapshots` (`v1..v5`) |

---

## 2. Thiết kế Cơ sở Dữ liệu PostgreSQL (Data Dictionary & CRUD Matrix)

### 2.1 Chi tiết Cấu trúc 10 Bảng Dữ liệu

#### Bảng 1: `users` (Tài khoản Sinh viên & Quản trị viên)
| Cột | Kiểu dữ liệu | Bắt buộc | Ràng buộc / Mặc định / Ý nghĩa |
|---|---|---|---|
| `id` | `UUID` | Có | `PRIMARY KEY`, mặc định `gen_random_uuid()` |
| `email` | `VARCHAR(255)` | Có | `UNIQUE` (lưu chữ thường `LOWER(email)`), Index tìm kiếm đăng nhập |
| `password_hash` | `VARCHAR(255)` | Không | Lưu chuỗi băm `BCrypt (cost >= 10)`; `NULL` nếu chỉ dùng Google OAuth |
| `full_name` | `VARCHAR(120)` | Có | Tên hiển thị của người dùng |
| `role` | `VARCHAR(20)` | Có | `CHECK (role IN ('STUDENT', 'ADMIN'))`, mặc định `'STUDENT'` |
| `status` | `VARCHAR(20)` | Có | `CHECK (status IN ('ACTIVE', 'SUSPENDED'))`, mặc định `'ACTIVE'` |
| `suspended_reason` | `TEXT` | Không | Lý do khóa tài khoản (hiển thị khi trả `HTTP 403`) |
| `created_at` | `TIMESTAMPTZ` | Có | Mặc định `NOW()` (lưu UTC) |

Các bảng đi kèm (xem `backend/src/schema.sql`): `google_accounts` (`google_sub` `UNIQUE` gắn với `1` tài khoản), `student_identities` (MSSV `UNIQUE`, `BR-17`), `student_code_claims` và `student_claim_files` (báo cáo trùng và ảnh minh chứng, `BR-18`), `notifications` (thông báo trong ứng dụng). Tách bảng riêng để không phải sửa bảng `users` đang có dữ liệu.

#### Bảng 2: `system_quotas` (Cấu hình Hạn mức Miễn phí Toàn hệ thống — Singleton Row `id = 1`)
| Cột | Kiểu dữ liệu | Bắt buộc | Ràng buộc / Mặc định / Ý nghĩa |
|---|---|---|---|
| `id` | `SMALLINT` | Có | `PRIMARY KEY DEFAULT 1 CHECK (id = 1)` |
| `max_active_projects` | `INT` | Có | Mặc định `5`, `CHECK (max_active_projects BETWEEN 1 AND 50)` (`BR-16`) |
| `max_generations_per_project` | `INT` | Có | Mặc định `5`, `CHECK (max_generations_per_project BETWEEN 1 AND 20)` |
| `max_daily_chat_messages` | `INT` | Có | Mặc định `40`, `CHECK (max_daily_chat_messages BETWEEN 5 AND 500)` |
| `updated_by` | `UUID` | Không | ` FK -> users(id)` |
| `updated_at` | `TIMESTAMPTZ` | Có | Mặc định `NOW()` |

#### Bảng 3: `iot_components` (Kho Linh kiện Chuẩn IOT102)
| Cột | Kiểu dữ liệu | Bắt buộc | Ràng buộc / Mặc định / Ý nghĩa |
|---|---|---|---|
| `id` | `UUID` | Có | `PRIMARY KEY` |
| `component_code` | `VARCHAR(64)` | Có | `UNIQUE` (VD: `MCU_ESP32_DEVKIT_V1`, `SEN_DHT11`, `ACT_SERVO_SG90`) |
| `name_vi` | `VARCHAR(150)` | Có | Tên tiếng Việt hiển thị trên Spec Card & BOM |
| `category` | `VARCHAR(30)` | Có | `CHECK (category IN ('MCU', 'SENSOR', 'ACTUATOR', 'DISPLAY', 'COMMUNICATION', 'POWER_ACCESSORY'))` |
| `image_url` | `TEXT` | Không | Ảnh minh họa linh kiện hiển thị trên BOM & khối 2D |
| `operating_voltage` | `VARCHAR(20)` | Có | `CHECK (operating_voltage IN ('3.3V', '5V', '3.3V_5V', '5V_12V_EXT'))` |
| `logic_voltage_v` | `NUMERIC(3,1)` | Có | Điện áp mức logic tín hiệu (`3.3` hoặc `5.0`) |
| `peak_current_ma` | `INT` | Có | Dòng tiêu thụ đỉnh ước tính (`mA >= 0`); với MCU là dòng tối đa chân 5V cấp ra được (`350..400`) |
| `requires_external_power` | `BOOLEAN` | Có | Mặc định `FALSE`; `TRUE` cho Bơm nước, Quạt DC, Khóa chốt từ, Rơ-le đóng tải lớn |
| `has_builtin_wifi` | `BOOLEAN` | Có | Chỉ áp dụng cho `MCU` (`TRUE` với ESP8266/ESP32, `FALSE` với Uno R3) |
| `is_common_school_issued` | `BOOLEAN` | Có | Cờ đánh dấu linh kiện thường nằm trong bộ kit trường FPT phát |
| `reference_price_vnd` | `INT` | Có | Giá mua lẻ tham khảo số nguyên VND, `CHECK (reference_price_vnd >= 0)` |
| `purchase_url` | `TEXT` | Không | Link mua tham khảo (Shopee / cửa hàng linh kiện / shop riêng) |
| `arduino_libraries_json` | `JSONB` | Có | Mảng thư viện cần cài trong Arduino IDE (VD: `[{"name":"DHT sensor library","include":"DHT.h"}]`) |
| `pin_schema_json` | `JSONB` | Có | Sơ đồ chân của Board (nếu `MCU`) hoặc danh sách chân giao tiếp (nếu Module) — đặc tả tại Mục 3 |
| `status` | `VARCHAR(20)` | Có | `CHECK (status IN ('ACTIVE', 'ARCHIVED'))`, mặc định `'ACTIVE'` (`BR-11`) |
| `created_at` | `TIMESTAMPTZ` | Có | Mặc định `NOW()` |
| `updated_at` | `TIMESTAMPTZ` | Có | Mặc định `NOW()` |

#### Bảng 4: `topic_templates` (Danh mục Chủ đề Đồ án Mẫu IOT102)
| Cột | Kiểu dữ liệu | Bắt buộc | Ràng buộc / Mặc định / Ý nghĩa |
|---|---|---|---|
| `id` | `UUID` | Có | `PRIMARY KEY` |
| `topic_slug` | `VARCHAR(80)` | Có | `UNIQUE` (VD: `nha-thong-minh`, `bai-do-xe-thong-minh`, `sao-phoi-do-thong-minh`) |
| `title_vi` | `VARCHAR(150)` | Có | Tên chủ đề hiển thị cho Sinh viên |
| `description_vi` | `TEXT` | Có | Mô tả ngắn bối cảnh đề tài IOT102 |
| `default_school_kit_json` | `JSONB` | Có | Mảng gợi ý đồ trường thường phát: `[{"component_code":"MOD_RELAY_1CH","default_qty":1}]` |
| `suggested_functions_json` | `JSONB` | Có | Mảng chức năng mẫu để AI và giao diện gợi ý nhanh khi bắt đầu chat |
| `status` | `VARCHAR(20)` | Có | `CHECK (status IN ('ACTIVE', 'ARCHIVED'))`, mặc định `'ACTIVE'` |
| `created_at` | `TIMESTAMPTZ` | Có | Mặc định `NOW()` |

#### Bảng 5: `projects` (Hồ sơ Đồ án IOT102 của Sinh viên)
| Cột | Kiểu dữ liệu | Bắt buộc | Ràng buộc / Mặc định / Ý nghĩa |
|---|---|---|---|
| `id` | `UUID` | Có | `PRIMARY KEY` |
| `owner_user_id` | `UUID` | Có | `FK -> users(id)`, Index `(owner_user_id, status)` |
| `topic_template_id` | `UUID` | Không | `FK -> topic_templates(id)` (`NULL` nếu sinh viên tự gõ chủ đề riêng) |
| `project_title` | `VARCHAR(200)` | Có | Tên Project do Sinh viên đặt hoặc lấy từ chủ đề mẫu |
| `mcu_component_code` | `VARCHAR(64)` | Có | `FK -> iot_components(component_code)` — đúng `1` MCU chính (`BR-15`) |
| `connectivity_mode` | `VARCHAR(20)` | Có | `CHECK (connectivity_mode IN ('OFFLINE', 'BLYNK', 'SUPABASE_WEB'))`, mặc định `'OFFLINE'` |
| `status` | `VARCHAR(20)` | Có | `CHECK (status IN ('DRAFT', 'SPEC_LOCKED', 'GENERATED', 'EDITING', 'ARCHIVED'))` (`BR-10`) |
| `spec_card_json` | `JSONB` | Có | Trạng thái Bảng phương án chốt hiện tại (danh sách chức năng & module cần dùng) |
| `generation_count` | `INT` | Có | Số lần sinh Snapshot thành công, mặc định `0`, `CHECK (generation_count >= 0)` |
| `latest_version_no` | `INT` | Có | Số hiệu phiên bản Snapshot mới nhất (`0` khi chưa sinh) |
| `created_at` | `TIMESTAMPTZ` | Có | Mặc định `NOW()` |
| `updated_at` | `TIMESTAMPTZ` | Có | Mặc định `NOW()` |

#### Bảng 6: `project_owned_items` (Linh kiện Sẵn có / Đồ Trường phát của Nhóm)
| Cột | Kiểu dữ liệu | Bắt buộc | Ràng buộc / Mặc định / Ý nghĩa |
|---|---|---|---|
| `id` | `UUID` | Có | `PRIMARY KEY` |
| `project_id` | `UUID` | Có | `FK -> projects(id) ON DELETE CASCADE` |
| `component_code` | `VARCHAR(64)` | Có | `FK -> iot_components(component_code)` |
| `qty_owned` | `INT` | Có | `CHECK (qty_owned BETWEEN 0 AND 20)` (`BR-09`), `UNIQUE(project_id, component_code)` |

#### Bảng 7: `chat_messages` (Lịch sử Hội thoại Tư vấn theo Project)
| Cột | Kiểu dữ liệu | Bắt buộc | Ràng buộc / Mặc định / Ý nghĩa |
|---|---|---|---|
| `id` | `UUID` | Có | `PRIMARY KEY` |
| `project_id` | `UUID` | Có | `FK -> projects(id) ON DELETE CASCADE`, Index `(project_id, created_at)` |
| `user_id` | `UUID` | Có | `FK -> users(id)`, Index `(user_id, created_at)` phục vụ đếm Quota `40` lượt chat/ngày |
| `sender_role` | `VARCHAR(15)` | Có | `CHECK (sender_role IN ('USER', 'ASSISTANT', 'SYSTEM'))` |
| `content` | `TEXT` | Có | Nội dung tin nhắn hiển thị trên giao diện |
| `spec_delta_json` | `JSONB` | Không | Thay đổi áp dụng lên `SpecCard` ở lượt tin nhắn đó |
| `created_at` | `TIMESTAMPTZ` | Có | Mặc định `NOW()` |

#### Bảng 8: `project_version_snapshots` (Bản chụp Giải pháp Bất biến `v1..v5`)
| Cột | Kiểu dữ liệu | Bắt buộc | Ràng buộc / Mặc định / Ý nghĩa |
|---|---|---|---|
| `id` | `UUID` | Có | `PRIMARY KEY` |
| `project_id` | `UUID` | Có | `FK -> projects(id)`, `UNIQUE(project_id, version_number)` |
| `version_number` | `INT` | Có | `CHECK (version_number >= 1)` |
| `locked_spec_json` | `JSONB` | Có | Bản chụp `SpecCard` + `owned_items` tại thời điểm chốt (`BR-11`) |
| `bom_json` | `JSONB` | Có | Bảng BOM tách 2 nhóm (`reused_items`, `to_buy_items`, `total_additional_cost_vnd`) |
| `wiring_view_json` | `JSONB` | Có | Dữ liệu vẽ Sơ đồ nối dây 2D + Cảnh báo nguồn + Danh sách bước Checklist cắm dây |
| `firmware_ino_code` | `TEXT` | Có | Toàn bộ mã nguồn `.ino` đã vượt qua `Output Gate` |
| `remote_setup_guide_md` | `TEXT` | Có | Hướng dẫn cấu hình Blynk / Supabase Mức 1 (hoặc hướng dẫn chạy Offline) dạng Markdown |
| `diff_summary_json` | `JSONB` | Không | So sánh thay đổi BOM & dây nối so với `version_number - 1` (`NULL` ở `v1`) |
| `checklist_progress_json` | `JSONB` | Có | Map trạng thái tick hoàn thành từng bước cắm dây của Sinh viên (cột duy nhất được phép `UPDATE`) |
| `created_at` | `TIMESTAMPTZ` | Có | Mặc định `NOW()` (Cấm `DELETE` và cấm `UPDATE` các cột kỹ thuật) |

#### Bảng 9: `unmet_component_requests` (Log Nhu cầu Linh kiện / Tính năng Ngoài Kho)
| Cột | Kiểu dữ liệu | Bắt buộc | Ràng buộc / Mặc định / Ý nghĩa |
|---|---|---|---|
| `id` | `UUID` | Có | `PRIMARY KEY` |
| `project_id` | `UUID` | Có | `FK -> projects(id)` |
| `user_id` | `UUID` | Có | `FK -> users(id)` |
| `requested_keyword` | `VARCHAR(150)` | Có | Tên linh kiện/chức năng ngoài kho được AI trích xuất chuẩn hóa (VD: `camera ai nhan dien bien so`) |
| `user_message_excerpt` | `TEXT` | Có | Câu gốc của Sinh viên (tối đa `500` ký tự) |
| `suggested_alternative` | `VARCHAR(150)` | Không | Phương án thay thế trong Kho mà AI đã gợi ý |
| `resolution_status` | `VARCHAR(25)` | Có | `CHECK (resolution_status IN ('OPEN', 'ADDED_TO_CATALOG', 'WONT_SUPPORT'))`, mặc định `'OPEN'` |
| `created_at` | `TIMESTAMPTZ` | Có | Mặc định `NOW()` |

#### Bảng 10: `audit_logs` (Nhật ký Thao tác Quản trị & Truy vết Gọi LLM — Append-Only)
| Cột | Kiểu dữ liệu | Bắt buộc | Ràng buộc / Mặc định / Ý nghĩa |
|---|---|---|---|
| `id` | `UUID` | Có | `PRIMARY KEY` |
| `actor_user_id` | `UUID` | Không | `FK -> users(id)` |
| `actor_role` | `VARCHAR(20)` | Có | `'STUDENT'`, `'ADMIN'`, hoặc `'SYSTEM'` |
| `event_type` | `VARCHAR(50)` | Có | VD: `COMPONENT_CREATED`, `COMPONENT_ARCHIVED`, `QUOTA_UPDATED`, `LLM_CHAT_CALL`, `LLM_GENERATE_CALL` |
| `target_entity` | `VARCHAR(40)` | Có | Tên bảng bị tác động |
| `target_id` | `VARCHAR(80)` | Có | Khóa định danh của bản ghi bị tác động |
| `metadata_json` | `JSONB` | Có | Lưu giá trị `old -> new` (với Admin) hoặc `{model, prompt_tokens, completion_tokens, latency_ms, repair_attempts, status}` (với LLM) |
| `created_at` | `TIMESTAMPTZ` | Có | Mặc định `NOW()` (Cấm `UPDATE` / `DELETE`) |

### 2.2 Ma trận CRUD (Use Cases ↔ Bảng Dữ liệu)

| Bảng dữ liệu | UC-01 | UC-02 | UC-03 | UC-04 | UC-05 | UC-06 | UC-07 | UC-08 |
|---|---|---|---|---|---|---|---|---|
| `users` | C, R, U | R | R | R | R | R | R | R |
| `system_quotas` | R | R | R | R | R | — | R, U | — |
| `iot_components` | — | R | R | R | R | C, R, U | R | R |
| `topic_templates` | — | R | R | — | — | — | C, R, U | R |
| `projects` | R, U | C, R | R, U | R, U | R, U | R | — | R |
| `project_owned_items` | — | C, R, U | R | R | R, U | — | — | — |
| `chat_messages` | — | — | C, R | R | C, R | — | — | — |
| `project_version_snapshots` | R | — | — | C, R, U* | C, R | — | — | R |
| `unmet_component_requests` | — | — | C | — | — | — | — | R, U |
| `audit_logs` | C | — | C | C | C | C | C | R, C |

*(Ghi chú `U*` trên `project_version_snapshots`: chỉ cho phép cập nhật duy nhất cột `checklist_progress_json` khi Sinh viên đánh dấu hoàn thành bước cắm dây).*

---

## 3. Chuẩn Dữ liệu Kho Linh kiện IOT102 & Bản đồ Chân 3 Board Trường phát

### 3.1 Quy tắc Vật lý Chân Pin của 3 Mạch Vi điều khiển Chuẩn (`category = 'MCU'`)

Đội Backend **bắt buộc** nạp chính xác bảng đặc tính vật lý dưới đây vào `pin_schema_json` của 3 dòng mạch để Rule Engine không bao giờ sinh sơ đồ lỗi phần cứng:

| Thông số vật lý | `MCU_ARDUINO_UNO_R3` | `MCU_ESP8266_NODEMCU` | `MCU_ESP32_DEVKIT_V1` |
|---|---|---|---|
| **WiFi tích hợp (`has_builtin_wifi`)** | `false` (Chặn Blynk/Supabase) | `true` (WiFi 2.4 GHz) | `true` (WiFi 2.4 GHz + BLE) |
| **Điện áp Logic GPIO** | `5.0V` | `3.3V` | `3.3V` |
| **Ngưỡng dòng tổng an toàn từ Board** | `400 mA` | `350 mA` | `400 mA` |
| **Bus I2C mặc định (`SDA / SCL`)** | `A4` (`SDA`), `A5` (`SCL`) *(trùng vật lý chân SDA/SCL riêng)* | `D2 / GPIO4` (`SDA`), `D1 / GPIO5` (`SCL`) | `GPIO21` (`SDA`), `GPIO22` (`SCL`) |
| **Bus SPI mặc định (`MOSI / MISO / SCK`)** | `D11` / `D12` / `D13` | `D7 (GPIO13)` / `D6 (GPIO12)` / `D5 (GPIO14)` | `GPIO23` / `GPIO19` / `GPIO18` (VSPI) |
| **Chân Analog Input hợp lệ** | `A0, A1, A2, A3` (`A4, A5` chỉ dùng Analog khi không có module I2C) | Duy nhất **`A0`** (`1` chân, dải `0..3.3V`) | **Chỉ dùng nhóm ADC1:** `GPIO32, GPIO33, GPIO34, GPIO35, GPIO36, GPIO39` *(Cấm dùng chân ADC2 cho Analog khi bật WiFi vì xung đột driver WiFi ESP32)* |
| **Chân PWM Output hợp lệ (Servo/LED/Tốc độ)** | `D3, D5, D6, D9, D10, D11` | `D1, D2, D5, D6, D7` *(ưu tiên khi chưa bị I2C/SPI chiếm)* | `GPIO4, 13, 14, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33` |
| **Chân Digital I/O an toàn ưu tiên** | `D2, D4, D7, D8, D12` (+ các chân PWM/Analog còn trống) | `D1 (GPIO5), D2 (GPIO4), D5 (GPIO14), D6 (GPIO12), D7 (GPIO13)` (+ `D3/GPIO0, D4/GPIO2, D8/GPIO15` làm dự phòng có kiểm điều kiện boot) | `GPIO4, 13, 14, 16, 17, 25, 26, 27, 32, 33` (+ `GPIO18, 19, 23` khi không dùng SPI) |
| **Chân Input-Only (Cấm gán Output)** | *(Không có)* | *(Không có — nhưng `A0` chỉ đọc Analog)* | **`GPIO34, GPIO35, GPIO36 (VP), GPIO39 (VN)`** *(Không có điện trở kéo lên nội bộ, tuyệt đối cấm gắn LED/Relay/Servo/Trigger)* |
| **Chân CẤM sử dụng trong Rule Engine** | `D0 (RX), D1 (TX)` *(giữ cho nạp code USB & Serial Monitor)* | `GPIO6..GPIO11` *(SPI Flash)*, `TX/GPIO1, RX/GPIO3` | `GPIO6..GPIO11` *(SPI Flash)*, `GPIO1 (TX0), GPIO3 (RX0)`, `GPIO12` *(chân strapping điện áp flash)* |

#### Mẫu cấu trúc `pin_schema_json` cho bản ghi `MCU`:
```json
{
  "board_family": "ESP32",
  "power_rails": ["5V", "3V3", "GND"],
  "i2c_default": { "sda": "GPIO21", "scl": "GPIO22" },
  "spi_default": { "mosi": "GPIO23", "miso": "GPIO19", "sck": "GPIO18" },
  "uart_aux": [{ "uart_id": 2, "rx": "GPIO16", "tx": "GPIO17" }],
  "pins": [
    { "pin_id": "GPIO4",  "label": "D4 / GPIO4",   "caps": ["DIGITAL_IN", "DIGITAL_OUT", "PWM", "ONEWIRE"], "boot_sensitive": false },
    { "pin_id": "GPIO32", "label": "D32 / GPIO32", "caps": ["DIGITAL_IN", "DIGITAL_OUT", "PWM", "ADC"],     "boot_sensitive": false },
    { "pin_id": "GPIO34", "label": "D34 / GPIO34", "caps": ["DIGITAL_IN", "ADC"],                           "boot_sensitive": false }
  ],
  "forbidden_pins": ["GPIO1", "GPIO3", "GPIO6", "GPIO7", "GPIO8", "GPIO9", "GPIO10", "GPIO11", "GPIO12"]
}
```

### 3.2 Mẫu cấu trúc `pin_schema_json` cho Module Ngoại vi & Danh mục 18 Linh kiện Hạt nhân (Seed Data)

#### Mẫu `pin_schema_json` của Module Cảm biến / Chấp hành:
```json
{
  "interface_type": "I2C",
  "i2c_address": "0x27",
  "module_terminals": [
    { "terminal": "VCC", "connects_to": "POWER_5V", "required": true },
    { "terminal": "GND", "connects_to": "GND",      "required": true },
    { "terminal": "SDA", "connects_to": "I2C_SDA",  "required": true },
    { "terminal": "SCL", "connects_to": "I2C_SCL",  "required": true }
  ],
  "wiring_note_vi": "Nếu màn hình sáng đèn nền nhưng không thấy chữ, dùng tua-vít xoay biến trở màu xanh mặt sau module."
}
```

#### Danh mục 18 Linh kiện Hạt nhân Đội Backend cần Seed sẵn cho môn IOT102:
| Mã `component_code` | Tên tiếng Việt | Nhóm | Giao tiếp chân tín hiệu | Dòng đỉnh (`mA`) | Cần nguồn ngoài | Thường trường phát |
|---|---|---|---|---|---|---|
| `SEN_DHT11` | Cảm biến nhiệt độ & độ ẩm DHT11 | `SENSOR` | `1 x ONEWIRE / DIGITAL_IN` | `5` | `false` | `true` |
| `SEN_DHT22` | Cảm biến nhiệt độ & độ ẩm DHT22 | `SENSOR` | `1 x ONEWIRE / DIGITAL_IN` | `5` | `false` | `false` |
| `SEN_MQ2` | Cảm biến khí gas & khói MQ-2 | `SENSOR` | `1 x ADC` (hoặc `DIGITAL_IN` chân `D0` khi hết chân ADC) | `150` | `false` | `false` |
| `SEN_FLAME` | Cảm biến phát hiện lửa (Flame) | `SENSOR` | `1 x DIGITAL_IN` | `15` | `false` | `false` |
| `SEN_PIR_HCSR501` | Cảm biến chuyển động thân nhiệt PIR | `SENSOR` | `1 x DIGITAL_IN` | `10` | `false` | `true` |
| `SEN_HCSR04` | Cảm biến khoảng cách siêu âm HC-SR04 | `SENSOR` | `1 x DIGITAL_OUT (TRIG)` + `1 x DIGITAL_IN (ECHO)` | `15` | `false` | `true` |
| `SEN_IR_OBSTACLE` | Cảm biến vật cản hồng ngoại IR | `SENSOR` | `1 x DIGITAL_IN` | `20` | `false` | `true` |
| `SEN_RAIN` | Cảm biến mưa | `SENSOR` | `1 x DIGITAL_IN` (hoặc `ADC`) | `15` | `false` | `false` |
| `SEN_SOIL_MOISTURE` | Cảm biến độ ẩm đất | `SENSOR` | `1 x ADC` | `20` | `false` | `false` |
| `SEN_LDR_LIGHT` | Cảm biến quang trở ánh sáng LDR | `SENSOR` | `1 x DIGITAL_IN` (hoặc `ADC`) | `10` | `false` | `true` |
| `COM_RFID_RC522` | Module đọc thẻ từ RFID RC522 (3.3V) | `COMMUNICATION` | `SPI (MOSI, MISO, SCK)` + `1 x DIGITAL_OUT (SDA/CS)` + `1 x DIGITAL_OUT (RST)` *(Bắt buộc cấp `3.3V`, cấm cắm `5V`)* | `30` | `false` | `true` |
| `SEN_FINGERPRINT_AS608` | Cảm biến vân tay quang học AS608 | `SENSOR` | `UART_AUX (TX, RX)` | `120` | `false` | `false` |
| `SEN_KEYPAD_4X4` | Bàn phím ma trận 4x4 | `SENSOR` | `4 x DIGITAL_OUT (Rows)` + `4 x DIGITAL_IN (Cols)` *(8 chân)* | `10` | `false` | `true` |
| `ACT_LED_MODULE` | Đèn LED đơn / Module LED | `ACTUATOR` | `1 x DIGITAL_OUT` (hoặc `PWM`) | `20` | `false` | `true` |
| `ACT_BUZZER_ACTIVE` | Còi báo động Buzzer 5V/3.3V | `ACTUATOR` | `1 x DIGITAL_OUT` | `30` | `false` | `true` |
| `ACT_SERVO_SG90` | Động cơ góc Servo SG90 | `ACTUATOR` | `1 x PWM` | `250` | `false` *(>=2 cái tính `true`)* | `true` |
| `ACT_RELAY_1CH` | Module Rơ-le 1 kênh 5V (kích đóng tải) | `ACTUATOR` | `1 x DIGITAL_OUT` | `75` | `true` *(khi đóng Bơm/Quạt/Khóa)* | `true` |
| `ACT_PUMP_MINI_5V` | Máy bơm nước chìm mini DC 5V *(đấu qua Rơ-le)* | `ACTUATOR` | Đấu qua tiếp điểm `COM/NO` của `ACT_RELAY_1CH` | `500` | `true` | `false` |
| `ACT_FAN_DC_5V` | Quạt mini DC 5V *(đấu qua Rơ-le)* | `ACTUATOR` | Đấu qua tiếp điểm `COM/NO` của `ACT_RELAY_1CH` | `350` | `true` | `true` |
| `DSP_LCD_1602_I2C` | Màn hình LCD 1602 kèm module I2C (`0x27`) | `DISPLAY` | `I2C (SDA, SCL)` | `80` | `false` | `true` |
| `PWR_EXT_5V_2A` | Nguồn phụ Adapter/Pin 5V-2A + Breadboard Power | `POWER_ACCESSORY` | Cấp nhánh `EXT_5V` cho tải nặng và nối chung `GND` với Board | `0` | `false` | `false` |

---

## 4. Đặc tả Thuật toán Backend Hardware Rule Engine (`UC-04`, `UC-05`)

Khi nhận yêu cầu kiểm định & khóa Spec Card (`POST /api/v1/projects/:id/lock-and-generate`), Backend thực thi tuần tự 4 bước thuật toán xác định sau:

### Bước 1: Kiểm tra Tương thích Kết nối Mạng (`BR-03`)
- Nếu `project.connectivity_mode IN ('BLYNK', 'SUPABASE_WEB')` và `mcu.has_builtin_wifi == false`:
  - Dừng ngay lập tức, trả `HTTP 422 Unprocessable Entity` với mã lỗi `ERR_WIFI_UNSUPPORTED_ON_MCU` kèm mảng `resolution_options`:
    1. `{"action": "SWITCH_MCU", "target_mcu": "MCU_ESP32_DEVKIT_V1", "label_vi": "Đổi sang mạch ESP32 DevKit (có WiFi + nhiều chân GPIO)"}`
    2. `{"action": "SWITCH_MCU", "target_mcu": "MCU_ESP8266_NODEMCU", "label_vi": "Đổi sang mạch ESP8266 NodeMCU (có WiFi, phù hợp mạch ít chân)"}`
    3. `{"action": "SWITCH_CONNECTIVITY", "target_mode": "OFFLINE", "label_vi": "Giữ mạch Arduino Uno R3 trường phát và chạy chế độ Offline tại chỗ"}`

### Bước 2: Phân bổ Chân Tín hiệu theo Thứ tự Ưu tiên Ràng buộc Cao trước (`BR-04`)
Để tránh hiện tượng chân đa năng bị chiếm mất bởi LED đơn làm thiếu chân cho I2C/SPI/ADC, thuật toán sắp xếp các yêu cầu chân của toàn bộ linh kiện theo đúng thứ tự ưu tiên giảm dần:
1. **Ưu tiên 1 — Giao tiếp `I2C` (`SDA, SCL`):** Khóa cặp chân `i2c_default` của Board. Kiểm tra không có `2` thiết bị I2C trùng cùng địa chỉ `i2c_address` (nếu trùng `2` màn hình cùng `0x27` mà không khai báo đổi jumper địa chỉ → báo lỗi hoặc nhắc hàn jumper `A0/A1/A2` sang `0x26`).
2. **Ưu tiên 2 — Giao tiếp `SPI` (`MOSI, MISO, SCK + CS riêng`):** Khóa bộ 3 chân `spi_default` dùng chung; cấp cho mỗi thiết bị SPI `1` chân `DIGITAL_OUT` riêng làm `CS` (và `1` chân `RST` nếu module yêu cầu).
3. **Ưu tiên 3 — Giao tiếp `UART_AUX` (như cảm biến vân tay AS608):** Gán vào cặp `uart_aux` phần cứng trên ESP32 (`GPIO16/17`) hoặc cặp chân hỗ trợ `SoftwareSerial` trên Uno R3 / ESP8266.
4. **Ưu tiên 4 — Chân `ADC` (Analog Input):** Gán từ tập chân có cờ `ADC` còn trống (trên ESP32 chỉ lấy từ nhóm `ADC1`). *Cơ chế Fallback thông minh:* Với các module có cả 2 chân `A0` và `D0` (như `SEN_MQ2`, `SEN_RAIN`, `SEN_LDR_LIGHT`), trên `ESP8266` (chỉ có 1 chân `A0`) nếu chân `A0` đã bị chiếm và chức năng chỉ cần phát hiện vượt ngưỡng bật/tắt, Rule Engine tự động chuyển module thứ 2 sang dùng chân `D0 (DIGITAL_IN)` kèm ghi chú xoay biến trở ngưỡng trên module.
5. **Ưu tiên 5 — Chân `PWM` (Servo SG90, điều tốc, dimmer):** Gán từ tập chân có cờ `PWM` và không nằm trong tập `Input-Only`.
6. **Ưu tiên 6 — Chân `ONEWIRE` & `DIGITAL_OUT`:** Gán từ tập chân có cờ `DIGITAL_OUT` (ưu tiên chân `boot_sensitive = false` trước).
7. **Ưu tiên 7 — Chân `DIGITAL_IN`:** Gán vào các chân `DIGITAL_IN` còn lại (trên ESP32 ưu tiên tận dụng các chân Input-only `GPIO 34, 35, 36, 39` cho cảm biến Digital Input để tiết kiệm chân Output!).
- **Quy tắc Giữ Ổn định Chân khi Tái sinh (`Pin Affinity` cho `UC-05`):** Nếu Project đã có phiên bản `v(N-1)`, với các linh kiện vẫn giữ nguyên ở bản `vN` trên cùng dòng MCU, thuật toán thử giữ nguyên chân cũ của chúng trước khi cấp chân mới cho linh kiện vừa thêm vào.
- Nếu ở bất kỳ bước nào tập chân hợp lệ bị rỗng → trả `HTTP 422` mã `ERR_INSUFFICIENT_PINS`, nêu rõ thiếu bao nhiêu chân loại gì và gợi ý đổi lên `MCU_ESP32_DEVKIT_V1` hoặc bỏ bớt module.

### Bước 3: Tự động Ghép Rơ-le Trung gian, Kiểm tra Dòng Tải & Nguồn Phụ 5V (`BR-05`)
1. **Tự chèn Rơ-le cho tải động lực trực tiếp:** Nếu trong Spec Card có thiết bị tải động lực không có chân điều khiển logic trực tiếp (`ACT_PUMP_MINI_5V`, `ACT_FAN_DC_5V`, chốt khóa điện) mà số lượng `ACT_RELAY_1CH` hiện tại chưa đủ cho mỗi tải 1 kênh rơ-le → Rule Engine tự động cộng bù số kênh `ACT_RELAY_1CH` còn thiếu trước khi chia chân.
2. **Đánh giá ngưỡng nguồn:** Tính `total_board_rail_ma = SUM(peak_current_ma)` của các module lấy điện trực tiếp từ chân `5V / 3V3` của Board, cộng kiểm tra điều kiện:
   - Có bất kỳ linh kiện nào `requires_external_power == true`, HOẶC
   - Tổng số lượng `ACT_SERVO_SG90 >= 2`, HOẶC
   - `total_board_rail_ma > mcu.peak_current_ma` (`350..400 mA`).
3. Nếu thỏa 1 trong 3 điều kiện trên:
   - Khởi tạo cảnh báo mức `HIGH` trong `wiring_view_json.power_warnings`: *"CẢNH BÁO NGUỒN: Tuyệt đối KHÔNG lấy nguồn trực tiếp từ chân 5V của mạch vi điều khiển cho Bơm/Quạt/nhiều Servo vì sẽ làm sụt áp reset mạch hoặc cháy chip ổn áp. Hãy cấp nguồn từ Nguồn phụ 5V-2A ngoài và BẮT BUỘC nối chung dây âm (GND) của Nguồn phụ với chân GND của mạch vi điều khiển."*
   - Chuyển nhánh cấp nguồn dương của các tải nặng trên sơ đồ nối dây sang rail `EXT_5V` và tự động thêm `1 x PWR_EXT_5V_2A` vào danh sách linh kiện cần có nếu chưa tồn tại.
4. **Cảnh báo Điện áp riêng cho RFID RC522:** Nếu có `COM_RFID_RC522`, tự gắn cảnh báo đỏ trên dòng đấu nối của nó: *"Chân 3.3V của RFID RC522 BẮT BUỘC cắm vào chân 3.3V (cấm cắm 5V gây cháy chip RC522)"*.

### Bước 4: Tính Toán BOM 2 Nhóm & Báo cáo So sánh Thay đổi `diff_summary_json` (`BR-07`)
- Áp dụng đúng công thức số nguyên VND của `BR-07` cho từng linh kiện cần dùng (bao gồm cả MCU chính, các module cảm biến/chấp hành và `ACT_RELAY_1CH` / `PWR_EXT_5V_2A` nếu được Rule Engine chèn tự động).
- Nếu `version_number > 1`, đối chiếu Snapshot `vN` với `v(N-1)` để sinh `diff_summary_json`:
  - `added_components[]`: Linh kiện mới thêm vào mạch và số lượng cần mua thêm.
  - `removed_components[]`: Linh kiện đã loại bỏ khỏi mạch.
  - `wires_unchanged_count`: Số dây giữ nguyên không cần rút ra.
  - `wires_to_remove[]` và `wires_to_add[]`: Danh sách chính xác từng sợi dây cần rút ra / cắm thêm.

---

## 5. Hợp đồng Tích hợp LLM (Structured Output) & Bộ Hậu kiểm Output Gate

### 5.1 Tác vụ LLM 1: Hội thoại Dẫn dắt & Cập nhật `SpecCard` (`UC-03`)

- **Ngữ cảnh Backend truyền vào System Prompt:**
  1. Chủ đề Project + Mạch MCU hiện tại + Danh sách `project_owned_items` (đồ trường đã phát).
  2. Danh sách rút gọn các linh kiện đang `ACTIVE` trong Kho (`[{component_code, name_vi, category, summary}]`).
  3. Trạng thái `spec_card_json` hiện tại.
  4. Luật bắt buộc cho LLM: Chỉ được điền `component_code` có trong danh sách `ACTIVE`; ưu tiên tận dụng linh kiện nằm trong `project_owned_items`; nếu sinh viên đòi linh kiện ngoài danh sách `ACTIVE`, phải đưa vào mảng `unmet_requests` và gợi ý phương án thay thế trong `assistant_reply_vi`.

- **JSON Schema đầu ra bắt buộc của LLM (Task 1):**
```json
{
  "assistant_reply_vi": "Nhóm bạn đã có sẵn mạch ESP32 và Thẻ từ RFID RC522 trường phát nên mình đề xuất dùng luôn thẻ từ để mở cửa bằng Servo SG90 cho tiết kiệm nhé. Về chức năng chống cháy, bạn muốn báo động bằng Còi tại chỗ hay gửi cảnh báo lên điện thoại qua Blynk?",
  "updated_spec_card": {
    "mcu_component_code": "MCU_ESP32_DEVKIT_V1",
    "connectivity_mode": "BLYNK",
    "functions": [
      {
        "func_id": "FN-01",
        "title_vi": "Mở cửa bằng thẻ từ RFID",
        "enabled": true,
        "input_component_codes": ["COM_RFID_RC522"],
        "condition_vi": "Quẹt thẻ có mã UID hợp lệ đã đăng ký",
        "output_component_codes": ["ACT_SERVO_SG90", "ACT_BUZZER_ACTIVE"],
        "remote_sync": "Ghi trạng thái mở cửa lên Virtual Pin V1"
      },
      {
        "func_id": "FN-02",
        "title_vi": "Phát hiện khói/khí gas báo cháy",
        "enabled": true,
        "input_component_codes": ["SEN_MQ2"],
        "condition_vi": "Nồng độ khói vượt ngưỡng cài đặt (ví dụ > 1800 trên ADC 12-bit ESP32)",
        "output_component_codes": ["ACT_BUZZER_ACTIVE"],
        "remote_sync": "Gửi cảnh báo sự kiện cháy lên Blynk V2"
      }
    ],
    "required_components_tally": [
      { "component_code": "MCU_ESP32_DEVKIT_V1", "qty_required": 1 },
      { "component_code": "COM_RFID_RC522",      "qty_required": 1 },
      { "component_code": "SEN_MQ2",             "qty_required": 1 },
      { "component_code": "ACT_SERVO_SG90",      "qty_required": 1 },
      { "component_code": "ACT_BUZZER_ACTIVE",   "qty_required": 1 }
    ]
  },
  "unmet_requests": []
}
```

### 5.2 Tác vụ LLM 2: Sinh Code `.ino` & Hướng dẫn Điều khiển Từ xa Mức 1 (`UC-04`)

- **Đầu vào cố định Backend truyền cho LLM:**
  - `mcu_component_code` + `connectivity_mode`
  - `locked_pin_constants`: Mảng hằng số C++ đã được Rule Engine khóa cứng, ví dụ:
    `[{"macro_name": "PIN_MQ2_AO", "pin_number_in_code": "34", "board_label": "GPIO34", "component_code": "SEN_MQ2"}]`
  - Danh sách thư viện chuẩn lấy từ `arduino_libraries_json` của các linh kiện trong mạch.
  - Danh sách các hàm logic chức năng `functions[]`.
- **Yêu cầu cốt lõi trong Prompt sinh code `.ino`:**
  1. Mở đầu file bằng đúng khối `#define` các chân có trong `locked_pin_constants`, tuyệt đối không đổi số chân và không dùng số chân trần (magic number) bên trong `setup()` / `loop()`.
  2. Không dùng `delay()` dài làm treo vòng lặp đọc cảm biến hoặc mất kết nối Blynk/WiFi (sử dụng `millis()` hoặc `BlynkTimer`).
  3. Viết chú thích tiếng Việt dễ hiểu trên từng khối chức năng để sinh viên đọc hiểu được luồng chạy.
  4. Với `remote_setup_guide_md`:
     - Nếu `BLYNK`: Liệt kê rõ các bước cài thư viện `Blynk`, tạo Template trên `blynk.cloud`, bảng ánh xạ từng **Virtual Pin (`V0, V1...`) — Kiểu dữ liệu — Đơn vị — Widget trên điện thoại**, và chỗ điền `BLYNK_TEMPLATE_ID`, `BLYNK_AUTH_TOKEN`, `WIFI_SSID`, `WIFI_PASS` trong code.
     - Nếu `SUPABASE_WEB`: Cung cấp câu lệnh `CREATE TABLE iot_telemetry (...)` & `iot_commands (...)` chạy trong SQL Editor của Supabase, cách lấy `SUPABASE_URL` và `SUPABASE_ANON_KEY` điền vào code ESP, cùng cấu trúc REST endpoint để ứng dụng web bất kỳ đọc/ghi dữ liệu điều khiển mạch *(Mức 1 — không sinh full project Frontend Web ở v1.0)*.

### 5.3 Thuật toán Hậu kiểm Output Gate (`BR-06`)

Trước khi lưu Snapshot, Backend chạy hàm kiểm định xác định `validateGeneratedFirmware(inoCode, lockedPinConstants, connectivityMode)`:
1. **Kiểm tra khớp `100%` bảng hằng số chân:** Mọi phần tử `{macro_name, pin_number_in_code}` trong `locked_pin_constants` phải xuất hiện dưới dạng `#define <macro_name> <pin_number_in_code>` hoặc `const int <macro_name> = <pin_number_in_code>;` trong `inoCode`.
2. **Chặn gán chân chui (Rogue Pin Check):** Quét bằng biểu thức chính quy các lệnh `pinMode(...)`, `digitalWrite(...)`, `digitalRead(...)`, `analogRead(...)`, `.attach(...)`, `DHT ...(pin, ...)`; đối số chân truyền vào phải nằm trong tập `macro_name` hoặc tập `pin_number_in_code` đã cấp — nếu phát hiện số chân vật lý lạ → đánh trượt (`FAIL`).
3. **Kiểm tra cấu trúc tối thiểu Arduino:** Code phải có đủ hàm `void setup()` và `void loop()`, không còn chuỗi giữ chỗ kiểu `TODO` ngoài 4 hằng cấu hình WiFi/Token ở đầu file.
4. **Kiểm tra khớp biến mạng:** Nếu chế độ `BLYNK`, mọi Virtual Pin `V0..Vn` nhắc trong code phải xuất hiện trong bảng hướng dẫn `remote_setup_guide_md`.
- **Cơ chế Tự sửa có giới hạn (Bounded Repair):** Nếu `FAIL`, hệ thống gửi danh sách lỗi cụ thể lại cho LLM để sửa (tối đa `2` lần retry). Quá `2` lần vẫn `FAIL` → hủy lưu Snapshot, ghi `audit_logs`, trả `HTTP 502` và **không tăng `generation_count`**.

---

## 6. Quy chuẩn JSON Render "Sơ đồ Nối dây 2D" & "Checklist Cắm dây" cho Đội Frontend

Đội Frontend **không cần tự tính toán điện tử**; Backend trả về đối tượng `wiring_view_json` đã chuẩn hóa toàn bộ khối, màu dây, cảnh báo nguồn và thứ tự bước cắm dây an toàn:

### 6.1 Bảng Quy ước Mã Màu Dây Điện tử Chuẩn
| Loại đường dây (`wire_role`) | Tên màu hiển thị | Mã màu Hex | Quy tắc áp dụng |
|---|---|---|---|
| `POWER_5V` / `EXT_5V` | Đỏ | `#DC2626` | Dây nguồn dương `5V` (nét liền cho 5V từ Board, nét đôi/đậm có nhãn `5V Nguồn phụ` cho nguồn ngoài) |
| `POWER_3V3` | Cam | `#EA580C` | Dây nguồn dương `3.3V` (tách màu riêng với 5V để chống cắm nhầm cháy module 3.3V như RFID RC522) |
| `GND` | Đen | `#171717` | Toàn bộ dây nối đất `GND` (bao gồm dây nối chung `GND` giữa Nguồn phụ và Board) |
| `I2C_SDA` | Xanh dương | `#2563EB` | Đường dữ liệu bus I2C `SDA` |
| `I2C_SCL` | Vàng | `#CA8A04` | Đường xung nhịp bus I2C `SCL` |
| `SIGNAL_GPIO` | Xanh lá / Tím / Ngọc / Hồng | `#16A34A`, `#9333EA`, `#0891B2`, `#DB2777` | Xoay vòng bảng màu tương phản cao cho từng dây tín hiệu GPIO/ADC/PWM để mắt người dễ dò theo đường dây |

### 6.2 Mẫu Payload `wiring_view_json` Bàn giao cho Frontend
```json
{
  "layout_mode": "HUB_AND_SPOKE_2D",
  "power_warnings": [
    {
      "severity": "HIGH",
      "title_vi": "Bắt buộc dùng Nguồn phụ 5V ngoài & Nối chung GND",
      "message_vi": "Mạch có Máy bơm nước 5V qua Rơ-le. Không lấy điện cho bơm từ chân 5V của ESP32; hãy cấp từ Nguồn phụ 5V-2A và nối chung dây GND với ESP32."
    }
  ],
  "board_node": {
    "node_id": "NODE_MCU",
    "component_code": "MCU_ESP32_DEVKIT_V1",
    "title_vi": "Mạch chính: ESP32 DevKit V1",
    "active_pins_left": ["3V3", "GND", "GPIO34", "GPIO32"],
    "active_pins_right": ["5V", "GND", "GPIO22", "GPIO21", "GPIO18", "GPIO4"]
  },
  "module_nodes": [
    {
      "node_id": "NODE_MOD_1",
      "component_code": "SEN_DHT11",
      "instance_label_vi": "Cảm biến nhiệt ẩm DHT11",
      "terminals": ["VCC", "DATA", "GND"]
    },
    {
      "node_id": "NODE_MOD_2",
      "component_code": "DSP_LCD_1602_I2C",
      "instance_label_vi": "Màn hình LCD 1602 I2C (0x27)",
      "terminals": ["VCC", "GND", "SDA", "SCL"]
    }
  ],
  "wires": [
    {
      "wire_id": "W-01",
      "from_node": "NODE_MOD_1",
      "from_terminal": "GND",
      "to_node": "NODE_MCU",
      "to_terminal": "GND",
      "wire_role": "GND",
      "color_hex": "#171717",
      "color_name_vi": "Đen"
    },
    {
      "wire_id": "W-02",
      "from_node": "NODE_MOD_1",
      "from_terminal": "VCC",
      "to_node": "NODE_MCU",
      "to_terminal": "3V3",
      "wire_role": "POWER_3V3",
      "color_hex": "#EA580C",
      "color_name_vi": "Cam"
    },
    {
      "wire_id": "W-03",
      "from_node": "NODE_MOD_1",
      "from_terminal": "DATA",
      "to_node": "NODE_MCU",
      "to_terminal": "GPIO4",
      "wire_role": "SIGNAL_GPIO",
      "color_hex": "#16A34A",
      "color_name_vi": "Xanh lá"
    }
  ],
  "step_by_step_checklist": [
    {
      "step_id": "STEP-01",
      "phase_vi": "Bước 1: Nối đất chung (GND) — Rút cáp USB khỏi máy tính trước khi cắm",
      "wire_id": "W-01",
      "instruction_vi": "Dùng dây màu Đen nối chân GND của Cảm biến DHT11 vào hàng GND trên Breadboard / chân GND của ESP32."
    },
    {
      "step_id": "STEP-02",
      "phase_vi": "Bước 2: Cấp nguồn cho Module",
      "wire_id": "W-02",
      "instruction_vi": "Dùng dây màu Cam nối chân VCC của Cảm biến DHT11 vào chân 3V3 của ESP32."
    },
    {
      "step_id": "STEP-03",
      "phase_vi": "Bước 3: Đấu dây tín hiệu GPIO",
      "wire_id": "W-03",
      "instruction_vi": "Dùng dây màu Xanh lá nối chân DATA của Cảm biến DHT11 vào chân GPIO4 (ký hiệu D4) trên ESP32."
    }
  ]
}
```
> **Yêu cầu tương tác UI cho Frontend trên Tab Sơ đồ đi dây:** Khi Sinh viên rê chuột hoặc bấm vào một dòng `STEP-xx` trong bảng Checklist bên dưới, đường dây `wire_id` tương ứng trên Sơ đồ khối 2D bên trên sáng nổi bật (highlight stroke, làm mờ các dây còn lại) giúp sinh viên cắm mạch nhiều dây không bị hoa mắt nhầm chân.

---

## 7. Đặc tả RESTful API Contract & Lộ trình Mở rộng Phase 2

### 7.1 Danh mục REST API Endpoints (`/api/v1`)

| Nhóm | Method & Path | Vai trò | Mục đích & Hành vi chính |
|---|---|---|---|
| **Auth** | `POST /auth/register` | Public | Đăng ký tài khoản `STUDENT` bằng Email + mật khẩu (`HTTP 201` / `409` nếu trùng email) |
| **Auth** | `POST /auth/login` | Public | Đăng nhập Email + mật khẩu, trả thông tin user & set cookie `HttpOnly` (`HTTP 200` / `401` / `403`) |
| **Auth** | `POST /auth/google` | Public | Xác thực ID Token từ Google OAuth 2.0, tự tạo/đăng nhập `STUDENT` |
| **Auth** | `POST /auth/logout` | Đã đăng nhập | Xóa phiên đăng nhập |
| **Auth** | `GET /auth/me` | Đã đăng nhập | Lấy hồ sơ người dùng hiện tại + bộ đếm Quota sử dụng trong ngày |
| **Catalog** | `GET /catalog/topics` | `STUDENT`, `ADMIN` | Lấy danh sách Chủ đề mẫu IOT102 đang `ACTIVE` kèm gợi ý đồ trường phát |
| **Catalog** | `GET /catalog/components` | `STUDENT`, `ADMIN` | Lấy danh sách linh kiện `ACTIVE` (nhóm theo `MCU` và các nhóm Module) |
| **Projects** | `GET /projects` | `STUDENT` | Lấy danh sách Project của chính sinh viên đó (`BR-01`) |
| **Projects** | `POST /projects` | `STUDENT` | Khởi tạo Project mới + lưu MCU chính & danh sách linh kiện sẵn có (`UC-02`, kiểm tra trần `5` Project) |
| **Projects** | `GET /projects/:id` | `STUDENT` (Owner) | Lấy chi tiết Project, `spec_card_json`, `owned_items`, danh sách các phiên bản Snapshot |
| **Projects** | `PUT /projects/:id/owned-items` | `STUDENT` (Owner) | Cập nhật danh sách linh kiện sẵn có khi ở trạng thái `DRAFT` hoặc `EDITING` |
| **Projects** | `PATCH /projects/:id/spec-card` | `STUDENT` (Owner) | Sinh viên bật/tắt chức năng, đổi chế độ `OFFLINE/BLYNK/SUPABASE_WEB` trực tiếp trên Spec Card |
| **Projects** | `POST /projects/:id/archive` | `STUDENT` (Owner) | Chuyển Project sang `ARCHIVED` để giải phóng suất Quota tạo Project mới |
| **AI Chat** | `GET /projects/:id/messages` | `STUDENT` (Owner) | Lấy lịch sử hội thoại của Project |
| **AI Chat** | `POST /projects/:id/messages` | `STUDENT` (Owner) | Gửi tin nhắn tư vấn tới Chatbot AI (kiểm tra `<= 40` tin/ngày), trả lời chat + cập nhật `spec_card_json` |
| **Generate** | `POST /projects/:id/validate-hardware` | `STUDENT` (Owner) | Chạy thử riêng Backend Rule Engine (`<= 500 ms`) để xem trước cảnh báo nguồn/chân ngay trên Spec Card |
| **Generate** | `POST /projects/:id/generate` | `STUDENT` (Owner) | Chốt Spec Card, chạy Rule Engine + gọi LLM sinh Code `.ino` & Hướng dẫn + Output Gate → tạo Snapshot `vN` |
| **Generate** | `POST /projects/:id/unlock-edit` | `STUDENT` (Owner) | Kiểm tra còn lượt Regenerate (`< 5`), mở khóa Project từ `GENERATED` sang `EDITING` (`UC-05`) |
| **Snapshots** | `GET /projects/:id/versions/:ver` | `STUDENT` (Owner) | Xem trọn bộ Snapshot phiên bản `ver` (`BOM`, `wiring_view_json`, `firmware_ino_code`, `remote_setup_guide_md`, `diff_summary_json`) |
| **Snapshots** | `PATCH /projects/:id/versions/:ver/checklist` | `STUDENT` (Owner) | Lưu trạng thái tick/bỏ tick các bước cắm dây `checklist_progress_json` |
| **Admin** | `GET /admin/components` | `ADMIN` | Danh sách toàn bộ linh kiện (`ACTIVE` + `ARCHIVED`), tìm kiếm & lọc theo nhóm |
| **Admin** | `POST /admin/components` | `ADMIN` | Thêm mới linh kiện chuẩn vào Kho (`HTTP 201` / `409` nếu trùng `component_code`) |
| **Admin** | `PUT /admin/components/:code` | `ADMIN` | Cập nhật thông số chân/nguồn/giá/link mua linh kiện + ghi `audit_logs` |
| **Admin** | `DELETE /admin/components/:code` | `ADMIN` | Lưu trữ mềm (`ARCHIVED`) linh kiện đã từng dùng hoặc xóa nếu chưa có tham chiếu (`BR-11`) |
| **Admin** | `POST /admin/topics` / `PUT /admin/topics/:slug` | `ADMIN` | Thêm/sửa Chủ đề mẫu IOT102 & bộ linh kiện trường phát mặc định |
| **Admin** | `PUT /admin/quotas` | `ADMIN` | Cập nhật tham số hạn mức miễn phí toàn hệ thống (`BR-16`) |
| **Admin** | `GET /admin/analytics/overview` | `ADMIN` | Truy xuất 4 khối thống kê vận hành & Top linh kiện cần mua thêm theo khoảng ngày (`UC-08`) |
| **Admin** | `PATCH /admin/unmet-requests/:id` | `ADMIN` | Đánh dấu trạng thái xử lý yêu cầu linh kiện ngoài kho (`ADDED_TO_CATALOG` / `WONT_SUPPORT`) |

### 7.2 Định dạng Chuẩn cho Phản hồi Lỗi (`Error Envelope`)
```json
{
  "error": {
    "code": "ERR_WIFI_UNSUPPORTED_ON_MCU",
    "http_status": 422,
    "message_vi": "Mạch Arduino Uno R3 không có WiFi tích hợp nên không thể kết nối trực tiếp với Blynk.",
    "details": {
      "current_mcu": "MCU_ARDUINO_UNO_R3",
      "requested_connectivity": "BLYNK"
    },
    "resolution_options": [
      { "action": "SWITCH_MCU", "target_mcu": "MCU_ESP32_DEVKIT_V1", "label_vi": "Đổi sang mạch ESP32 DevKit" },
      { "action": "SWITCH_CONNECTIVITY", "target_mode": "OFFLINE", "label_vi": "Chuyển về chế độ Offline tại chỗ" }
    ]
  }
}
```

### 7.3 Điểm Neo Mở rộng cho Phase 2 (Để Đội Dev Thiết kế Sạch Ngay từ Bản v1.0)
Mặc dù bản v1.0 **không làm Thanh toán (Paywall)** và **không tự sinh source Web Dashboard Supabase Mức 2**, đội Dev cần tuân thủ 2 quy ước nhỏ sau để khi lên Phase 2 không phải sửa cấu trúc cốt lõi:
1. **Sẵn sàng gắn Paywall / Bán giải pháp:** Đặt logic kiểm tra quyền xem chi tiết Tab `Code .ino` và `Sơ đồ nối dây 2D` cũng như kiểm tra trần `Quota` qua một lớp dịch vụ duy nhất `EntitlementService.canAccessFullSolution(user, project)`. Ở bản v1.0 hàm này chỉ kiểm tra `project.owner_user_id == user.id`; sang Phase 2 chỉ cần bổ sung kiểm tra bảng `orders / subscriptions` tại đúng 1 hàm này.
2. **Sẵn sàng nâng cấp lên Sinh Web Dashboard Supabase (Mức 2):** Trong `project_version_snapshots`, giữ cấu trúc khai báo biến cảm biến/điều khiển từ xa theo mảng chuẩn hóa (`telemetry_fields[]`, `control_fields[]`) để ở Phase 2 có thể truyền thẳng mảng này vào bộ sinh template Web Dashboard mà không cần phân tích ngược lại code `.ino`.
