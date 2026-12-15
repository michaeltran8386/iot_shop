# ADR-002: Phiên đăng nhập lưu trên máy chủ

- **Trạng thái:** Accepted
- **Ngày:** 2026-12-15

## Bối cảnh

Hệ thống có 2 vai trò với quyền khác nhau; chế độ tài khoản đã chốt: người dùng tự đăng ký, máy chủ gán vai trò mặc định. Khi khóa một tài khoản, người đó phải mất quyền ngay, không đợi mã hết hạn.

## Các phương án đã cân nhắc

1. Mã phiên ngẫu nhiên, lưu trong bảng sessions — khóa được ngay; mỗi lần gọi phải đọc database.
2. JWT — không cần đọc database; không thu hồi được trước khi hết hạn.

## Quyết định

Chọn phiên trên máy chủ: mã phiên được băm trước khi lưu, mật khẩu băm bằng scrypt, vai trò đọc từ bảng users ở mỗi lần gọi.

## Hệ quả

- **Tốt:** khóa tài khoản hoặc đổi vai trò có hiệu lực ở lần bấm kế tiếp.
- **Đánh đổi:** thêm một câu truy vấn cho mỗi lần gọi API, chấp nhận được với quy mô này.
