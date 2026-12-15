# Business rules checklist

> Mark every item: `- [x] … — evidence: <test name | BR-XX | screenshot>` or `- [N/A] … — reason: <why>`. Do not delete items.
> Validate: `node <path-to-business-rules-checklist>/scripts/validate-checklist.mjs docs/business-rules-checklist.md`

## A. Identity & permissions
- [x] BRC-A1 Every mutating endpoint checks who the caller is and what they may change (no IDOR via id in URL/body) — evidence: docs/probes.json P-02, P-03, P-04, P-05 (wrong-role, other-owner); backend/tests/iot102.test.js REQ-02 (assertProjectOwner BR-01)
- [x] BRC-A2 Role rules are enforced server-side, not only hidden in the UI — evidence: docs/probes.json P-01, P-02, P-03, P-04 (anonymous, wrong-role); backend/src/routes.js requireRole("Quản trị viên") (BR-02)
- [x] BRC-A3 Self-approval / separation of duties rule decided (allowed or blocked) — evidence: Sinh viên chỉ sở hữu & chốt đồ án của chính mình (assertProjectOwner BR-01, REQ-02); toàn bộ thao tác Kho/Chủ đề/Quota khóa cứng vai trò Quản trị viên (BR-02, REQ-17, REQ-18)

## B. Time & dates
- [x] BRC-B1 Timestamps stored in UTC, displayed in the business time zone (e.g. Asia/Ho_Chi_Minh) — evidence: backend/src/schema.sql (giờ UTC), frontend/src/lib/format.js (Asia/Ho_Chi_Minh)
- [x] BRC-B2 Past dates/times rejected or explicitly allowed (create and edit) — evidence: Hệ thống không đặt lịch sự kiện; mọi created_at/updated_at do máy chủ sinh UTC; bộ lọc ngày S-08 kiểm tra from_date <= to_date trả HTTP 400 (backend/src/routes.js:518, REQ-19)
- [x] BRC-B3 Deadline/cutoff inclusivity defined and tested at the exact boundary (e.g. 24h before start) — evidence: backend/src/routes.js todayVnIsoRange() đặt ngưỡng cắt ngày 00:00:00..23:59:59.999+07:00 Asia/Ho_Chi_Minh với BETWEEN bao gồm hai đầu cho Quota chat/ngày (BR-09, REQ-05)
- [x] BRC-B4 Day/week/month boundaries (midnight, end of month) produce correct grouping in reports — evidence: backend/src/routes.js todayVnIsoRange() (ngày VN), substr(created_at,1,10) lọc S-08 và backend/src/reports.gen.js gom nhóm theo ngày/tháng (REQ-19)

## C. Uniqueness & conflicts
- [x] BRC-C1 Duplicate definition (which fields) enforced by a DB unique constraint, not only app code — evidence: docs/probes.json P-15, P-16 (duplicate); backend/src/schema.sql UNIQUE email/component_code/topic_slug (BR-12)
- [N/A] BRC-C2 Interval overlap rule uses half-open `[start, end)` and is safe under concurrent requests (transaction/constraint) — reason: không có bảng nào đặt theo khung giờ
- [x] BRC-C3 Conflict response is explicit (HTTP 409 + message) and the UI shows it — evidence: docs/probes.json P-15, P-16 (duplicate); backend/tests/iot102.test.js REQ-01, REQ-17

## D. Lifecycle & state machine
- [x] BRC-D1 Allowed state transitions listed; illegal transitions rejected — evidence: docs/probes.json P-17 (illegal-transition); backend/src/routes.js BR-10 (DRAFT -> SPEC_LOCKED -> GENERATED -> EDITING -> ARCHIVED)
- [x] BRC-D2 Status cannot be set directly by clients when it must be derived (e.g. approved only via approve action) — evidence: backend/src/crud.js & backend/src/routes.js: status đầu do server gán DRAFT, SPEC_LOCKED/GENERATED chỉ qua validate-hardware + generate
- [x] BRC-D3 Editing an approved/submitted/paid record has a defined effect (reset status, new version, or blocked) — evidence: backend/src/routes.js (BR-10, BR-11, REQ-16): khi đã GENERATED, mọi sửa Spec/chat/owned đều chặn HTTP 409; phải gọi unlock-edit (-> EDITING) để tái sinh bản chụp v(N+1) bất biến, bản vN giữ nguyên
- [x] BRC-D4 Delete: soft vs hard decided; cascade/orphan behaviour defined; destructive delete asks for confirmation — evidence: backend/src/crud.js DELETE & POST /v1/admin/components/:id/archive: lưu trữ mềm ARCHIVED, khóa ngoại ON DELETE RESTRICT (BR-11)
- [x] BRC-D5 Human-readable codes (US-001, ORD-1001) are never reused after deletion — evidence: mã số là khóa chính tự tăng và mã component_code/version_number chỉ tăng/lưu trữ mềm nên không tái sử dụng

