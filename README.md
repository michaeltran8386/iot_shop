# IOT102 Studio

Cho sinh viên học IOT102, IOT102 Studio giúp tạo BOM, sơ đồ nối dây 2D và code `.ino` bằng cách chat AI chốt Spec Card kết hợp Rule Engine chia chân, thay cho việc tự đoán linh kiện và nối dây thủ công.

## Chạy

```bash
npm run setup
npm run seed
npm run dev
```

Mở http://localhost:5173. Lần chạy đầu tự tạo dữ liệu mẫu; `npm run seed` để nạp lại dữ liệu demo ban đầu.

AI: chép `.env.example` thành `.env` (hoặc `backend/.env`), điền `AI_API_KEY`, `AI_MODEL` và đặt `LLM_PROVIDER=live`. Không có khóa thì phần AI chạy bằng bộ luật & template xác định (offline), mọi luồng nghiệp vụ vẫn hoạt động đầy đủ.

## Kiểm tra

```bash
npm test
npm --prefix backend run eval
npm run typecheck
npm run build
```

## Tài khoản demo

Mật khẩu chung: `Demo@2026` (đổi bằng biến `DEMO_PASSWORD`).

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Sinh viên | sinh-vien@demo.local | `Demo@2026` |
| Sinh viên (nhóm 2) | sinhvien2@demo.local | `Demo@2026` |
| Quản trị viên | quan-tri-vien@demo.local | `Demo@2026` |

## Mã nguồn

| Thư mục | Nội dung |
|---|---|
| `backend/src/rules.js` | Quyền RBAC, chuyển trạng thái, biên số nhập vào (`BR-01`..`BR-16`) |
| `backend/src/hardware-engine.js` | Rule Engine kiểm WiFi (`BR-03`), chia chân GPIO/I2C/SPI (`BR-04`), cảnh báo tải nặng 5V (`BR-05`), Output Gate (`BR-06`), BOM 2 nhóm (`BR-07`) |
| `backend/src/iot-ai.js` | Chatbot AI dẫn dắt & từ chối mềm ngoài kho (`BR-08`), sinh code `.ino` + hướng dẫn Blynk/Supabase Mức 1 có vòng sửa lỗi Output Gate |
| `backend/src/routes.js` | API `/api/v1/*` thao tác đa bảng & báo cáo vận hành |
| `frontend/src/screens/S-xx.jsx` | 12 màn hình React khớp `docs/ux-blueprint.json` |
| `docs/data-model.txt` | Mô hình 12 bảng dữ liệu chuẩn |
