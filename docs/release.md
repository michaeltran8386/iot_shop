# Phát hành — IOT102 Studio

## Triển khai

- **URL:** http://localhost:5173
- **API Backend:** http://localhost:3001/api/health (Vite proxy `/api` → `http://127.0.0.1:3001`)
- **Cách chạy:** Chạy cục bộ trên máy cá nhân (`localhost`) qua `npm run dev` (`node dev.mjs` khởi chạy đồng thời Express API + SQLite `node:sqlite` và Vite React UI).
- **Dữ liệu mẫu:** Khởi tạo tự động qua `npm run seed && node backend/src/seed.js` gồm 3 tài khoản (2 Sinh viên, 1 Quản trị viên), 21 linh kiện chuẩn IOT102 (3 MCU + 18 module cảm biến/chấp hành), 5 chủ đề mẫu, 6 đồ án mẫu ở đầy đủ các trạng thái và 1 bản chụp `v1`.

## Kiểm tra nhanh (smoke test)

| Kiểm tra | Cách làm | Kết quả |
|---|---|---|
| Trang chủ giao diện tải thành công | Gửi `GET http://localhost:5173/` | ✓ 200 |
| Health API & CSDL SQLite sẵn sàng | Gửi `GET http://localhost:5173/api/health` (`{"ok":true}`) | ✓ 200 |
| Đăng nhập 2 vai trò (`Sinh viên` & `Quản trị viên`) | `POST /api/auth/login` với `sinh-vien@demo.local` và `quan-tri-vien@demo.local` | ✓ 200 |
| Luồng chính tạo đồ án → Chat AI → Sinh Snapshot `v1` & lưu lại CSDL | `POST /api/v1/projects/init` (201) → `POST /chat` (200) → `POST /generate` (201) → `GET /workspace` xác nhận 1 snapshot bền vững | ✓ 201 |
| Dashboard Quản trị viên trả đúng thống kê | `GET /api/v1/admin/analytics/overview` với phiên `Quản trị viên` | ✓ 200 |

## Quay lui (rollback)

Để quay lui về phiên bản mã nguồn trước đó trên máy cục bộ: dừng tiến trình `npm run dev` (`Ctrl+C`), chạy `git checkout <commit-truoc>` hoặc `git revert HEAD`, sau đó chạy lại `npm run build` và `npm run dev`. Để khôi phục dữ liệu SQLite, chép tệp sao lưu `backend/data/iot102.db.bak` ghi đè về `backend/data/iot102.db` (hoặc chạy `npm run seed && node backend/src/seed.js` để nạp lại bộ dữ liệu mẫu ban đầu).

## Kịch bản demo

1. **Đăng nhập Sinh viên (`F-01`):** Mở `http://localhost:5173/dang-nhap`, đăng nhập bằng tài khoản demo `sinh-vien@demo.local` / `Demo@2026`. Khán giả thấy màn hình **Đồ án của tôi (S-02)** hiển thị hạn mức Quota miễn phí (`5` đồ án, `40` lượt chat/ngày, `5` lần sinh/đồ án) và danh sách đồ án theo từng trạng thái.
2. **Chọn chủ đề & khai báo linh kiện trường phát (`F-02`):** Nhấn **Tạo đồ án mới** sang **Khai báo đồ án (S-03)**, chọn chủ đề *Nhà thông minh chống cháy*, giữ mạch chính **ESP32 DevKit V1** (hoặc thử chọn **Arduino Uno R3** + **BLYNK** để thấy cảnh báo xung đột `BR-03`), giữ các linh kiện trường phát sẵn có (số lượng `0..20`) rồi bấm **Lưu & Bắt đầu chat AI**.
3. **Chat AI có dẫn dắt chốt Spec Card (`F-03`):** Tại **Chat AI & Spec Card (S-04)**, chọn gợi ý nhanh hoặc nhập `"Cảnh báo cháy bằng cảm biến khói MQ-2 và còi buzzer, thêm camera AI"` để thấy AI tự động đồng bộ chức năng lên **Spec Card** bên phải, ưu tiên đồ sẵn có và **từ chối mềm (`BR-08`)** camera AI ngoài kho. Bấm **Kiểm tra phần cứng** rồi bấm **Xác nhận chốt & Sinh giải pháp**.
4. **Xem hồ sơ mạch 4 tab & Tái sinh phiên bản (`F-04`, `F-05`):** Tự động chuyển sang **Hồ sơ mạch & Nối dây (S-05)**; xem **Tab 1 BOM** tách riêng *Linh kiện tận dụng sẵn có (`0 đ`)* và *Cần mua thêm (VND)*, thao tác **Tab 2 Sơ đồ nối dây 2D SVG + Checklist** (rê/tick bước cắm dây làm sáng dây chuẩn màu tương ứng trên mạch và kích hoạt hiệu ứng `lightup`), kiểm tra **Tab 3 Code `.ino`** (tải file `.ino` khớp 100% chân Output Gate) và **Tab 4 Hướng dẫn Blynk/Supabase Mức 1**. Nhấn **Chỉnh sửa & Tái sinh phiên bản mới** để quay lại sửa Spec Card và sinh bản `v2` kèm `diff_summary`.
5. **Quản trị viên vận hành hệ thống (`F-06`, `F-07`, `F-08`):** Đăng xuất và đăng nhập tài khoản demo `quan-tri-vien@demo.local` / `Demo@2026`. Khán giả thấy **Thống kê vận hành (S-08)** với bộ lọc ngày, 4 biểu đồ/KPI, bảng Top linh kiện cần mua thêm và hàng đợi **Nhu cầu ngoài kho** (`Camera AI`); mở **Kho linh kiện (S-06)** để thêm/lưu trữ mềm linh kiện (`ARCHIVED`) và **Chủ đề & Quota (S-07)** để cấu hình trần Quota miễn phí toàn hệ thống.
