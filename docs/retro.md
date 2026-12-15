# Nhìn lại dự án — IOT102 Studio

## Điều làm tốt

- Kiến trúc tách bạch **AI tư vấn nháp (`iot-ai.js`)** và **Rule Engine xác định (`hardware-engine.js`)** giúp giải quyết triệt để rủi ro LLM bịa chân GPIO, thiếu cảnh báo nguồn phụ 5V hoặc tính sai chi phí BOM.
- Sử dụng **SQLite tích hợp sẵn trong Node 24 (`node:sqlite`)** và **48 ca kiểm thử tích hợp/unit (`@spec REQ-01..REQ-20`)** + **22 attack probes** giúp cài đặt và kiểm chứng toàn bộ luồng từ đầu đến cuối ngay trên localhost mà không cần phụ thuộc cơ sở dữ liệu ngoài.
- Giao diện **Sơ đồ nối dây 2D SVG Hub-and-Spoke** liên kết trực tiếp với **Checklist cắm dây từng bước** mang lại trải nghiệm trực quan, đáp ứng cả màn hình desktop 1280px và mobile 375px.

## Điều chưa tốt

- Bộ lọc `biome lint .` toàn dự án báo một số lỗi ở các file vendor/kit sinh tự động (`kit.css`, `scripts/validators/*.mjs`) ngoài phạm vi màn hình tùy biến nên lệnh `npm run verify` gốc gặp cảnh báo từ phần vendor.
- Chức năng gọi LLM trực tiếp cần nạp `AI_API_KEY` thật khi triển khai; khóa `GEMINI_API_KEY` có sẵn trong shell hiện tại trả về HTTP 401 nên phiên bản chạy thử cục bộ hoạt động ở chế độ deterministic offline fallback.

## Hành động

- Bổ sung `.env.example` và hướng dẫn rõ cấu hình `AI_API_KEY` / `AI_MODEL` khi nhóm đánh giá muốn bật LLM trực tiếp — chủ dự án — trước khi đưa lên môi trường staging.
- Bổ sung loại trừ thư mục `scripts/validators` và file CSS vendor khi chốt cấu hình CI hoặc cập nhật `kit.css` theo chuẩn Biome 2.x — chủ dự án — sprint bảo trì đầu tiên.

## Lỗ hổng của bộ skill

- Bộ kiểm tra `ux.mjs conform` kiểm tra tĩnh trên `return (<main data-screen="...">)` đầu tiên của component React: nếu đặt early return cho trạng thái Loading/Error trước `return` chính, validator sẽ báo nhầm là màn hình bị stub (cần ghi chú rõ quy tắc đặt Loading/Error bên trong `<main data-screen="...">`).
- Bộ `walk.mjs` gắn tên action tiếng Việt (`Tải file code .ino`, `Xác nhận chốt`) với thuộc tính `data-motion` cố định (`save`, `approve`), nhưng không gợi ý sẵn giá trị `data-motion` chuẩn khi chuyển từ tab ẩn sang tab hiển thị mặc định.
