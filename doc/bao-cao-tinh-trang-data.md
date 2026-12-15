# Báo cáo tình trạng data

**Ngày:** 15/12/2026
**Phạm vi:** dữ liệu linh kiện và mạch điện cho sản phẩm AI thiết kế dự án IoT (IoT Design Studio)

## 1. Tóm tắt

- Database đã có **64 linh kiện điện tử**, **326 thông số**, **482 chân**, **45 quy tắc kỹ thuật**, **19 mạch mẫu** và **18 firmware mẫu**, lấy từ **89 nguồn**.
- Số lượng đã đạt mục tiêu giai đoạn 1 (MVP).
- **Chưa có bản ghi nào được người có chuyên môn duyệt.** Tất cả đang ở trạng thái `needs_review`.
- Các mạch mới qua kiểm tra quy tắc bằng máy, chưa mô phỏng và chưa lắp thật. Firmware chưa biên dịch và chưa chạy trên board thật.
- Còn **39 mục tồn đọng** cần xử lý.

Data hiện đủ để phát triển và thử tính năng, nhưng chưa nên dùng cho người dùng cuối.

## 2. Database đang sử dụng

| Mục | Giá trị |
|---|---|
| Hệ quản trị | PostgreSQL 18.7 |
| Dịch vụ | Neon (gói miễn phí, AWS us-east-2) |
| Project | `iot-web` |
| Nhánh | `production` |
| Database | `neondb` |
| Schema | `kb` |
| Dung lượng đang dùng | khoảng 2 MB, giới hạn 1 GB mỗi nhánh |
| Thời gian khôi phục dữ liệu | 6 giờ gần nhất |

Link Neon Console: <https://console.neon.tech/app/projects/still-mouse-95786807/branches/br-spring-scene-bdm8425f>

Cần được mời vào project trên Neon mới mở được link. Connection string chứa mật khẩu, lấy trong Neon Console và đặt vào biến môi trường `DATABASE_URL`. **Không commit connection string lên repo.**

## 3. Định dạng data

Data đi qua ba dạng:

| Dạng | Dùng để làm gì |
|---|---|
| File seed `.psv` trong [iot-knowledge-base/seed](../iot-knowledge-base/seed) (các cột cách nhau bằng dấu `\|`) | Bản gốc, sửa dữ liệu ở đây |
| Bảng PostgreSQL | Nơi ứng dụng truy vấn |
| File `.jsonl` và JSON Schema | Bản xuất tự động cho công cụ khác và AI |

Quy ước chung:

- **ID là chuỗi dễ đọc**, ví dụ `bme280`, `esp32-devkitc-32e`. ID của thông số và chân ghép từ ID linh kiện, ví dụ `bme280:supply_voltage`.
- **Danh sách** lưu bằng `text[]`. **Test của quy tắc** lưu bằng `jsonb`. **Giá trị đo** lưu bằng `numeric` kèm cột đơn vị.
- **Mỗi thông số tách riêng min, typ, max** và ghi rõ loại giới hạn trong cột `rating_type`.
- **Giới hạn tuyệt đối** luôn có đuôi `_abs`, để không nhầm với mức vận hành bình thường.
- **Mỗi thông số có nguồn và vị trí** trong tài liệu, ví dụ trang và số bảng.
- **Nội dung cho người dùng** (mô tả, thông báo lỗi, hướng dẫn) viết bằng tiếng Việt. Điều kiện đo viết bằng tiếng Anh.

Ví dụ một bản ghi thông số:

```json
{
  "component_id": "bme280",
  "spec_key": "supply_voltage",
  "min": 1.71,
  "typical": 1.8,
  "max": 3.6,
  "unit": "V",
  "rating_type": "recommended",
  "conditions": "VDD, ripple max 50 mVpp",
  "source_id": "bosch-bme280-ds",
  "source_location": "PDF p8 Table 1",
  "verification_status": "needs_review"
}
```

## 4. Cấu trúc bảng

Schema `kb` có 14 bảng.

