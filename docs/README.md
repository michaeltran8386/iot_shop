# Bộ Tài liệu Nghiệp vụ & Đặc tả Kỹ thuật (Docs & Specs Handoff)
## Dự án: Nền tảng Web AI Tư vấn & Tự động Sinh Hồ sơ Giải pháp Đồ án IOT102 (FPT University)

Bộ tài liệu này là nguồn sự thật duy nhất (`Single Source of Truth`) đã được Product Owner xác nhận qua 3 vòng phỏng vấn BA, dùng để bàn giao trực tiếp cho đội Phát triển Phần mềm (Backend, Frontend, AI/LLM, QA) triển khai code.

---

## 1. Danh mục Tài liệu trong Gói Bàn giao

| Thứ tự | Tệp tài liệu | Nội dung cốt lõi | Ai cần đọc chính |
|---|---|---|---|
| **1** | [ba-brief.md](./ba-brief.md) | Tóm tắt nghiệp vụ đã xác nhận: 8 luồng chính (`F-01..F-08`), 7 ràng buộc (`C-01..C-07`), 16 quy tắc nghiệp vụ (`BR-01..BR-16`), phạm vi Trong/Ngoài MVP | Cả nhóm (Đọc đầu tiên để nắm bức tranh tổng thể trong 5 phút) |
| **2** | [decisions.md](./decisions.md) | Nhật ký 15 quyết định nghiệp vụ & kiến trúc (`D-01..D-15`, trạng thái `CONFIRMED = 15/15`, `0` câu hỏi treo) | Product Owner, Tech Lead, BA |
| **3** | [SRS.md](./SRS.md) | Đặc tả Yêu cầu Phần mềm chuẩn IEEE/Wiegers: Mục tiêu `BO-01..BO-04`, Chi tiết 8 Use Cases (`UC-01..UC-08`), Ma trận trạng thái Project, 20 Yêu cầu chức năng (`FR-01..FR-20`), 8 Yêu cầu phi chức năng định lượng (`NFR-01..NFR-08`), Ma trận truy vết `RTM` & 16 Test Cases (`TC-01..TC-16`) | Backend Dev, Frontend Dev, QA / Tester |
| **4** | [technical-spec.md](./technical-spec.md) | Đặc tả Kỹ thuật thực chiến: Kiến trúc 4 chặng AI vs. Rule Engine, Schema PostgreSQL 10 bảng, Bản đồ chân vật lý 3 mạch trường phát (`Uno R3`, `ESP8266`, `ESP32`) + 18 linh kiện hạt nhân, Thuật toán phân bổ chân & cảnh báo nguồn 5V, JSON Schema gọi LLM & Output Gate, JSON chuẩn render Sơ đồ nối dây 2D + Checklist, Danh mục REST API & Lộ trình neo Phase 2 | Tech Lead, Backend Dev, Frontend Dev, Kỹ sư AI |
| **5** | [user-stories.md](./user-stories.md) | Product Backlog gồm 4 Epics / 14 User Stories (`US-001..US-014`, tổng 61 Story Points) kèm tiêu chí nghiệm thu BDD (`Cho rằng / Khi / Thì`) và liên kết `REQ-01..REQ-20` | Scrum Master / PM, Toàn bộ Dev & QA khi chia task theo Sprint |

---

## 2. Hướng dẫn Thứ tự Triển khai Đề xuất cho Đội Code

1. **Sprint 1 — Nền tảng Dữ liệu, Auth & Kho Linh kiện Chuẩn (`US-001`, `US-002`, `US-012`, `US-013`):**
   - Khởi tạo 10 bảng PostgreSQL theo Mục 2 của [technical-spec.md](./technical-spec.md).
   - Nạp dữ liệu Seed cho **3 mạch trường phát** (`Arduino Uno R3`, `ESP8266 NodeMCU`, `ESP32 DevKit V1`) và **18+ linh kiện hạt nhân môn IOT102** theo đúng bảng chân cấm/ADC1/nguồn tại Mục 3 của [technical-spec.md](./technical-spec.md).
   - Hoàn thiện Đăng nhập Google OAuth / Email, RBAC (`STUDENT` / `ADMIN`), trang Admin quản lý Kho linh kiện & Chủ đề mẫu.
2. **Sprint 2 — Hardware Rule Engine & Luồng Khởi tạo + Tư vấn AI Spec Card (`US-003` → `US-008`):**
   - Xây dựng luồng tạo Project + **Khai báo linh kiện sẵn có (đồ trường phát)**.
   - Tích hợp Chatbot AI (Task 1) đồng bộ trực tiếp lên **Bảng phương án chốt (Spec Card)** bên cạnh khung chat, xử lý từ chối mềm linh kiện ngoài kho.
   - Code cứng và viết Unit Test phủ `100%` cho **Backend Hardware Rule Engine** (Kiểm tra WiFi `BR-03`, Chia chân ưu tiên `I2C → SPI → UART → ADC1 → PWM → Digital` `BR-04`, Tự chèn Rơ-le & Cảnh báo nguồn phụ 5V `BR-05`, Tính BOM tách 2 nhóm `Đã có` vs `Cần mua thêm` `BR-07`).
3. **Sprint 3 — Sinh Code `.ino` qua Output Gate, Sơ đồ Nối dây 2D, Regenerate & Admin Analytics (`US-009` → `US-011`, `US-014`):**
   - Tích hợp LLM (Task 2) sinh code `.ino` + Hướng dẫn Blynk/Supabase Mức 1 và lớp hậu kiểm **Output Gate** (`BR-06`, tự sửa tối đa 2 lần, hỗ trợ `LLM_PROVIDER=mock` cho CI).
   - Xây dựng giao diện 4 Tab kết quả: **BOM mua sắm**, **Sơ đồ nối dây 2D theo màu + Bảng Checklist cắm dây từng bước (hover sáng dây tương ứng)**, **Code `.ino`**, **Hướng dẫn điều khiển**.
   - Hoàn thiện luồng Mở khóa chỉnh sửa & Tái sinh phiên bản (`Regenerate` kèm `diff_summary`) và trang Admin Dashboard thống kê 4 chỉ số chuẩn bị thương mại hóa.

---

## 3. Lưu ý Ranh giới Phạm vi Đã Khóa (Tránh Làm Thừa / Lệch Scope ở Bản v1.0)

- **KHÔNG** xây trình mô phỏng chạy mạch điện tử tương tác thời gian thực kiểu Tinkercad / Wokwi.
- **KHÔNG** làm cổng thanh toán / khóa Paywall ở bản v1.0 (dùng giới hạn Quota `5 Project / 5 lần sinh / 40 tin nhắn ngày` để bảo vệ chi phí API; đặt sẵn hàm `EntitlementService` theo Mục 7.3 của [technical-spec.md](./technical-spec.md) để bật thu phí ở Phase 2).
- **KHÔNG** tự sinh toàn bộ source code Web Dashboard Frontend cho Supabase ở bản v1.0 (chỉ làm **Mức 1**: sinh code vi điều khiển gửi/nhận dữ liệu + bài hướng dẫn SQL/cấu hình Blynk & Supabase; **Mức 2** để dành Phase 2).
