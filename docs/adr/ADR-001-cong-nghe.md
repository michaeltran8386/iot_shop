# ADR-001: Dùng React, Express và SQLite

- **Trạng thái:** Accepted
- **Ngày:** 2026-12-15

## Bối cảnh

Ràng buộc đã chốt: Ứng dụng Web responsive trên trình duyệt máy tính/di động; bản sản phẩm dựng trên React (Vite) + Express (Node.js) + SQLite tích hợp để chạy thử trực tiếp không cần cài DB ngoài (có thể chuyển sang PostgreSQL bằng schema generator). Tải dự kiến: Đáp ứng 500–2.000 tài khoản sinh viên/học kỳ, chịu tải >= 100 người dùng đồng thời (CCU) vào cao điểm chốt đồ án. Cần 12 bảng có khóa ngoại và phải chạy được ngay trên máy người chấm, không cài thêm máy chủ database.

## Các phương án đã cân nhắc

1. React + Express + SQLite — cài một lệnh, dữ liệu nằm trong một file; một tiến trình ghi tại một thời điểm.
2. React + Express + PostgreSQL — nhiều người ghi cùng lúc tốt hơn; phải cài và quản trị máy chủ riêng.
3. Lưu file JSON — nhanh lúc đầu; không có khóa ngoại, hỏng dữ liệu khi ghi đồng thời.

## Quyết định

Chọn SQLite cho bản này vì đủ ràng buộc (khóa ngoại, CHECK, UNIQUE, giao dịch) mà không cần cài gì. Lược đồ PostgreSQL sinh được từ cùng docs/data-model.txt nếu sau này cần.

## Hệ quả

- **Tốt:** một lệnh là chạy, sao lưu bằng cách chép một file.
- **Đánh đổi:** khi nhiều người ghi liên tục cùng lúc thì phải chuyển sang PostgreSQL và sửa các hàm truy vấn thành bất đồng bộ.