| Bảng | Số dòng | Nội dung | Khóa chính |
|---|---|---|---|
| `sources` | 89 | Tài liệu nguồn, phiên bản, giấy phép, mã SHA-256 | `source_id` |
| `components` | 64 | Linh kiện, hãng, mã sản phẩm, mô tả, hạn chế | `component_id` |
| `specifications` | 326 | Thông số min/typ/max, đơn vị, điều kiện | `specification_id` |
| `pins` | 482 | Chân, chức năng, hướng tín hiệu, hạn chế | `pin_id` |
| `engineering_rules` | 45 | Quy tắc kiểm tra, mức độ, thông báo lỗi, test | `rule_id` |
| `protocols` | 2 | Giao thức truyền thông | `protocol_id` |
| `circuit_templates` | 19 | Mạch mẫu, cách cấp nguồn, cách kiểm tra, lưu ý an toàn | `circuit_id` |
| `circuit_components` | 91 | Danh sách linh kiện của từng mạch (BOM) | `circuit_id`, `reference` |
| `circuit_connections` | 202 | Dây nối từ chân tới chân (netlist) | `circuit_id` và hai đầu dây |
| `circuit_rule_checks` | 113 | Quy tắc đã chạy trên từng mạch | `circuit_id`, `rule_id` |
| `firmware_examples` | 18 | Code mẫu của từng mạch | `circuit_id` |
| `libraries` | 4 | Thư viện, phiên bản, giấy phép | `library_id` |
| `unresolved_items` | 46 | Mục tồn đọng: 39 đang mở, 7 đã xử lý | `item_id` |
| `seed_files` | 66 | Bản sao nguyên văn của file gốc, dùng để dựng lại các bảng | `name` |

Quan hệ chính:

```mermaid
erDiagram
    sources ||--o{ components : "nguồn pinout"
    sources ||--o{ specifications : "nguồn"
    components ||--o{ specifications : "có"
    components ||--o{ pins : "có"
    circuit_templates ||--o{ circuit_components : "gồm"
    components ||--o{ circuit_components : "dùng trong"
    circuit_components ||--o{ circuit_connections : "nối"
    circuit_templates ||--o{ circuit_rule_checks : "được kiểm tra"
    engineering_rules ||--o{ circuit_rule_checks : "áp dụng"
    circuit_templates ||--o| firmware_examples : "có code"
```

Các cột quan trọng nhất:

| Bảng | Cột |
|---|---|
| `components` | `canonical_name`, `category`, `manufacturer`, `manufacturer_part_number`, `model`, `board_revision`, `description`, `use_cases`, `known_limitations`, `verification_status` |
| `specifications` | `component_id`, `spec_key`, `min_value`, `typical_value`, `max_value`, `unit`, `rating_type`, `original_value`, `conditions`, `source_id`, `source_location` |
| `pins` | `component_id`, `physical_pin`, `pin_name`, `direction`, `voltage_domain`, `alternate_functions`, `capabilities`, `restrictions` |
| `engineering_rules` | `rule_type`, `severity`, `scope`, `expression`, `failure_message`, `remediation`, `source_ids`, `test_cases` |
| `circuit_connections` | `net_name`, `signal_type`, `from_reference`, `from_pin`, `to_reference`, `to_pin`, `nominal_voltage` |
| `firmware_examples` | `platform`, `language`, `entry_file`, `source_code`, `library_ids`, `validation_level` |

Database không cho đặt linh kiện hoặc thông số thành `verified` khi chưa ghi tên người duyệt.

## 5. Số liệu data đã có

### 5.1. Linh kiện: 64

