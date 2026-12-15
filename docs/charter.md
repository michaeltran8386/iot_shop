# Project charter — IOT102 Studio

## 1. Sản phẩm trong một câu

Cho sinh viên học IOT102, IOT102 Studio giúp tạo BOM, sơ đồ nối dây 2D và code `.ino` bằng cách chat AI chốt Spec Card kết hợp Rule Engine chia chân, thay cho việc tự đoán linh kiện và nối dây thủ công.

## 2. Chỉ số thành công (KPI)

| KPI | Hiện tại | Mục tiêu | Cách đo |
|---|---|---|---|
| Thời gian hoàn tất thiết kế BOM + sơ đồ đi dây + code `.ino` | 4–8 giờ tự tra Google và thử sai | ≤ 15 phút | Đo từ lúc tạo Project tới khi sinh Snapshot `v1` thành công trên ứng dụng |
| Tỉ lệ xung đột chân GPIO hoặc lỗi code `.ino` lệch chân | 0 (chưa có hệ thống tự kiểm) | 0 xung đột (`100%` khớp `pin_mapping`) | Kết quả kiểm định tự động của Backend Rule Engine và Output Gate |
| Tỉ lệ tận dụng đúng linh kiện trường phát trong BOM | Chưa có công cụ tách nhóm | `100%` linh kiện sẵn có tính `0 VND` | Kiểm tra công thức BOM trên tất cả phiên bản Snapshot đã sinh |

## 3. Phạm vi

- **Trong phạm vi:** `F-01` đăng nhập & quản lý Project, `F-02` chọn chủ đề & khai báo linh kiện trường phát sẵn có, `F-03` chat AI dẫn dắt chốt Spec Card, `F-04` Rule Engine kiểm chân/nguồn & sinh BOM + sơ đồ nối dây 2D + checklist + code `.ino` + hướng dẫn Blynk/Supabase Mức 1, `F-05` mở khóa chỉnh sửa & tái sinh (Regenerate), `F-06` quản trị kho linh kiện chuẩn, `F-07` quản trị chủ đề mẫu & Quota, `F-08` thống kê vận hành & nhu cầu ngoài kho.
- **Ngoài phạm vi:** trình mô phỏng mạch điện tử thời gian thực kiểu Tinkercad/Wokwi, tự sinh source Web Dashboard Supabase Mức 2, cổng thanh toán Paywall thu phí, vai trò Giảng viên chấm bài, vi điều khiển ngoài 3 dòng chuẩn (`Arduino Uno R3`, `ESP8266`, `ESP32`).

## 4. Sổ rủi ro

| ID | Rủi ro | P (1–5) | I (1–5) | Điểm | Người chịu trách nhiệm | Biện pháp giảm thiểu |
|---|---|---|---|---|---|---|
| R-01 | LLM tự bịa số chân GPIO hoặc linh kiện lạ ngoài kho | 4 | 5 | 20 | Chủ dự án | AI chỉ xuất `component_code` có trong kho `ACTIVE`; Backend Rule Engine tự phân bổ chân GPIO và Output Gate hậu kiểm `100%` chân trong code `.ino` trước khi lưu |
| R-02 | Hết hạn mức hoặc lỗi mạng từ nhà cung cấp LLM khi chạy thử/review | 3 | 5 | 15 | Chủ dự án | Cài sẵn chế độ `LLM_PROVIDER=mock` xác định cho demo/test, kèm timeout `15 s` và cơ chế giữ nguyên Spec Card để thử lại không mất dữ liệu |
| R-03 | Lạm dụng lượt chat AI hoặc tái sinh làm tăng chi phí API bản miễn phí | 3 | 4 | 12 | Chủ dự án | Giới hạn cứng Quota mỗi tài khoản (`5` Project, `5` lần sinh/Project, `40` lượt chat/ngày) kiểm tra trước khi gọi LLM, kết hợp nhật ký token |
| R-04 | Sinh viên cắm sai nguồn `5V` vào module `3.3V` hoặc nối tải nặng trực tiếp vào mạch | 3 | 4 | 12 | — | Rule Engine tự gắn cảnh báo đỏ cho `RC522 (3.3V)` và tự bổ sung Rơ-le + Nguồn phụ `5V` ngoài nối chung `GND` khi mạch có Bơm/Quạt/`>= 2` Servo |

## 6. Rủi ro AI có trách nhiệm

| Rủi ro | Có? | Biện pháp |
|---|---|---|
| Thiên lệch (bias) | Không | Hệ thống chỉ tư vấn cấu hình phần cứng IoT và sinh code mẫu, không chấm điểm hay xếp hạng sinh viên |
| Dữ liệu cá nhân | Có | Chỉ gửi tên chủ đề, linh kiện kỹ thuật và nội dung yêu cầu chức năng sang LLM; không gửi email hay thông tin cá nhân người dùng |
| Bịa thông tin (hallucination) | Có | Khóa danh mục linh kiện `ACTIVE` từ PostgreSQL/SQLite, kiểm định JSON Schema + Output Gate đối chiếu `100%` chân `pin_mapping` và bắt buộc sinh viên bấm xác nhận Spec Card trước khi sinh |
| Lạm dụng / dùng sai mục đích | Có | Giới hạn Quota `40` tin/ngày, `5` Project/tài khoản, `5` lần sinh/Project; từ chối mềm yêu cầu ngoài kho linh kiện và ghi log kiểm tra |

## 7. Cắt MVP

- **Giữ (demo được):** đăng nhập, khai báo linh kiện trường phát, chat AI chốt Spec Card, Rule Engine kiểm WiFi/GPIO/nguồn 5V, sinh BOM 2 nhóm + sơ đồ nối dây 2D có checklist + code `.ino` + hướng dẫn Blynk/Supabase Mức 1, tái sinh phiên bản (Regenerate), và Admin quản lý kho + thống kê 4 chỉ số.
- **Cắt (để sau):** trình mô phỏng mạch chạy tương tác kiểu Tinkercad/Wokwi, tự sinh toàn bộ source code Web Dashboard Supabase (Mức 2), cổng thanh toán Paywall thu phí giải pháp, và vai trò Giảng viên chấm bài.

