# iot-shop-nexus — IOT102 Studio & Knowledge Base

Nền tảng Web AI Tư vấn & Tự động Sinh Hồ sơ Giải pháp Đồ án IOT102 (FPT University) kết hợp kho tri thức linh kiện (`iot-knowledge-base`) trên PostgreSQL (Neon).

Cho sinh viên học IOT102, **IOT102 Studio** giúp tạo BOM, sơ đồ nối dây 2D và code `.ino` bằng cách chat AI chốt Spec Card kết hợp Rule Engine chia chân, thay cho việc tự đoán linh kiện và nối dây thủ công.

## Chạy Website (IOT102 Studio)

```bash
npm run setup
npm run seed
npm run dev
```

Mở http://localhost:5173. Khi chưa đặt `DATABASE_URL`, backend tự chạy SQLite cục bộ; `npm run seed` nạp lại dữ liệu demo ban đầu.

### Chuyển sang Neon PostgreSQL (dùng chung với `iot-knowledge-base`)

1. Chép `.env.example` thành `backend/.env`, điền `DATABASE_URL=postgresql://...` lấy từ Neon Console (giữ nguyên schema `kb` của kho tri thức; 12 bảng Web tự tạo an toàn trong `public` từ `backend/src/schema.postgres.sql`).
2. Nạp dữ liệu khởi tạo cho Web:
   ```bash
   npm --prefix backend run seed:init
   # hoặc `npm run seed` nếu muốn reset sạch các bảng Web
   ```
3. Đưa linh kiện từ kho `kb` vào web (chạy được cả khi dùng SQLite, lúc đó dữ liệu lấy từ `iot-knowledge-base/normalized/*.jsonl`):
   ```bash
   npm --prefix backend run sync:kb -- --include-needs-review
   ```
   Toàn bộ dữ liệu `kb` hiện ở trạng thái `needs_review`; bỏ `--include-needs-review` thì chỉ nhận linh kiện đã `verified`.

Trong 64 linh kiện của kho, 27 module cắm dây được đưa vào web. 37 món còn lại (board ngoài phạm vi, IC và linh kiện rời, động cơ cần mạch lái, thiết bị 12V...) được lệnh trên liệt kê kèm lý do. Cách nối từng chân nằm ở `backend/src/kb-modules.js`; điện áp, dòng và địa chỉ I2C luôn đọc từ kho. Giá của các món này chưa có, Quản trị viên nhập ở màn Kho linh kiện.

AI: điền `AI_API_KEY`, `AI_MODEL` và đặt `LLM_PROVIDER=live` trong `backend/.env`. Không có khóa thì phần AI chạy bằng bộ luật & template xác định (offline), mọi luồng nghiệp vụ vẫn hoạt động đầy đủ.

## Đăng nhập Google

1. Mở [Google Cloud Console](https://console.cloud.google.com/apis/credentials), tạo project, cấu hình **OAuth consent screen** (loại *External*, chỉ cần `openid`, `email`, `profile`).
2. Tạo **OAuth client ID** loại *Web application*. Ở **Authorized JavaScript origins** thêm `http://localhost`, `http://localhost:5173` và tên miền thật khi đưa lên mạng. Không cần redirect URI, không cần client secret.
3. Đặt `GOOGLE_CLIENT_ID=...` trong `backend/.env` rồi khởi động lại backend. Bỏ trống thì trang đăng nhập chỉ có email + mật khẩu.

Chỉ nhận mail `@fpt.edu.vn` và `@gmail.com`. Sinh viên khai MSSV khi đăng ký; MSSV trùng thì gửi báo cáo kèm ảnh thẻ sinh viên, Quản trị viên xử lý ở màn **Duyệt MSSV**. Ảnh minh chứng nằm ở `backend/data/private/` (không có trong git, không mở được qua `/uploads`) và bị xóa khi xử lý xong.

### Việc còn lại của phần này

- [ ] Tạo OAuth Client ID theo 3 bước trên. Khi ứng dụng còn ở chế độ *Testing*, thêm email người thử vào **Audience → Test users**; cho sinh viên dùng thật thì bấm **Publish app**.
- [ ] Đăng nhập thử bằng một Gmail và một mail `@fpt.edu.vn` thật: trường có chặn ứng dụng ngoài không, phần trước `@` có chứa MSSV không (đang dùng để điền sẵn MSSV).
- [ ] Chạy thử với Neon (`DATABASE_URL`): mới kiểm tra trên SQLite. Backend tự tạo 5 bảng mới, không sửa bảng cũ.
- [ ] Chốt quyết định D-19 trong `docs/decisions.md` (đang là ASSUMED): định dạng MSSV, tối đa 4 ảnh mỗi báo cáo, 3 báo cáo trong 30 ngày.

Tài khoản sinh viên có từ trước phải khai MSSV ở lần đăng nhập tới mới tạo được đồ án mới.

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

Web chưa có máy chủ gửi email: khi bấm "Quên mật khẩu", liên kết đặt lại được in ở cửa sổ đang chạy backend (dòng `[mail]`), không trả về trình duyệt. Với `NODE_ENV=production`, liên kết không được in ra.

## Cấu trúc repo

| Đường dẫn | Nội dung |
|---|---|
| `backend/` | Express API, Dual-mode DB (`db.js` SQLite/Neon PG), Rule Engine (`hardware-engine.js`), Guided AI (`iot-ai.js`), KB Sync (`sync-kb.js`) |
| `frontend/` | 14 màn hình React khớp `docs/ux-blueprint.json` |
| `docs/` | Tài liệu phân tích, SRS, User Stories, Architecture, Decisions, UX Blueprint |
| [doc/bao-cao-tinh-trang-data.md](doc/bao-cao-tinh-trang-data.md) | Báo cáo đầy đủ về tình trạng data |
| [iot-knowledge-base](iot-knowledge-base) | Data gốc (64 linh kiện, 482 chân, 45 rules), SQL tạo bảng `kb`, script kiểm tra và firmware mẫu |

Cách sửa và nạp data `kb` nằm trong [iot-knowledge-base/README.md](iot-knowledge-base/README.md).

## Tình hình dữ liệu `iot-knowledge-base` trên Neon (`kb`)

Cập nhật ngày 15/12/2026: 64 linh kiện, 326 thông số kỹ thuật, 482 chân, 45 quy tắc kỹ thuật, 19 mạch mẫu, 18 firmware mẫu, 89 nguồn tài liệu (chủ yếu ở trạng thái `needs_review` chờ rà soát, còn 39 mục tồn đọng — xem [doc/bao-cao-tinh-trang-data.md](doc/bao-cao-tinh-trang-data.md)).

## Quy ước commit

```text
[dd/MM/yyyy][tên]nội dung
```

Ví dụ:

```text
[15/12/2026][Duyhoang1004]thêm báo cáo tình trạng data
```

Không commit mật khẩu, API key hoặc connection string của database.