| Nhóm | Số lượng | Linh kiện |
|---|---|---|
| Cảm biến | 24 | BME280, BME680, BMP390, SHT31, SHT40, SCD41, TMP117, LM35, DS18B20, DHT22, VEML7700, OPT3001, INA219, INA226, DRV5023, HC-SR04, URM09, PIR Panasonic, PIR SEN0171, độ ẩm đất SEN0193, mức chất lỏng SEN0204, MQ2, cảm biến lửa, cảm biến âm thanh |
| Cơ cấu chấp hành | 12 | Servo Parallax, servo nhỏ, động cơ bước NEMA 17, động cơ giảm tốc, động cơ không chổi than, động cơ rung, bơm nước, van nước, solenoid, relay Omron, module relay, buzzer |
| Driver, MOSFET, connector, breadboard | 9 | ULN2003A, DRV8833, DRV8825, SN74AHCT125, BSS138, IRLZ44, giắc DC PJ-002A, JST-PH, breadboard BB830 |
| Linh kiện thụ động và bảo vệ | 6 | Điện trở MBB0207, tụ 100 nF, 1N4001, 1N4007, 1N5819, cầu chì tự phục hồi MF-R050 |
| Nguồn | 6 | TLV1117-33, LM2596, BQ21040, adapter 5 V 2 A, pin AA, pin LiPo |
| Board vi điều khiển | 5 | ESP32-DevKitC V4, Arduino UNO R3, Raspberry Pi Pico, Pico W, Pico 2 |
| Màn hình | 1 | OLED 128x64 |
| Truyền thông | 1 | Module NFC PN532 |

### 5.2. Thông số: 326

| Loại giới hạn | Số lượng |
|---|---|
| Đặc tính điện (`characteristic`) | 152 |
| Mức vận hành khuyến nghị (`recommended`) | 83 |
| Giới hạn tuyệt đối (`absolute_maximum`) | 50 |
| Giá trị điển hình (`typical`) | 41 |

### 5.3. Quy tắc kỹ thuật: 45, kèm 102 test đều đạt

| Nhóm | Số lượng |
|---|---|
| Tín hiệu | 12 |
| Dòng điện | 8 |
| Nguồn | 8 |
| Điện áp | 7 |
| GPIO | 5 |
| An toàn | 3 |
| Bảo vệ mạch | 2 |

Theo mức độ: 14 nghiêm trọng, 27 lỗi, 4 cảnh báo.

### 5.4. Mạch mẫu: 19

| Board | Số mạch | Nội dung |
|---|---|---|
| ESP32 | 7 | BME280, CO2 SCD41, khoảng cách HC-SR04, thẻ NFC, relay 12 V, van nước 12 V, động cơ bước |
| Pico W | 6 | Ánh sáng VEML7700, PIR, servo, bơm nước, động cơ giảm tốc, cấp nguồn từ adapter |
| Arduino UNO R3 | 3 | LM35, DHT22, độ ẩm đất |
| Pico 2 | 2 | OLED, cảm biến cửa |
| Pico | 1 | SHT31 |

### 5.5. Firmware mẫu: 18

| Ngôn ngữ | Số lượng | Mức kiểm thử |
|---|---|---|
| MicroPython | 15 | Chạy đạt với phần cứng giả lập trên máy tính |
| Arduino C++ | 3 | Mới kiểm tra tĩnh |

Mạch cấp nguồn từ adapter không cần firmware.

### 5.6. So với mục tiêu giai đoạn 1

| Nhóm | Mục tiêu | Hiện có | Đánh giá |
|---|---|---|---|
| Board | 3–5 | 5 | Đạt |
| Cảm biến | 20–30 | 24 | Đạt |
| Cơ cấu chấp hành | 10–15 | 12 | Đạt |
| Linh kiện phụ trợ, nguồn và loại khác | 15–20 | 23 | Đạt |
| Quy tắc có nguồn và test | 20–30 | 45 | Đạt về số lượng, chưa duyệt |
| Mạch mẫu có kiểm chứng | 10–20 | 19 | Đủ số lượng, chưa kiểm chứng thực tế |
| Firmware có giấy phép rõ ràng | một số | 18 | Chưa chọn giấy phép |

## 6. Những gì chưa hoàn thiện

### 6.1. Vấn đề chung