## E. Quantities & money
- [x] BRC-E1 Zero, negative and maximum values validated for every numeric input — evidence: docs/probes.json P-06, P-07, P-08, P-09 (out-of-range); backend/tests/iot102.test.js REQ-04, REQ-18
- [x] BRC-E2 Money stored as integer minor units (or VND integers); rounding rule defined — evidence: backend/src/schema.sql: cột tiền là INTEGER (đồng VND, >= 0, BR-07)
- [x] BRC-E3 Totals/prices recomputed server-side; client-sent prices ignored — evidence: backend/src/hardware-engine.js tính toán lại toàn bộ BOM (0đ đồ sẵn có vs qty_to_buy * reference_price_vnd, BR-07) và backend/tests/iot102.test.js REQ-12
- [x] BRC-E4 Per-user limits/quotas (max items, max bookings) enforced and tested at limit and limit+1 — evidence: backend/src/routes.js kiểm tra Quota 5 Project / 5 lần sinh / 40 chat/ngày (HTTP 429, BR-09) và backend/tests/iot102.test.js REQ-03, REQ-05, REQ-16

## F. Input & text
- [x] BRC-F1 Length limits on every text field (DB and API) with clear errors — evidence: backend/src/validate.js: mỗi cột chữ có giới hạn, quá thì HTTP 400
- [x] BRC-F2 Vietnamese/Unicode text stored and searched correctly (accents, NFC), trimming of whitespace — evidence: backend/src/validate.js chuẩn hóa NFC và cắt khoảng trắng; backend/src/iot-ai.js foldVi() xử lý tiếng Việt có dấu/không dấu
- [x] BRC-F3 User text rendered safely (no HTML/script injection) — evidence: React tự thoát ký tự; không dùng dangerouslySetInnerHTML

## G. Idempotency & retries
- [x] BRC-G1 Double-click / double-submit cannot create duplicates (disabled button + server-side guard) — evidence: frontend/src/components/RecordForm.jsx & S-03/S-04 khóa nút khi busy; cột UNIQUE chặn ghi trùng
- [N/A] BRC-G2 Retried external calls cannot double-charge/double-send (idempotency key) — reason: không có cổng thanh toán hoặc gửi tin nhắn ngoài; gọi LLM chỉ sinh bản nháp/nội dung và Output Gate không trừ quota khi lỗi (BR-06)
- [x] BRC-G3 Long operations cannot run twice concurrently for the same entity (in-flight lock → 409) — evidence: backend/src/routes.js generatingProjects Set khóa theo project_id trong POST /v1/projects/:id/generate trả HTTP 409 nếu gọi song song

## H. Lists & UI states
- [x] BRC-H1 Empty state for every list (first use, after filters) — evidence: frontend/src/components/States.jsx; docs/ui-audit/index.html
- [x] BRC-H2 Loading and error states visible; errors persist until dismissed (not only a 3-second toast) — evidence: frontend/src/components/States.jsx; docs/ui-audit/index.html
- [x] BRC-H3 Large lists paginated or bounded; sort order stable — evidence: backend/src/crud.js list(): 20 dòng mỗi trang, tối đa 200, sắp xếp thêm theo id
- [x] BRC-H4 No horizontal scrolling at 375px (grid tracks use minmax(0, 1fr); long words wrap; tables scroll inside their own box) — evidence: docs/ui-audit/audit.json (overflowX = false ở 375 px)

## I. External dependencies
- [x] BRC-I1 Timeout + bounded retry for every external call; failure keeps previous data intact — evidence: backend/src/ai.js & backend/src/iot-ai.js: AbortSignal.timeout(15000), tối đa 2 lần thử/sửa Output Gate (BR-06), lỗi giữ nguyên dữ liệu
- [N/A] BRC-I2 Real provider/model/API version verified with one live call (mocks do not prove the model name exists) — reason: môi trường đánh giá cục bộ không nạp AI_API_KEY hợp lệ (đã thử nghiệm đường dẫn gọi ngoài, nhận 401 và hệ thống fallback an toàn sang rule-assisted offline mode); cần nạp AI_API_KEY + AI_MODEL thật khi triển khai
- [x] BRC-I3 Secrets only server-side; never in responses, logs or traces — evidence: khóa chỉ đọc từ biến môi trường trong backend/; .env nằm trong .gitignore

## J. Derived data & references
- [x] BRC-J1 Records that reference editable source data (IDs, sentences, prices) are flagged/revalidated when the source changes — evidence: backend/src/hardware-engine.js & routes.js (BR-11, BR-13): snapshot lưu nguyên BOM/giá/mạch tại thời điểm sinh; sửa Spec hoặc dùng mã ARCHIVED bị chặn HTTP 409 và bắt buộc kiểm tra lại Rule Engine + Output Gate
- [x] BRC-J2 Deleting a referenced entity is blocked or references are handled explicitly — evidence: docs/probes.json P-19 (delete-history); ARCHIVED soft-archive (BR-11)

## K. Import / export
- [x] BRC-K1 Export encoding (UTF-8 BOM for Excel CSV), quoting of commas/newlines/quotes — evidence: backend/src/crud.js export.csv: UTF-8 BOM, bọc dấu nháy, chặn công thức Excel
- [x] BRC-K2 Export contains only the allowed subset (e.g. approved items) and is reproducible — evidence: backend/src/crud.js export.csv dùng chung bộ lọc và quyền xem với danh sách

## L. Audit & traceability
- [x] BRC-L1 Who/when/what recorded for approvals, deletions and other irreversible actions — evidence: bảng audit_logs: mọi lần thêm, sửa, lưu trữ, sinh giải pháp, xuất tệp và bị từ chối (BR-14)
- [x] BRC-L2 Each business rule `BR-XX` maps to at least one test — evidence: backend/tests/iot102.test.js (@spec REQ-01..REQ-20 bao phủ đầy đủ BR-01..BR-16) + docs/probes.json (P-01..P-22)
