# iot-shop-nexus
A simple IoT shop repository.

## Tình hình hiện tại

Cập nhật ngày 15/12/2026.

| Hạng mục | Trạng thái |
|---|---|
| Data linh kiện và mạch điện | Đủ số lượng cho giai đoạn 1, chưa được duyệt |
| Website | Chưa có code trong repo |

Data đã có trên PostgreSQL (Neon):

| Loại data | Số lượng |
|---|---|
| Linh kiện điện tử | 64 |
| Thông số kỹ thuật | 326 |
| Chân linh kiện | 482 |
| Quy tắc kỹ thuật | 45 |
| Mạch mẫu | 19 |
| Firmware mẫu | 18 |
| Nguồn tài liệu | 89 |

Những điểm cần lưu ý:

- Chưa có bản ghi nào được người có chuyên môn duyệt.
- Mạch mẫu chưa mô phỏng và chưa lắp thật. Firmware chưa biên dịch và chưa chạy trên board.
- Còn 39 mục tồn đọng, gồm dữ liệu thiếu, tài liệu mâu thuẫn và giấy phép cần rà soát.

## Cấu trúc repo

| Đường dẫn | Nội dung |
|---|---|
| [doc/bao-cao-tinh-trang-data.md](doc/bao-cao-tinh-trang-data.md) | Báo cáo đầy đủ về tình trạng data |
| [iot-knowledge-base](iot-knowledge-base) | Data gốc, SQL tạo bảng, script kiểm tra và firmware mẫu |

Cách sửa và nạp data nằm trong [iot-knowledge-base/README.md](iot-knowledge-base/README.md).

## Quy ước commit

```text
[dd/MM/yyyy][tên]nội dung
```

| Phần | Ý nghĩa |
|---|---|
| `dd/MM/yyyy` | Ngày commit |
| `tên` | Tên người commit |
| `nội dung` | Mô tả ngắn việc đã làm |

Ví dụ:

```text
[15/12/2026][Duyhoang1004]thêm báo cáo tình trạng data
```

Không commit mật khẩu, API key hoặc connection string của database.