| Vấn đề | Ảnh hưởng |
|---|---|
| 0 bản ghi được duyệt | Chưa thể coi là dữ liệu tin cậy |
| Mạch chưa mô phỏng và chưa lắp thật | Có thể còn lỗi mà quy tắc không bắt được |
| Firmware chưa biên dịch và chưa chạy trên board | Có thể lỗi khi nạp vào thiết bị |
| 79 trên 89 nguồn chưa xác định được giấy phép, trong khi data đã công khai trong repo này | Rủi ro pháp lý, có thể phải gỡ một số dữ liệu |
| Mới có 2 giao thức: I2C và MQTT | AI chưa có kiến thức về UART, SPI, Wi-Fi, BLE, HTTP, LoRaWAN, Zigbee, Modbus |
| Chưa có dữ liệu xử lý sự cố | Chưa hỗ trợ được tính năng debug |
| Chưa có ảnh, giá và tồn kho | Chưa đủ cho trang bán hàng và ước tính chi phí |
| Chưa có tìm kiếm theo ngữ nghĩa (pgvector) | AI chỉ tra được theo cột, chưa hỏi đáp trên tài liệu |
| Chưa có bảng người dùng và dự án | Chưa lưu được thiết kế của người dùng |

### 6.2. Danh sách tồn đọng: 39 mục

| Loại | Số mục | Ví dụ |
|---|---|---|
| Thiếu dữ liệu | 14 | Dòng tối đa mỗi chân của UNO R3; dòng heater của MQ2; điện trở kéo lên của DS18B20 |
| Không truy cập được nguồn | 11 | Microchip, NXP, STMicroelectronics, Analog Devices, ROHM |
| Tài liệu mâu thuẫn | 10 | Mức tín hiệu của module DHT22; thứ tự chân màn hình OLED; nhiệt độ tối thiểu của Pico |
| Cần duyệt giấy phép | 4 | Tài liệu Raspberry Pi; firmware của dự án |

Danh sách đầy đủ nằm trong bảng `kb.unresolved_items`:

```sql
select kind, component_id, detail
from kb.unresolved_items
where status = 'open'
order by kind;
```

## 7. Cần làm gì để hoàn thiện data cơ bản

Data cơ bản được coi là hoàn thiện khi xong các việc ưu tiên 1 và 2.

### Ưu tiên 1: bắt buộc trước khi cho người dùng thật

1. **Duyệt dữ liệu.** Người có chuyên môn điện tử đối chiếu thông số và chân với datasheet, bắt đầu từ 5 board và các linh kiện có trong 19 mạch mẫu. Ghi tên người duyệt rồi chuyển sang `verified`.
2. **Lắp thử mạch.** Bắt đầu với 5 mạch đơn giản: BME280, SHT31, LM35, PIR và OLED. Ghi lại kết quả đo.
3. **Biên dịch và chạy firmware** bằng MicroPython và Arduino CLI thật.
4. **Xử lý 10 mục mâu thuẫn**, ưu tiên DHT22 và OLED vì nối sai có thể hỏng linh kiện.

### Ưu tiên 2: hoàn thiện nội dung

5. **Bổ sung 14 mục thiếu.** Cần tải thủ công datasheet ATmega328P, vì trang của Microchip chặn công cụ tự động.
6. **Rà soát giấy phép nguồn** và chọn giấy phép cho firmware của dự án.
7. **Giữ file gốc và Neon khớp nhau.** File gốc nằm trong [iot-knowledge-base](../iot-knowledge-base). Neon chỉ khôi phục được 6 giờ gần nhất, nên mọi thay đổi phải sửa ở file gốc trước rồi mới nạp lên.

### Ưu tiên 3: mở rộng cho tính năng

8. Thêm giao thức UART, SPI, Wi-Fi, BLE, HTTP, LoRaWAN, Zigbee, Modbus.
9. Thêm dữ liệu xử lý sự cố.
10. Thêm ảnh, giá và nhà phân phối cho phần cửa hàng.
11. Thêm bảng người dùng, dự án và tìm kiếm theo ngữ nghĩa.
