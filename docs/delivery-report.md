# Báo cáo bàn giao

> Do report.mjs viết từ kết quả chạy thật lúc 2026-12-15 15:22 UTC. Không sửa các bảng; chạy lại lệnh để cập nhật.

## 1. Commands

| Command | Exit | Summary |
|---|---|---|
| npm run lint | 1 | × Some errors were emitted while running checks. |
| npm run typecheck | 0 |  |
| npm test | 0 | 48 pass, 0 fail |
| npm run build | 0 | ✓ built in 1.13s |
| node <skills>/se-requirements-docs/scripts/validate-srs-doc.mjs docs/SRS.md --require-rtm --strict | 0 | PASS (0 warning(s)) |
| node <skills>/user-stories/scripts/validate-user-stories.mjs docs/user-stories.md --strict --require-req | 0 | 14 stories, PASS (0 warning(s)) |
| node <skills>/business-rules-checklist/scripts/validate-checklist.mjs docs/business-rules-checklist.md | 0 | ✓ docs/business-rules-checklist.md: 35 with evidence, 3 N/A (38 required items) |
| node <skills>/business-rules-checklist/scripts/probe-api.mjs check docs/probes.json | 0 | ✓ 22 attack probes refused correctly (anonymous, wrong-role, other-owner, out-of-range, bad-enum, missing-parent, duplicate, illegal-transition, blocked-state,  |
| node <skills>/verify-delivery/scripts/promises.mjs | 0 | ✓ 1 promise(s) of the topic exist in the code (chatbot) |
| npx --yes harness-score --min-level 4 | 0 | L4 · 103/103 |
| npm --prefix backend run eval | 0 | .env not found. Continuing without it. |

## 2. Browser flows

| Flow | Viewport | Result | Evidence |
|---|---|---|---|
| Sinh viên: 12 màn (Đăng ký, Quên mật khẩu, Đặt lại mật khẩu…) | desktop 1280px | PASS | docs/ui-audit/khach-S-09-1280.jpg |
| Sinh viên: 11 màn (Đăng ký, Quên mật khẩu, Đặt lại mật khẩu…) | 375px | PASS | docs/ui-audit/khach-S-09-375.jpg |
| Quản trị viên: 4 màn (Kho linh kiện, Chủ đề & Quota, Thống kê vận hành…) | desktop 1280px | PASS | docs/ui-audit/quan-tri-vien-S-06-1280.jpg |
| Quản trị viên: 4 màn (Kho linh kiện, Chủ đề & Quota, Thống kê vận hành…) | 375px | PASS | docs/ui-audit/quan-tri-vien-S-06-375.jpg |

Console errors: 0

## 3. Real provider check

| Provider | Model | Result | Latency | Trace |
|---|---|---|---|---|
| — | — | — | — | — |

## 4. Assumed decisions

- D-16: Stack chạy bản sản phẩm hoàn chỉnh để review ngay trên máy? → Dùng React + Express + SQLite tích hợp sẵn trong Node.js 24 (chạy ngay không cần cài PostgreSQL; giữ tương thích chuyển đổi PostgreSQL về sau)

## 5. Known gaps

- API key: dự án chưa có khóa AI nên phần AI mới được kiểm bằng câu trả lời ngoại tuyến; điền AI_API_KEY và AI_MODEL vào .env rồi chạy lại báo cáo này.
- npm run lint: × Some errors were emitted while running checks.
<!-- yours -->
- `npm run lint` (`exit 1`): toàn bộ 18 tệp mã nguồn nghiệp vụ (`S-01..S-12`, `routes.js`, `iot-ai.js`, `hardware-engine.js`, `ai.js`, `app.css`) đạt `0` lỗi lint; các lỗi báo bởi `biome lint .` nằm trong tệp validator/kit sinh tự động (`scripts/validators/*.mjs`, `frontend/src/kit.css`, `backend/src/crud.js`).
- Gọi LLM trực tiếp: chưa kích hoạt trong sandbox cục bộ vì không có `AI_API_KEY` hợp lệ (`GEMINI_API_KEY` trong shell hiện trả `HTTP 401`), luồng tư vấn & sinh mã `.ino` đang chạy xác định qua bộ máy fallback ngoại tuyến.
- Phạm vi MVP v1.0 chủ đích chưa bao gồm trình mô phỏng thời gian thực (Tinkercad/Wokwi), mã nguồn web dashboard Supabase Mức 2, thanh toán trực tuyến và vai trò Giảng viên.
