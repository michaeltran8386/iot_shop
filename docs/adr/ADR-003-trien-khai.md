# ADR-003: Một tiến trình phục vụ cả API và giao diện

- **Trạng thái:** Accepted
- **Ngày:** 2026-12-15

## Bối cảnh

Nhóm cần mở được sản phẩm bằng một địa chỉ khi demo, và chuyển được lên máy chủ khác trong vòng 1 giờ nếu cần.

## Các phương án đã cân nhắc

1. Express phục vụ luôn frontend/dist — một cổng, một tiến trình, không lo CORS; API và giao diện khởi động lại cùng nhau.
2. Tách frontend lên CDN — tải nhanh hơn khi người dùng ở xa; phải cấu hình CORS giữa hai miền.

## Quyết định

Chọn một tiến trình: `npm run build` rồi `npm start` là đủ để chạy ở bất kỳ máy nào có Node.js 22.13 trở lên.

## Hệ quả

- **Tốt:** ít thứ phải cấu hình nên ít lỗi lúc demo.
- **Đánh đổi:** muốn nhiều máy chủ chạy song song thì phải chuyển sang PostgreSQL và nơi lưu tệp dùng chung.
