# Kiến trúc — IOT_project

## 1. Tổng quan

- **Công nghệ:** React + Vite (frontend/), Node.js + Express (backend/), SQLite qua `node:sqlite`.
- **Phần AI:** T1 — mô hình chỉ giải thích dữ liệu có sẵn; quyền, số liệu, trạng thái và tiền do code quyết định.
- **Quy mô dữ liệu:** 12 bảng, 2 vai trò (Sinh viên, Quản trị viên).

## 2. Bản đồ thư mục

| Đường dẫn | Việc | Được gọi |
|---|---|---|
| docs/data-model.txt | nguồn duy nhất của bảng và cột | sinh ra schema.sql, model.gen.js |
| backend/src/rules.js | quy tắc nghiệp vụ viết dạng dữ liệu: ai được làm gì, thứ tự trạng thái, trùng lịch | crud.js |
| backend/src/crud.js | thi hành quy tắc giống nhau cho mọi bảng | db.js, validate.js, audit.js |
| backend/src/routes.js | thao tác chạm nhiều bảng, báo cáo | db.js (tx), crud.js |
| backend/src/auth.js | phiên đăng nhập, vai trò lấy từ database | db.js |
| backend/src/ai.js | nơi duy nhất gọi mô hình ngôn ngữ | crud.js (chỉ đọc), db.js (lưu vết) |
| frontend/src/screens/S-xx.jsx | mỗi màn một file | components/, lib/ |
| frontend/src/components, lib | bảng, biểu mẫu, lịch, biểu đồ, gọi API | lib/ |

## 3. Chiều phụ thuộc

```text
data-model.txt → schema.sql + model.gen.js → rules.js → crud.js / routes.js → /api → screens
```

1. Màn hình không tự quyết định quyền: nó chỉ ẩn nút, máy chủ vẫn kiểm tra lại.
2. Chỉ db.js mở database; routes.js dùng `tx()` khi ghi từ hai bảng trở lên.
3. File *.gen.js, schema.sql, ux-access.json do máy sinh, không sửa tay.

## 4. Điều không được phá

1. Vai trò lấy từ phiên đăng nhập trên máy chủ, không lấy từ dữ liệu trình duyệt gửi lên.
2. Mỗi lần ghi đều có một dòng trong audit_logs; nhật ký chỉ thêm, không sửa, không xóa.
3. Bản ghi đã có lịch sử thì lưu trữ (archived_at), không xóa khỏi database.

## 5. Lệnh kiểm tra

```bash
npm run verify
```
