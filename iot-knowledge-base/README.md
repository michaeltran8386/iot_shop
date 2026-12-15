# IoT Design Studio – Knowledge Base

Năm lô dữ liệu P0, thu thập ngày 15/12/2026 theo đặc tả trong `IoT_Design_Studio_Data_Report_and_Agent_Prompt (1).md`.

Dữ liệu nằm trên Neon: project `iot-web`, nhánh `production`, database `neondb`, schema `kb`.

## Cấu trúc

| Đường dẫn | Nội dung |
|---|---|
| `seed/*.psv` | Dữ liệu gốc, các cột cách nhau bằng dấu `\|`. Chỉ sửa ở đây. Lô mới là file mới, ví dụ `pins.2.psv`. Tên cột nằm trong `scripts/kb.py`. |
| `sql/001_schema.sql` | Tạo bảng |
| `sql/002_load.sql` | Tạo và gọi thủ tục `kb.load_seed()`, dựng các bảng từ `kb.seed_files` |
| `scripts/validate.py` | Kiểm tra dữ liệu và chạy test của từng rule |
| `firmware/<circuit_id>/` | Code mẫu cho từng mạch: `main.py` (MicroPython) hoặc `.ino` (Arduino) |
| `scripts/test_firmware.py` | Chạy firmware với phần cứng giả lập và so từng chân với netlist |
| `scripts/build.py` | Sinh JSONL, JSON Schema và báo cáo chất lượng |
| `scripts/load.py` | Nạp vào Postgres |
| `normalized/`, `circuits/`, `engineering-rules/`, `sources/`, `data-dictionary/`, `reports/` | File sinh ra từ `build.py` |

## Cập nhật dữ liệu

Sửa file trong `seed/` hoặc `firmware/`, rồi chạy:

```powershell
python scripts/validate.py
python scripts/test_firmware.py
python scripts/build.py
```

Để nạp lên Neon, cài `psycopg[binary]`, đặt biến môi trường `DATABASE_URL` bằng connection string lấy từ Neon Console, rồi chạy:

```powershell
python scripts/load.py
```

Chạy lại không tạo bản ghi trùng. Bản ghi đã xóa khỏi `seed/` vẫn còn trong database và phải xóa riêng.

Khi xử lý xong một mục tồn đọng, thêm một dòng vào `seed/resolutions.N.psv` thay vì xóa mục đó.

Năm lô đầu được nạp qua Neon MCP bằng chính các câu SQL trong `sql/`. `load.py` chưa được chạy thử với database thật.

## Các bảng

| Bảng | Nội dung |
|---|---|
| `kb.sources` | Nguồn, phiên bản, giấy phép, SHA-256 của tài liệu đã đọc |
| `kb.components` | Linh kiện, đúng model và vỏ |
| `kb.specifications` | Thông số min/typ/max, loại giới hạn, vị trí trang |
| `kb.pins` | Chân, chức năng, hạn chế |
| `kb.engineering_rules` | Rule có biểu thức và test case |
| `kb.protocols` | Giao thức |
| `kb.circuit_templates`, `kb.circuit_components`, `kb.circuit_connections` | Mạch mẫu, BOM, netlist |
| `kb.circuit_rule_checks` | Rule đã chạy trên từng mạch |
| `kb.firmware_examples` | Code mẫu của từng mạch, mức kiểm thử và thư viện cần dùng |
| `kb.libraries` | Thư viện, phiên bản và giấy phép |
| `kb.unresolved_items` | Xung đột, thiếu dữ liệu, nguồn bị chặn, giấy phép cần duyệt. Cột `status` cho biết mục nào đã xử lý |
| `kb.seed_files` | Bản sao nguyên văn của `seed/` |

## Quy ước

- `rating_type` có thêm giá trị `characteristic` so với đặc tả, dùng cho giới hạn trong bảng Electrical Characteristics.
- Thông số absolute maximum luôn có đuôi `_abs`, để không nhầm với mức vận hành.
- Giá trị phụ thuộc VDD được tính tại 3.3 V, biểu thức gốc nằm trong `original_value`.
- Database không cho đặt `verified` khi chưa ghi `reviewed_by`.

## Giới hạn hiện tại

- Mọi bản ghi ở trạng thái `needs_review`, cần người có chuyên môn duyệt trước khi dùng cho production.
- Mười chín mạch mẫu do AI ghép từ datasheet, đã qua kiểm tra rule nhưng chưa mô phỏng và chưa lắp thật.
- Firmware do AI viết. 15 file MicroPython chạy đạt với phần cứng giả lập trên máy tính, 3 file Arduino mới kiểm tra tĩnh. Chưa file nào được biên dịch hay chạy trên board thật.
- Firmware chưa có giấy phép phát hành, chủ dự án cần chọn trước khi chia sẻ.
- Điều khoản tái sử dụng của phần lớn nguồn chưa được xác nhận. Không lưu bản sao PDF.

## Đính chính

- 15/12/2026: dòng 714 uA khi đo áp suất của BME280 ở lô 1 bị ghi nhầm vào cột max, đã sửa thành typ.

## Mục tiêu Phase 1 trong đặc tả

| Nhóm | Mục tiêu | Hiện có |
|---|---|---|
| Board | 3-5 | 5 |
| Cảm biến | 20-30 | 24 |
| Cơ cấu chấp hành | 10-15 | 12 |
| Linh kiện phụ trợ và nguồn | 15-20 | 23, gồm cả màn hình và module NFC |
| Rule có test | 20-30 | 45 |
| Mạch mẫu | 10-20 có kiểm chứng | 19, mới qua kiểm tra rule |
| Firmware mẫu có giấy phép | một số | 18, chưa chọn giấy phép phát hành |

## Lô tiếp theo đề xuất

1. Biên dịch firmware bằng MicroPython và Arduino CLI thật, rồi thử trên board.
2. Dữ liệu P1: UART, SPI, Wi-Fi, BLE, HTTP, LoRaWAN, Zigbee, Modbus, xử lý sự cố.
3. Datasheet ATmega328P do người dùng tải thủ công, vì robots.txt của Microchip cấm công cụ tự động.
