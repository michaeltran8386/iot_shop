# Tài liệu Đặc tả Yêu cầu Phần mềm (SRS)
## Nền tảng Web AI Tư vấn & Tự động Sinh Hồ sơ Giải pháp Đồ án IOT102 (FPT University)

- **Phiên bản:** 1.0 (Baseline bàn giao cho Đội Phát triển Phần mềm)
- **Trạng thái:** Đã xác nhận nghiệp vụ (`CONFIRMED`)
- **Đối tượng đọc tài liệu:** Đội Backend, Đội Frontend, Kỹ sư tích hợp AI/LLM, QA/Tester, Product Owner
- **Tài liệu liên quan:** [ba-brief.md](./ba-brief.md) · [decisions.md](./decisions.md) · [technical-spec.md](./technical-spec.md) · [user-stories.md](./user-stories.md)

---

## 1. Tầm nhìn, Mục tiêu Kinh doanh & Phạm vi Dự án

### 1.1 Bối cảnh bài toán
Trong học phần **IOT102** tại Đại học FPT, sinh viên làm đồ án tổng kết theo nhóm với các chủ đề ứng dụng thực tế (Nhà thông minh, Sào phơi đồ thông minh, Bãi đỗ xe thông minh, Vườn tưới cây thông minh, Thùng rác thông minh). Sau khi nhóm đăng ký chủ đề, nhà trường/giảng viên thường phát một mạch vi điều khiển trung tâm (`Arduino Uno R3`, `ESP8266 NodeMCU`, hoặc `ESP32 DevKit`) cùng một số linh kiện cơ bản; các linh kiện còn thiếu sinh viên tự mua bổ sung bên ngoài.

Khó khăn lớn nhất của sinh viên chuyên ngành Phần mềm khi làm đồ án IOT102 là:
1. Không biết ánh xạ từ ý tưởng chức năng sang danh sách cảm biến/thiết bị chấp hành tương thích với mạch trường đã phát.
2. Đấu nối sai chân GPIO, gán trùng chân, cắm nhầm chân cấm của ESP8266/ESP32 hoặc thiếu nguồn phụ 5V ngoài cho tải nặng (bơm nước, quạt, nhiều động cơ servo) gây treo hoặc hỏng mạch.
3. Gặp bế tắc khi ghép code `.ino` cho nhiều cảm biến hoạt động đồng thời và khi cấu hình điều khiển từ xa qua **Blynk** hoặc **Web kết nối Supabase**.

Nền tảng này giải quyết trọn vẹn bài toán trên thông qua quy trình khép kín: **Chọn chủ đề & Khai báo đồ trường phát → Chat AI có dẫn dắt chốt Bảng phương án (Spec Card) → Kiểm tra phần cứng & Phân bổ chân bằng Rule Engine xác định → Tự động sinh BOM tách nhóm + Sơ đồ nối dây 2D kèm Checklist cắm dây + Code `.ino` + Hướng dẫn Blynk/Supabase**.

### 1.2 Mục tiêu kinh doanh định lượng (Business Objectives)

| Mã | Mục tiêu kinh doanh | Thước đo nghiệm thu (KPI) |
|---|---|---|
| **BO-01** | Rút ngắn thời gian lên thiết kế kỹ thuật và chuẩn bị linh kiện đồ án IOT102 cho sinh viên FPT | Sinh viên hoàn tất từ bước chọn chủ đề tới bước nhận trọn bộ BOM + Sơ đồ nối dây + Code `.ino` trong `<= 15 phút` |
| **BO-02** | Triệt tiêu lỗi AI bịa phần cứng (Hardware Hallucination) làm sai chân cắm hoặc thiếu nguồn | `100%` sơ đồ nối chân và code `.ino` xuất ra chỉ sử dụng linh kiện ACTIVE trong Kho linh kiện chuẩn và vượt qua bộ kiểm định chân/nguồn của Rule Engine (`0` xung đột chân GPIO) |
| **BO-03** | Tối ưu chi phí mua linh kiện thực tế cho nhóm sinh viên | `100%` bảng BOM tách biệt chính xác nhóm linh kiện đã có sẵn (`0 VND`) và nhóm linh kiện cần mua thêm kèm tổng chi phí dự kiến |
| **BO-04** | Xây dựng tệp người dùng và dữ liệu nhu cầu linh kiện để chuẩn bị thương mại hóa (bán giải pháp / bán combo linh kiện) ở giai đoạn 2 | Thu thập thống kê thời gian thực về tỷ lệ chốt giải pháp, Top chủ đề, Top linh kiện sinh viên phải mua thêm và danh sách nhu cầu ngoài kho trên Admin Dashboard |

### 1.3 Phạm vi Hệ thống (Scope IN & Scope OUT)

#### Trong phạm vi bản v1.0 (Scope IN)
1. **Xác thực & Quản lý Project cá nhân (`F-01`):** Đăng ký/đăng nhập cho Sinh viên qua Google OAuth 2.0 và Email + mật khẩu; phân quyền RBAC 2 vai trò (`STUDENT`, `ADMIN`); quản lý danh sách Project cá nhân và hạn mức Quota.
2. **Chọn chủ đề & Khai báo linh kiện sẵn có (`F-02`):** Chọn Chủ đề mẫu IOT102 hoặc chủ đề tự nhập; khai báo mạch vi điều khiển chính (`Arduino Uno R3`, `ESP8266 NodeMCU`, `ESP32 DevKit`) và số lượng từng linh kiện nhóm đang có sẵn (đồ trường phát).
3. **Chatbot AI tư vấn có khung dẫn dắt & Bảng phương án chốt — Spec Card (`F-03`):** Hội thoại theo mô hình `[Tín hiệu đầu vào → Điều kiện xử lý → Hành động đầu ra + Chế độ Offline/Blynk/Supabase]`; ưu tiên tận dụng đồ sẵn có; từ chối mềm linh kiện ngoài kho kèm gợi ý thay thế và ghi log nhu cầu; đồng bộ trực tiếp lên Spec Card.
4. **Rule Engine kiểm tra phần cứng & Sinh bộ hồ sơ giải pháp (`F-04`):**
   - Kiểm tra tương thích WiFi/Cloud của mạch, phân bổ chân GPIO/Analog/PWM/I2C/SPI xác định, kiểm tra dòng tải & tự chèn cảnh báo/module Nguồn phụ 5V ngoài.
   - Xuất **Bảng BOM tách 2 nhóm** (`Tận dụng sẵn có` và `Cần mua thêm` kèm giá tham khảo VND và link mua).
   - Xuất **Sơ đồ nối chân 2D trực quan theo màu dây** giữa Board và các Module kèm **Bảng Checklist hướng dẫn cắm dây từng bước** có ô đánh dấu hoàn thành.
   - Sinh **Mã nguồn firmware `.ino`** khớp `100%` bảng chân cố định + giải thích cấu hình.
   - Sinh **Tài liệu hướng dẫn cấu hình điều khiển từ xa Mức 1** (cài đặt Virtual Pin/Datastream trên Blynk hoặc hướng dẫn kết nối Web với bảng dữ liệu Supabase).
5. **Chỉnh sửa & Tái sinh phiên bản giải pháp — Regenerate (`F-05`):** Mở khóa chỉnh sửa trên cùng Project, sinh bản chụp Snapshot phiên bản mới (`v2..v5`) và hiển thị bảng đối chiếu thay đổi (diff BOM và chân cắm) so với phiên bản liền trước.
6. **Phân hệ Quản trị viên (`F-06`, `F-07`, `F-08`):** Quản lý Kho linh kiện chuẩn IOT102 (thông số chân/nguồn, giá, link mua, xóa mềm `ARCHIVED`); quản lý Chủ đề mẫu & Cấu hình Quota miễn phí; xem Dashboard 4 nhóm chỉ số thống kê vận hành & nhu cầu linh kiện.

#### Ngoài phạm vi bản v1.0 (Scope OUT — Đã chốt với Product Owner)
1. **Không làm trình mô phỏng mạch điện tử chạy tương tác thời gian thực** kiểu Tinkercad hoặc Wokwi (chỉ hiển thị sơ đồ nối chân 2D tĩnh/trực quan và bảng hướng dẫn cắm dây).
2. **Không tự động sinh bộ mã nguồn Web Dashboard kết nối Supabase (Mức 2)** ở bản v1.0 (đưa vào lộ trình mở rộng Phase 2; bản v1.0 chỉ dừng ở Mức 1: sinh code vi điều khiển gửi/nhận dữ liệu mạng và tài liệu hướng dẫn cấu hình Blynk / Supabase).
3. **Không tích hợp cổng thanh toán trực tuyến / khóa Paywall thu phí** ở bản v1.0 (chạy miễn phí kèm giới hạn Quota để thu hút người dùng trước, bật thu phí bán giải pháp ở Phase 2).
4. **Không có vai trò Giảng viên** chấm bài hoặc phê duyệt đề tài trên hệ thống.
5. **Không hỗ trợ vi điều khiển ngoài 3 dòng mạch chuẩn trường phát** (chưa hỗ trợ STM32, Raspberry Pi, Arduino Mega ở bản v1.0).

---

## 2. Phân lớp Người dùng & Ràng buộc Thiết kế

### 2.1 Phân lớp Người dùng (User Classes)

| Vai trò | Mã RBAC | Mô tả & Đặc điểm sử dụng | Quyền hạn chính |
|---|---|---|---|
| **Sinh viên** | `STUDENT` | Sinh viên Đại học FPT đang học môn IOT102 (cá nhân hoặc đại diện nhóm 3–5 thành viên), hiểu cơ bản lập trình nhưng ít kinh nghiệm đấu nối điện tử | Tự đăng ký/đăng nhập; tạo tối đa `5` Project; khai báo đồ trường phát; chat AI chốt Spec Card; sinh/tái sinh giải pháp tối đa `5` lần/Project; tick checklist cắm dây; xem/tải code `.ino`, BOM và hướng dẫn của chính mình |
| **Quản trị viên** | `ADMIN` | Chủ sản phẩm (Product Owner) hoặc nhân sự vận hành kỹ thuật nắm vững phần cứng môn IOT102 | Tài khoản khởi tạo nội bộ; toàn quyền CRUD/lưu trữ mềm Kho linh kiện chuẩn và Chủ đề mẫu; cấu hình tham số Quota toàn cục; xem Dashboard thống kê và xử lý danh sách nhu cầu linh kiện ngoài kho |

### 2.2 Ràng buộc Thiết kế & Vận hành (Design Constraints)

- **CON-01 (Kiến trúc tham chiếu):** Hệ thống phát triển dưới dạng Web Application responsive (Desktop `>= 1280px` và Mobile `>= 375px`), kiến trúc tham chiếu gồm Frontend `Next.js / React (TypeScript)`, Backend API `Node.js / TypeScript`, Cơ sở dữ liệu quan hệ `PostgreSQL` (sử dụng `JSONB` cho sơ đồ chân và Snapshot) và tích hợp LLM hỗ trợ `Structured JSON Output`.
- **CON-02 (Ranh giới AI và Thuật toán xác định):** LLM không được phép tự chọn hoặc tự gán số chân GPIO vật lý. Việc kiểm tra tương thích mạch, phân bổ chân GPIO/Analog/PWM/I2C/SPI và tính toán dòng tải nguồn điện bắt buộc thực hiện bằng thuật toán xác định (`Deterministic Hardware Rule Engine`) trên Backend.
- **CON-03 (Nguồn sự thật về linh kiện):** Mọi giải pháp sinh ra chỉ được phép tham chiếu tới các bản ghi linh kiện có trạng thái `ACTIVE` trong bảng `iot_components` do `ADMIN` quản lý.
- **CON-04 (Tiền tệ & Ngôn ngữ):** Toàn bộ giao diện người dùng, giải thích code, bảng hướng dẫn cắm dây sử dụng **Tiếng Việt**; giá linh kiện và tổng chi phí dự kiến lưu trữ, tính toán bằng **số nguyên VND**.
- **CON-05 (Bảo vệ chi phí vận hành AI):** Toàn bộ endpoint có gọi LLM bắt buộc đặt dưới lớp kiểm soát hạn mức (`Quota & Rate Limiter`) theo tài khoản và theo ngày trước khi gửi request tới nhà cung cấp LLM.

---

## 3. Danh mục Quy tắc Nghiệp vụ (Business Rules Catalog — Chuẩn 5 nhóm Wiegers)

> Mỗi quy tắc nghiệp vụ được định nghĩa duy nhất tại bảng này và được tham chiếu trực tiếp bởi các Yêu cầu Chức năng (`FR-XX`) và Use Case (`UC-XX`).

| Mã quy tắc | Phân loại Wiegers | Luồng áp dụng | Nội dung quy tắc nghiệp vụ (Kiểm chứng được) |
|---|---|---|---|
| **BR-01** | Constraint | `F-01`, `F-05` | **Quyền sở hữu dữ liệu Project:** Sinh viên chỉ được phép xem, chỉnh sửa và tái sinh các Project có `owner_user_id` trùng với định danh phiên đăng nhập của chính mình; mọi truy vấn tới Project của tài khoản khác bị từ chối với mã `HTTP 403`. |
| **BR-02** | Constraint | Toàn hệ thống | **Phân quyền quản trị RBAC:** Chỉ tài khoản có vai trò `ADMIN` xác thực từ phiên máy chủ mới được gọi các API thêm/sửa/lưu trữ Kho linh kiện, Chủ đề mẫu, Cấu hình Quota và Thống kê quản trị; tài khoản `STUDENT` gọi các API này bị từ chối với mã `HTTP 403`. |
| **BR-03** | Constraint | `F-04`, `F-05` | **Tương thích kết nối WiFi/Cloud:** Nếu Spec Card có chế độ điều khiển là `BLYNK` hoặc `SUPABASE_WEB` nhưng mạch Vi điều khiển đang chọn có thuộc tính `has_builtin_wifi = false` (`Arduino Uno R3`), hệ thống bắt buộc chặn thao tác chốt (`HTTP 422`) và yêu cầu đổi sang `ESP8266 NodeMCU` / `ESP32 DevKit` hoặc đổi chế độ điều khiển về `OFFLINE`. |
| **BR-04** | Constraint | `F-04`, `F-05` | **Phân bổ chân GPIO xác định không xung đột:** Backend Rule Engine phân bổ chân đảm bảo: (a) mỗi chân GPIO đơn lẻ chỉ gán cho tối đa `1` chân tín hiệu của module; (b) chỉ chia sẻ chân bus `I2C` (`SDA`, `SCL`) khi các module I2C có địa chỉ hex khác nhau, và chia sẻ bus `SPI` (`MOSI`, `MISO`, `SCK`) khi mỗi module có chân `CS` riêng biệt; (c) không gán chân điều khiển Output vào các chân Input-only của ESP32 (`GPIO 34, 35, 36, 39`); (d) không sử dụng các chân cấm flash/boot (`GPIO 6..11` trên ESP8266/ESP32, `GPIO 0, 2` nhạy cảm khi boot nếu module kéo mức logic cố định). Nếu không đủ chân khả dụng, chặn chốt với mã `HTTP 422`. |
| **BR-05** | Action Enabler | `F-04`, `F-05` | **Cảnh báo an toàn nguồn điện & Tải nặng:** Khi tổ hợp linh kiện trong Spec Card có chứa linh kiện dùng nguồn 5V (`POWER_5V`/`EXT_5V` như LCD 1602 I2C, MQ-2, HC-SR04, PIR HC-SR501), thiết bị tải cảm ứng/công suất (`requires_external_power = true` như Bơm nước mini, Quạt DC, Rơ-le), số lượng Servo `>= 1`, hoặc tổng dòng tiêu thụ cực đại `total_peak_current_ma > 300 mA` (`BOARD_RAIL_SAFE_MA`), Rule Engine tự động kích hoạt cảnh báo an toàn mức `HIGH` (yêu cầu cấp Nguồn phụ 5V ngoài nối chung `GND` với vi điều khiển, không cấp nguồn module 5V từ chân `5V`/`VIN` của board) và tự động bổ sung mục `Nguồn phụ 5V / Module cấp nguồn` (`PWR_EXT_5V_2A`) vào BOM (nằm ở nhóm `Có sẵn 0 đ` nếu sinh viên đã khai báo, hoặc `Cần mua thêm` nếu chưa có). |
| **BR-06** | Constraint | `F-04`, `F-05` | **Khóa đồng bộ Sơ đồ chân và Code `.ino` (Output Gate):** Mã nguồn `.ino` do LLM sinh ra bắt buộc khai báo đúng `100%` cặp tên biến chân và số chân vật lý trong `pin_mapping` của Rule Engine, không được xuất hiện lệnh gán chân lạ ngoài `pin_mapping`. Nếu kiểm định đầu ra phát hiện sai lệch, hệ thống tự động yêu cầu LLM sửa tối đa `2` lần; nếu vẫn thất bại thì hủy giao dịch với mã `HTTP 502` và không trừ lượt sinh của Project. |
| **BR-07** | Computation | `F-04`, `F-05` | **Công thức tính BOM tách nhóm và Chi phí mua thêm (VND):** Với từng mã linh kiện `i` cần dùng trong giải pháp: `qty_to_buy[i] = max(0, qty_required[i] - qty_owned[i])`; `qty_reused[i] = min(qty_required[i], qty_owned[i])`. Chi phí dòng linh kiện mua thêm: `line_cost_vnd[i] = qty_to_buy[i] * reference_unit_price_vnd[i]`. Tổng chi phí cần mua thêm: `total_additional_cost_vnd = SUM(line_cost_vnd[i])` tính bằng số nguyên VND trên máy chủ; nhóm linh kiện tận dụng sẵn có (`qty_reused[i]`) luôn ghi nhận chi phí mua thêm bằng `0 VND`. |
| **BR-08** | Action Enabler | `F-03` | **Xử lý yêu cầu linh kiện/chức năng ngoài Kho:** Khi tin nhắn của Sinh viên yêu cầu một linh kiện hoặc chức năng không ánh xạ được sang bất kỳ linh kiện `ACTIVE` nào trong Kho, hệ thống kích hoạt phản hồi từ chối mềm kèm gợi ý phương án thay thế khả thi trong Kho IOT102, đồng thời ghi thêm `1` bản ghi vào bảng `unmet_component_requests` (lưu nội dung yêu cầu, chủ đề, thời điểm). |
| **BR-09** | Constraint | Toàn hệ thống | **Hạn mức Quota miễn phí & Ràng buộc biên dữ liệu số:** Mặc định mỗi tài khoản `STUDENT` được giữ tối đa `5` Project trạng thái khác `ARCHIVED`, tối đa `5` lần sinh giải pháp thành công trên mỗi Project (`1 <= generation_count <= 5`), và tối đa `40` lượt gửi tin nhắn chat AI mỗi ngày (tính từ `00:00:00` đến `23:59:59` múi giờ `Asia/Ho_Chi_Minh`); vượt ngưỡng trả `HTTP 429`. Mọi số lượng linh kiện cần dùng phải thuộc đoạn `[1, 20]`, số lượng khai báo sẵn có thuộc đoạn `[0, 20]`, đơn giá linh kiện là số nguyên `>= 0` VND; vi phạm trả `HTTP 400`. |
| **BR-10** | Constraint | `F-02`..`F-05` | **Trình tự chuyển trạng thái vòng đời Project:** Trạng thái Project chỉ được chuyển theo đồ thị hợp lệ: `DRAFT → SPEC_LOCKED → GENERATED → EDITING → SPEC_LOCKED → GENERATED` (và từ bất kỳ trạng thái nào sang `ARCHIVED` khi người dùng lưu trữ Project). Gọi API sinh hồ sơ giải pháp khi trạng thái Project không phải `SPEC_LOCKED` bị từ chối với mã `HTTP 409`. |
| **BR-11** | Constraint | `F-04`..`F-07` | **Bất biến Bản chụp giải pháp (Snapshot) & Xóa mềm Danh mục:** Mỗi lần sinh giải pháp thành công phải ghi một bản ghi bất biến (`append-only`, cấm `UPDATE` nội dung kỹ thuật và cấm `DELETE`) vào `project_version_snapshots`. Các bản ghi `iot_components` hoặc `topic_templates` đã được tham chiếu bởi ít nhất `1` Project khi xóa chỉ được cập nhật trạng thái sang `ARCHIVED` (xóa mềm), không xóa vật lý khỏi cơ sở dữ liệu. |
| **BR-12** | Constraint | `F-01`, `F-06`, `F-07` | **Tính duy nhất của mã định danh:** Trường `email` của người dùng, `component_code` của linh kiện và `topic_slug` của chủ đề mẫu phải là duy nhất (không phân biệt hoa thường); thao tác tạo mới hoặc cập nhật gây trùng lặp bị từ chối với mã `HTTP 409`. |
| **BR-13** | Action Enabler | `F-03`, `F-06` | **Chặn danh mục ngừng kích hoạt & Tài khoản bị khóa:** Linh kiện có trạng thái `ARCHIVED` bị loại khỏi danh sách chọn mới và bị chặn khi thêm vào Spec Card (`HTTP 409`). Tài khoản có trạng thái `SUSPENDED` bị chặn mọi thao tác tạo Project, chat AI và sinh giải pháp (`HTTP 403`) kèm thông báo lý do khóa. |
| **BR-14** | Fact | `F-06`, `F-07`, `F-08` | **Ghi vết nhật ký bất biến (Audit & AI Trace):** Mọi thay đổi dữ liệu quản trị (Kho linh kiện, Chủ đề mẫu, Cấu hình Quota) và mọi lệnh gọi LLM đều là sự kiện bắt buộc lưu vết (`append-only`) với thông tin người thực hiện, thời gian UTC, định danh đối tượng, tên model, lượng token tiêu thụ và mã kết quả. |
| **BR-15** | Constraint | `F-02` | **Bắt buộc chọn 1 Vi điều khiển trung tâm khi khởi tạo/khai báo:** Mỗi Project tại mọi thời điểm chỉ gắn với đúng `1` mã linh kiện thuộc nhóm `MCU` đang `ACTIVE` (`Arduino Uno R3`, `ESP8266 NodeMCU`, hoặc `ESP32 DevKit`); thiếu MCU hoặc chọn `>= 2` MCU chính trong cùng một Project bị từ chối (`HTTP 400`). |
| **BR-16** | Constraint | `F-07` | **Biên an toàn cho cấu hình Quota toàn hệ thống:** Quản trị viên chỉ được phép đặt tham số Quota trong khoảng an toàn: `1 <= max_active_projects <= 50`, `1 <= max_generations_per_project <= 20`, `5 <= max_daily_chat_messages <= 500`; cấu hình nằm ngoài biên bị từ chối với mã `HTTP 400`. |
| **BR-17** | Constraint | `F-01`, `F-02` | **Mỗi MSSV thuộc một tài khoản:** MSSV gồm `2` chữ cái và `6` chữ số, là duy nhất toàn hệ thống; tài khoản `STUDENT` khai báo MSSV `1` lần và phải có MSSV mới được tạo Project mới (`HTTP 403` nếu chưa có). Tài khoản đăng nhập Google bằng mail FPT có chứa MSSV chỉ được khai đúng MSSV đó (`HTTP 400`). |
| **BR-18** | Action Enabler | `F-01` | **Xử lý MSSV trùng bằng minh chứng:** MSSV đã có tài khoản dùng thì bị từ chối (`HTTP 409`) và Sinh viên được gửi báo cáo kèm ít nhất `1` ảnh thẻ sinh viên (không bắt buộc khi mail FPT đã khớp MSSV), tối đa `4` ảnh và `3` báo cáo trong `30` ngày. Chỉ `ADMIN` quyết định; tài khoản đang giữ MSSV vẫn dùng bình thường trong lúc chờ. Ảnh chỉ người gửi và `ADMIN` xem được, bị xóa ngay khi báo cáo được xử lý hoặc hủy, bản nháp bị xóa sau `7` ngày. |

---

## 4. Đặc tả Chi tiết các Use Case (`UC-01` → `UC-08`)

### UC-01: Đăng nhập & Quản lý Danh sách Project IOT102 Cá nhân (Luồng `F-01`)
- **Primary Actor:** Sinh viên (`STUDENT`)
- **Trigger:** Sinh viên mở ứng dụng web, chọn đăng nhập hoặc truy cập trang *Project của tôi*.
- **Preconditions:** Tài khoản chưa bị khóa (`status = ACTIVE`).
- **Postconditions:** Phiên đăng nhập `HttpOnly` được thiết lập; màn hình hiển thị đúng danh sách Project của Sinh viên cùng bộ đếm Quota hiện tại (`số Project đang dùng / tối đa`, `số lượt chat còn lại hôm nay`).
- **Main Flow:**
  1. Sinh viên chọn *Đăng nhập bằng Google* hoặc nhập *Email + Mật khẩu*.
  2. Hệ thống xác thực thông tin (qua Google OAuth 2.0 hoặc kiểm tra mật khẩu băm `BCrypt`), tạo hồ sơ `STUDENT` mới nếu đăng nhập Google lần đầu.
  3. Hệ thống truy vấn danh sách Project có `owner_user_id = current_user.id` và `status != ARCHIVED`, kèm thông tin phiên bản Snapshot mới nhất và hạn mức Quota trong ngày.
  4. Hệ thống trả về trang tổng quan cá nhân hiển thị danh sách Project, trạng thái từng Project và nút *Tạo Project mới*.
- **Alternate / Exception Flows:**
  - *AF-01 (Khôi phục mật khẩu):* Sinh viên dùng tài khoản Email bấm *Quên mật khẩu* → nhận liên kết đặt lại mật khẩu có hiệu lực `15 phút`.
  - *EX-01 (Sai thông tin xác thực):* Tại Bước 2, mật khẩu sai hoặc mã OAuth lỗi → trả `HTTP 401`, hiển thị thông báo yêu cầu kiểm tra lại thông tin.
  - *AF-02 (Khai báo MSSV — `BR-17`):* Sau Bước 2, tài khoản chưa có MSSV được đưa tới màn *Khai báo MSSV* trước khi tạo Project.
  - *EX-03 (MSSV trùng — `BR-18`):* MSSV đã có tài khoản dùng → trả `HTTP 409`, Sinh viên nhập lại hoặc gửi báo cáo kèm ảnh thẻ sinh viên để `ADMIN` quyết định.
  - *EX-02 (Tài khoản bị khóa — `BR-13`):* Tại Bước 2, tài khoản có `status = SUSPENDED` → trả `HTTP 403` kèm lý do khóa.

### UC-02: Khởi tạo Project, Chọn Chủ đề & Khai báo Linh kiện Sẵn có / Đồ trường phát (Luồng `F-02`)
- **Primary Actor:** Sinh viên (`STUDENT`)
- **Trigger:** Sinh viên bấm *Tạo Project mới*.
- **Preconditions:** Sinh viên đã đăng nhập; số Project đang hoạt động `< max_active_projects` (mặc định `5`).
- **Postconditions:** Bản ghi `projects` mới được tạo ở trạng thái `DRAFT`; danh sách mạch MCU chính và linh kiện nhóm đã có sẵn được lưu vào `project_owned_items`.
- **Main Flow:**
  1. Hệ thống hiển thị danh sách Chủ đề mẫu IOT102 đang `ACTIVE` (Nhà thông minh, Sào phơi đồ thông minh, Bãi đỗ xe thông minh, Vườn tưới cây thông minh...) kèm ô nhập chủ đề tùy chỉnh.
  2. Sinh viên chọn một Chủ đề mẫu (hoặc nhập tên đề tài riêng).
  3. Hệ thống hiển thị bước **"Khai báo đồ trường đã phát / nhóm đang có sẵn"**: liệt kê 3 dòng mạch chuẩn (`Arduino Uno R3`, `ESP8266 NodeMCU`, `ESP32 DevKit`) và tự động gợi ý sẵn danh sách các linh kiện trường thường phát cho chủ đề vừa chọn.
  4. Sinh viên chọn đúng `1` mạch Vi điều khiển đang có (hoặc dự định dùng) và tick chọn các linh kiện ngoại vi đang sở hữu kèm số lượng (`0..20`).
  5. Hệ thống kiểm tra `BR-09`, `BR-15`, lưu Project trạng thái `DRAFT` và chuyển Sinh viên vào không gian Tư vấn AI + Spec Card.
- **Exception Flows:**
  - *EX-01 (Chạm trần số Project — `BR-09`):* Trước Bước 1, sinh viên đã có đủ `5` Project đang hoạt động → trả `HTTP 429`, gợi ý lưu trữ (`Archive`) một Project cũ để tạo mới.
  - *EX-02 (Dữ liệu khai báo không hợp lệ — `BR-09`, `BR-15`):* Chưa chọn MCU hoặc nhập số lượng ngoài `[0, 20]` → trả `HTTP 400` và đánh dấu trường lỗi.

### UC-03: Trò chuyện có Dẫn dắt với Chatbot AI để Chốt Bảng Phương án — Spec Card (Luồng `F-03`)
- **Primary Actor:** Sinh viên (`STUDENT`)
- **Secondary Actor:** Nhà cung cấp LLM API
- **Trigger:** Sinh viên gửi tin nhắn hoặc bấm gợi ý chức năng trong màn hình không gian làm việc của Project.
- **Preconditions:** Project đang ở trạng thái `DRAFT` hoặc `EDITING`; số lượt chat trong ngày `< max_daily_chat_messages` (mặc định `40`).
- **Postconditions:** Lịch sử tin nhắn được lưu; Bảng phương án chốt (`Spec Card`) bên phải màn hình được cập nhật danh sách chức năng chuẩn hóa, chế độ kết nối (`OFFLINE | BLYNK | SUPABASE_WEB`) và danh sách mã linh kiện chuẩn từ Kho.
- **Main Flow:**
  1. Sinh viên nhập mô tả chức năng mong muốn (ví dụ: *"Có chống cháy, trời tối và có người đi qua thì bật đèn, điều khiển bật tắt quạt qua Blynk"*).
  2. Backend kiểm tra hạn mức chat ngày (`BR-09`), nạp ngữ cảnh gồm: Chủ đề Project, Mạch & Linh kiện sẵn có đã khai báo ở `UC-02`, trạng thái Spec Card hiện tại, và danh mục linh kiện `ACTIVE` trong Kho.
  3. LLM phân tích yêu cầu theo khung `[Tín hiệu đầu vào → Điều kiện ngưỡng → Thiết bị đầu ra]`, ưu tiên chọn linh kiện khớp với đồ nhóm đã có sẵn, đặt câu hỏi gạn lọc nếu sinh viên mô tả còn mơ hồ, và xuất JSON cập nhật Spec Card.
  4. Hệ thống kiểm định JSON trả về từ LLM: xác nhận mọi `component_code` được đề xuất đều tồn tại và `ACTIVE` trong Kho.
  5. Giao diện hiển thị câu trả lời tư vấn của AI bên khung trái và cập nhật trực tiếp thẻ chức năng/linh kiện trên **Spec Card** bên khung phải để Sinh viên xem, bật/tắt hoặc sửa ngưỡng.
- **Alternate / Exception Flows:**
  - *AF-01 (Yêu cầu linh kiện ngoài Kho — `BR-08`):* Sinh viên đòi tính năng dùng linh kiện chưa có trong Kho (ví dụ *Camera AI nhận diện khuôn mặt*) → AI giải thích giới hạn kho kiểm định, gợi ý phương án tương đương trong Kho (*Cảm biến vân tay AS608* hoặc *Thẻ từ RFID RC522*), không tự thêm mã linh kiện lạ vào Spec Card và Backend ghi nhận yêu cầu vào `unmet_component_requests`.
  - *EX-01 (Hết lượt chat trong ngày — `BR-09`):* Vượt `40` tin nhắn/ngày → trả `HTTP 429`, thông báo thời điểm reset vào `00:00` ngày hôm sau, vẫn cho phép Sinh viên chỉnh tay trực tiếp trên Spec Card để bấm chốt.
  - *EX-02 (LLM phản hồi lỗi hoặc quá thời gian chờ):* Quá `15 giây` hoặc JSON sai cấu trúc → trả `HTTP 503`, giữ nguyên dữ liệu Spec Card trước đó để Sinh viên gửi lại.

### UC-04: Kiểm tra Xung đột Phần cứng & Tự động Sinh Bộ Hồ sơ Giải pháp IOT102 (Luồng `F-04`)
- **Primary Actor:** Sinh viên (`STUDENT`)
- **Secondary Actor:** Backend Hardware Rule Engine, Nhà cung cấp LLM API
- **Trigger:** Sinh viên bấm nút *"Xác nhận chốt & Sinh giải pháp"* trên Spec Card.
- **Preconditions:** Spec Card có `1` MCU chính và ít nhất `1` chức năng hợp lệ; số lần đã sinh của Project `< max_generations_per_project` (`5`).
- **Postconditions:** Project chuyển sang `GENERATED`; một bản ghi bất biến `project_version_snapshots` được tạo chứa trọn bộ BOM 2 nhóm, JSON sơ đồ nối chân 2D + checklist cắm dây, mã nguồn `.ino` đã qua Output Gate, và bài hướng dẫn Blynk/Supabase Mức 1.
- **Main Flow:**
  1. Backend Rule Engine kiểm tra điều kiện tương thích mạng (`BR-03`) và chạy thuật toán phân bổ chân GPIO/Analog/PWM/I2C/SPI (`BR-04`) cho toàn bộ linh kiện trong Spec Card trên MCU đã chọn.
  2. Backend Rule Engine tính tổng dòng tiêu thụ cực đại và kiểm tra thiết bị tải nặng (`BR-05`); nếu vượt ngưỡng an toàn thì gắn cờ cảnh báo `HIGH` kèm hướng dẫn nối Nguồn phụ 5V ngoài chung `GND` và bổ sung linh kiện nguồn phụ/rơ-le vào danh sách cần dùng.
  3. Không có lỗi chặn, hệ thống chuyển trạng thái Project sang `SPEC_LOCKED`, khóa bảng nối chân cố định (`pin_mapping`) và tính toán bảng BOM tách 2 nhóm `Tận dụng sẵn có` và `Cần mua thêm` kèm tổng tiền VND (`BR-07`).
  4. Backend gọi LLM với đầu vào là `pin_mapping` đã khóa cứng và danh sách logic chức năng để sinh: (a) Mã nguồn firmware `.ino` có chú thích tiếng Việt từng khối chức năng, và (b) Hướng dẫn từng bước cấu hình điều khiển từ xa Mức 1 (cấu hình Template/Datastream Virtual Pin cho Blynk, hoặc cấu hình bảng/REST API cơ bản cho Supabase; nếu chế độ `OFFLINE` thì sinh hướng dẫn vận hành & kiểm tra Serial Monitor tại chỗ).
  5. Bộ hậu kiểm **Output Gate** (`BR-06`) quét mã nguồn `.ino` để xác minh mọi hằng số chân khớp `100%` với `pin_mapping`.
  6. Hệ thống lưu `project_version_snapshots` (`version_number = N`), tăng bộ đếm lượt sinh lên `1`, chuyển trạng thái Project sang `GENERATED` và hiển thị màn hình kết quả 4 Tab: **BOM mua sắm**, **Sơ đồ nối dây 2D & Checklist cắm dây**, **Code `.ino`**, **Hướng dẫn điều khiển & Lắp ráp**.
  7. Trên tab Sơ đồ nối dây, Sinh viên xem sơ đồ khối nối chân màu trực quan và đánh dấu tick hoàn thành từng dòng trên bảng Checklist khi lắp mạch thực tế (trạng thái tick được lưu theo tài khoản).
- **Exception Flows:**
  - *EX-01 (Xung đột thiếu WiFi trên Arduino Uno R3 — `BR-03`):* Tại Bước 1, chọn `BLYNK` hoặc `SUPABASE_WEB` với `Arduino Uno R3` → chặn chốt (`HTTP 422`), hiển thị hộp thoại giải quyết xung đột với 2 lựa chọn 1-click: *(A) Đổi mạch chính sang ESP32 DevKit / ESP8266 NodeMCU* hoặc *(B) Giữ Arduino Uno R3 và chuyển chế độ về Offline tại chỗ*.
  - *EX-02 (Vượt quá số chân GPIO/Analog của mạch — `BR-04`):* Tại Bước 1, thiếu chân cắm → chặn chốt (`HTTP 422`), chỉ rõ loại chân bị thiếu (ví dụ thiếu `2` chân Analog trên ESP8266 chỉ có `1` chân `A0`) và gợi ý đổi sang `ESP32 DevKit` hoặc bỏ bớt module.
  - *EX-03 (Output Gate phát hiện code `.ino` sai chân sau 2 lần tự sửa — `BR-06`):* Tại Bước 5, sau `2` lần retry LLM vẫn xuất lệch chân → trả `HTTP 502`, giữ Project ở `SPEC_LOCKED`, không tăng `generation_count` để Sinh viên bấm thử lại miễn phí.

### UC-05: Mở khóa Chỉnh sửa Phương án & Tái sinh Phiên bản Giải pháp — Regenerate (Luồng `F-05`)
- **Primary Actor:** Sinh viên (`STUDENT`)
- **Trigger:** Trên Project có trạng thái `GENERATED`, Sinh viên bấm *"Chỉnh sửa phương án / Đổi linh kiện"*.
- **Preconditions:** Sinh viên là chủ sở hữu Project (`BR-01`); `generation_count < max_generations_per_project` (`5`).
- **Postconditions:** Project chuyển qua `EDITING → SPEC_LOCKED → GENERATED` với bản chụp mới `version_number = N + 1` kèm báo cáo so sánh thay đổi (`diff_summary`) so với bản `N`, các bản chụp `1..N` vẫn được giữ nguyên vẹn.
- **Main Flow:**
  1. Hệ thống kiểm tra hạn mức Regenerate còn lại (`> 0`), chuyển Project sang trạng thái `EDITING` và mở lại màn hình Khai báo đồ sẵn có + Chat AI + Spec Card từ cấu hình của bản mới nhất.
  2. Sinh viên cập nhật linh kiện sẵn có (ví dụ cửa hàng hết cảm biến `DHT11` nên đổi sang `DHT22`, hoặc thêm `Màn hình LCD 1602 I2C`) qua Chat AI hoặc chỉnh trên Spec Card, sau đó bấm *"Xác nhận tái sinh giải pháp"*.
  3. Hệ thống thực thi lại quy trình kiểm tra của `UC-04` (ưu tiên giữ nguyên các chân GPIO đã cấp ở bản `N` cho những linh kiện không thay đổi để sinh viên không phải rút dây cắm lại toàn bộ mạch).
  4. Hệ thống lưu Snapshot `version_number = N + 1`, tự động tính `diff_summary` (linh kiện nào cần mua thêm/bớt, dây nào giữ nguyên, dây nào cần rút ra cắm mới) và hiển thị cho Sinh viên.
- **Exception Flows:**
  - *EX-01 (Hết lượt Regenerate — `BR-09`):* `generation_count == 5` → từ chối mở khóa tái sinh (`HTTP 429`), vẫn cho phép Sinh viên chuyển đổi xem và tải lại cả `5` phiên bản Snapshot đã sinh.

### UC-06: Quản lý Kho Linh kiện Chuẩn IOT102 & Thông số Chân/Nguồn (Luồng `F-06`)
- **Primary Actor:** Quản trị viên (`ADMIN`)
- **Trigger:** Quản trị viên truy cập phân hệ *Quản trị Kho linh kiện*.
- **Preconditions:** Đăng nhập với vai trò `ADMIN` (`BR-02`).
- **Postconditions:** Hồ sơ linh kiện được tạo mới, cập nhật hoặc chuyển trạng thái `ARCHIVED`; sự kiện được ghi vào `audit_logs` (`BR-14`).
- **Main Flow:**
  1. Quản trị viên xem danh sách linh kiện lọc theo nhóm (`MCU`, `SENSOR`, `ACTUATOR`, `DISPLAY`, `COMMUNICATION`, `POWER_ACCESSORY`) và trạng thái (`ACTIVE`, `ARCHIVED`).
  2. Quản trị viên thêm mới hoặc chỉnh sửa thông tin linh kiện: mã chuẩn `component_code`, tên tiếng Việt, ảnh minh họa, nhóm, điện áp hoạt động (`3.3V`, `5V`, hoặc `3.3V-5V`), dòng tiêu thụ cực đại (`peak_current_ma`), cờ `requires_external_power`, cờ `is_common_school_issued`, đơn giá tham khảo số nguyên VND, URL mua hàng tham khảo, và cấu trúc JSON danh sách chân pin (`pin_definitions` đối với module hoặc `board_pinout` đối với 3 dòng MCU).
  3. Hệ thống kiểm tra tính duy nhất của `component_code` (`BR-12`), kiểm tra biên số (`BR-09`) và cấu trúc chân hợp lệ.
  4. Hệ thống lưu bản ghi vào `iot_components` và ghi `audit_logs`.
- **Alternate / Exception Flows:**
  - *AF-01 (Lưu trữ mềm linh kiện đã có lịch sử — `BR-11`):* Khi Quản trị viên chọn ngừng cung cấp một linh kiện đã được ít nhất `1` Project tham chiếu → hệ thống chuyển trạng thái sang `ARCHIVED`, ẩn khỏi luồng tư vấn mới nhưng bảo toàn nguyên vẹn cho các Project cũ.
  - *EX-01 (Trùng mã linh kiện — `BR-12`):* Nhập `component_code` đã tồn tại → trả `HTTP 409`.

### UC-07: Quản lý Chủ đề Mẫu IOT102 & Cấu hình Hạn mức Quota (Luồng `F-07`)
- **Primary Actor:** Quản trị viên (`ADMIN`)
- **Trigger:** Quản trị viên mở mục *Chủ đề mẫu IOT102* hoặc *Cấu hình Quota*.
- **Preconditions:** Đăng nhập với vai trò `ADMIN` (`BR-02`).
- **Postconditions:** Chủ đề mẫu hoặc bảng tham số Quota hệ thống (`system_quotas`) được cập nhật và lưu vết `audit_logs`.
- **Main Flow:**
  1. Quản trị viên tạo/cập nhật Chủ đề mẫu (ví dụ: *Nhà thông minh*, *Sào phơi đồ thông minh*, *Bãi đỗ xe thông minh*): nhập tên, `topic_slug`, mô tả gợi mở, danh sách mã linh kiện trường thường phát mặc định và danh sách chức năng gợi ý mẫu (chỉ chọn từ linh kiện `ACTIVE`).
  2. Tại tab *Cấu hình Quota*, Quản trị viên điều chỉnh 3 thông số trần miễn phí: `max_active_projects`, `max_generations_per_project`, `max_daily_chat_messages`.
  3. Hệ thống kiểm tra ràng buộc `BR-12`, `BR-13`, `BR-16`, lưu thay đổi và ghi `audit_logs`.
- **Exception Flows:**
  - *EX-01 (Tham chiếu linh kiện `ARCHIVED` hoặc vượt biên Quota — `BR-13`, `BR-16`):* Hệ thống từ chối lưu (`HTTP 409` hoặc `HTTP 400`) và chỉ rõ mục vi phạm.

### UC-08: Xem Dashboard Thống kê Vận hành & Phân tích Nhu cầu Linh kiện (Luồng `F-08`)
- **Primary Actor:** Quản trị viên (`ADMIN`)
- **Trigger:** Quản trị viên mở trang *Dashboard Thống kê* hoặc *Nhu cầu ngoài kho*.
- **Preconditions:** Đăng nhập với vai trò `ADMIN` (`BR-02`).
- **Postconditions:** Hiển thị chính xác số liệu theo kỳ lọc; trạng thái xử lý của yêu cầu ngoài kho được cập nhật khi Admin đánh dấu.
- **Main Flow:**
  1. Quản trị viên chọn bộ lọc thời gian (`7 ngày qua`, `30 ngày qua`, `Học kỳ hiện tại`, hoặc khoảng ngày `from_date .. to_date`).
  2. Hệ thống truy vấn tổng hợp và hiển thị 4 khối dữ liệu:
     - **Phễu chuyển đổi Project:** Tổng số Project tạo mới, số Project đạt trạng thái `GENERATED`, tỷ lệ hoàn tất chốt giải pháp (`%`).
     - **Top Chủ đề IOT102:** Xếp hạng chủ đề theo số lượng Project lựa chọn.
     - **Top Linh kiện "Cần mua thêm":** Xếp hạng các mã linh kiện có tổng `qty_to_buy` cao nhất trên toàn hệ thống kèm tổng giá trị mua thêm ước tính (VND) — phục vụ quyết định nhập hàng bán kit hoặc gắn affiliate.
     - **Danh sách Nhu cầu ngoài kho (`unmet_component_requests`):** Các từ khóa linh kiện/tính năng sinh viên hỏi nhưng chưa có trong Kho, nhóm theo tần suất xuất hiện.
  3. Quản trị viên cập nhật trạng thái từng nhóm yêu cầu ngoài kho (`OPEN → ADDED_TO_CATALOG` hoặc `WON_T_SUPPORT`).
- **Exception Flows:**
  - *EX-01 (Khoảng ngày lọc không hợp lệ):* `from_date > to_date` → trả `HTTP 400`.

### 4.9 Ma trận Chuyển Trạng thái Vòng đời Project (`BR-10`)

| Trạng thái hiện tại | Sự kiện kích hoạt | Điều kiện chốt chặn (Guard) | Trạng thái đích |
|---|---|---|---|
| *(Chưa tồn tại)* | Sinh viên tạo Project & khai báo MCU + đồ sẵn có (`UC-02`) | Chưa vượt `max_active_projects` (`<= 5`), chọn đúng `1` MCU `ACTIVE` | `DRAFT` |
| `DRAFT` | Sinh viên bấm *Xác nhận chốt* trên Spec Card (`UC-04` Bước 1–3) | Rule Engine kiểm tra `0` lỗi xung đột WiFi/GPIO (`BR-03`, `BR-04`) | `SPEC_LOCKED` |
| `SPEC_LOCKED` | Sinh code `.ino` + hướng dẫn vượt qua Output Gate & lưu Snapshot (`UC-04` Bước 4–6) | Output Gate khớp `100%` bảng `pin_mapping` (`BR-06`) | `GENERATED` |
| `GENERATED` | Sinh viên bấm *Chỉnh sửa phương án* (`UC-05` Bước 1) | `generation_count < max_generations_per_project` (`< 5`) | `EDITING` |
| `EDITING` | Sinh viên bấm *Xác nhận tái sinh* trên Spec Card mới (`UC-05` Bước 3) | Rule Engine kiểm tra `0` lỗi xung đột WiFi/GPIO | `SPEC_LOCKED` |
| `DRAFT / SPEC_LOCKED / GENERATED / EDITING` | Sinh viên bấm *Lưu trữ Project* | Chủ sở hữu Project (`BR-01`) | `ARCHIVED` |

---

## 5. Danh mục Yêu cầu Chức năng (`FR-01` → `FR-22`)

### 5.1 Phân hệ Tài khoản & Không gian Project của Sinh viên
- **FR-01** (`REQ-01`, *Must*, Origin: `F-01`, `BR-01`, `BR-12`): Hệ thống **phải** cho phép Sinh viên đăng ký và đăng nhập qua Google OAuth 2.0 (mail `@fpt.edu.vn` hoặc `@gmail.com`, mail khác trả `HTTP 403`) hoặc Email + mật khẩu (mật khẩu lưu bằng `BCrypt` cost `>= 10`), đảm bảo `email` là duy nhất (`HTTP 409` nếu trùng) và chặn tài khoản có trạng thái `SUSPENDED` với mã `HTTP 403`.
- **FR-02** (`REQ-02`, *Must*, Origin: `F-01`, `BR-01`, `BR-09`): Khi Sinh viên truy cập trang quản lý cá nhân, hệ thống **phải** chỉ trả về các Project do chính tài khoản đó sở hữu kèm trạng thái hiện tại, số phiên bản Snapshot đã sinh (`x/5`) và bộ đếm Quota còn lại; mọi yêu cầu truy xuất Project của người khác **phải** bị từ chối với mã `HTTP 403`.
- **FR-03** (`REQ-03`, *Must*, Origin: `F-02`, `BR-09`, `BR-15`): Khi khởi tạo Project mới, hệ thống **phải** kiểm tra tài khoản có ít hơn `5` Project đang hoạt động (`HTTP 429` nếu chạm trần), yêu cầu Sinh viên chọn Chủ đề đề tài và chọn đúng `1` mạch Vi điều khiển chính đang `ACTIVE` (`Arduino Uno R3`, `ESP8266 NodeMCU`, hoặc `ESP32 DevKit`).
- **FR-04** (`REQ-04`, *Must*, Origin: `F-02`, `BR-09`, `BR-15`): Ngay sau khi Sinh viên chọn Chủ đề, hệ thống **phải** hiển thị danh sách gợi ý các linh kiện trường thường phát theo Chủ đề đó và cho phép Sinh viên chọn/cập nhật số lượng linh kiện nhóm đang có sẵn trong đoạn số nguyên `[0, 20]` (`HTTP 400` nếu ngoài đoạn).

### 5.2 Phân hệ Chatbot AI Tư vấn & Bảng Phương án Chốt (Spec Card)
- **FR-05** (`REQ-05`, *Must*, Origin: `F-03`, `BR-09`): Trước mỗi lượt gửi tin nhắn tới Chatbot AI, hệ thống **phải** kiểm tra tổng số lượt chat trong ngày (theo múi giờ `Asia/Ho_Chi_Minh`) của tài khoản chưa vượt quá `max_daily_chat_messages` (mặc định `40` lượt/ngày) và trả về `HTTP 429` nếu vượt giới hạn.
- **FR-06** (`REQ-06`, *Must*, Origin: `F-03`): Trong quá trình hội thoại, hệ thống **phải** truyền danh sách linh kiện Sinh viên đã khai báo sẵn có và danh mục linh kiện `ACTIVE` trong Kho vào ngữ cảnh LLM để ưu tiên đề xuất phương án sử dụng linh kiện sẵn có và trích xuất từng chức năng theo cấu trúc `[Cảm biến đầu vào → Điều kiện ngưỡng → Thiết bị đầu ra + Chế độ kết nối]`.
- **FR-07** (`REQ-07`, *Must*, Origin: `F-03`, `BR-13`): Hệ thống **phải** đồng bộ kết quả trích xuất có cấu trúc từ mỗi lượt hội thoại lên giao diện **Bảng phương án chốt (Spec Card)** theo thời gian thực, cho phép Sinh viên bật/tắt chức năng, đổi chế độ kết nối (`OFFLINE`, `BLYNK`, `SUPABASE_WEB`) hoặc thay đổi module linh kiện `ACTIVE` trước khi bấm chốt.
- **FR-08** (`REQ-08`, *Must*, Origin: `F-03`, `BR-08`): Khi Sinh viên yêu cầu một linh kiện hoặc tính năng không tồn tại trong tập linh kiện `ACTIVE` của Kho, hệ thống **phải** không đưa linh kiện lạ vào Spec Card, trả lời từ chối mềm kèm gợi ý linh kiện thay thế tương đương trong Kho và ghi thêm `1` bản ghi vào bảng `unmet_component_requests`.

### 5.3 Phân hệ Hardware Rule Engine & Sinh Hồ sơ Giải pháp IOT102
- **FR-09** (`REQ-09`, *Must*, Origin: `F-04`, `BR-03`): Khi Sinh viên bấm chốt Spec Card, hệ thống **phải** kiểm tra tương thích mạng giữa Vi điều khiển và chế độ kết nối; nếu chọn `BLYNK` hoặc `SUPABASE_WEB` trên mạch `Arduino Uno R3` (`has_builtin_wifi = false`), hệ thống **phải** chặn chốt với mã `HTTP 422` và trả về 2 tùy chọn khắc phục (đổi lên `ESP8266`/`ESP32` hoặc chuyển về `OFFLINE`).
- **FR-10** (`REQ-10`, *Must*, Origin: `F-04`, `BR-04`): Hệ thống **phải** thực thi thuật toán phân bổ chân xác định trên Backend để gán chân cho toàn bộ linh kiện trong Spec Card mà không trùng chân GPIO đơn lẻ, chia sẻ đúng chuẩn bus `I2C`/`SPI`, loại trừ các chân Input-only (`GPIO 34..39` trên ESP32 cho chiều Output) và các chân cấm flash/boot; nếu thiếu chân khả dụng, hệ thống **phải** chặn chốt với mã `HTTP 422` kèm chi tiết loại chân bị thiếu.
- **FR-11** (`REQ-11`, *Must*, Origin: `F-04`, `BR-05`): Khi mạch chứa bất kỳ linh kiện dùng nguồn 5V, thiết bị có `requires_external_power = true`, có từ `1` động cơ Servo trở lên, hoặc tổng dòng tiêu thụ cực đại `> 300 mA`, hệ thống **phải** tự động gắn cảnh báo an toàn nguồn điện mức `HIGH` (hướng dẫn cấp nguồn phụ 5V ngoài nối chung `GND`, không lấy nguồn từ chân `5V`/`VIN` của board), chuyển các đường cấp 5V sang nguồn phụ ngoài trong dữ liệu sơ đồ đi dây và tự động bổ sung module nguồn phụ/rơ-le tương ứng vào danh sách linh kiện cần dùng (`0 VND` nếu đã có sẵn).
- **FR-12** (`REQ-12`, *Must*, Origin: `F-04`, `BR-07`): Hệ thống **phải** tự động tính toán trên máy chủ bảng Danh sách linh kiện (BOM) tách thành 2 nhóm: nhóm **Linh kiện tận dụng sẵn có** (`0 VND`) và nhóm **Linh kiện cần mua thêm** (`qty_to_buy = max(0, qty_required - qty_owned)`) kèm đơn giá tham khảo, thành tiền số nguyên VND, tổng chi phí dự kiến mua thêm và đường dẫn mua hàng tham khảo.
- **FR-13** (`REQ-13`, *Must*, Origin: `F-04`): Hệ thống **phải** xuất dữ liệu cấu trúc nối dây và hiển thị trên giao diện Web dưới dạng **Sơ đồ nối chân 2D trực quan** giữa khối Vi điều khiển và các khối Module theo mã màu dây điện tử (`Đỏ = VCC 5V/3.3V`, `Đen = GND`, `Màu phân biệt = Chân tín hiệu GPIO`) đi kèm **Bảng Checklist hướng dẫn cắm dây từng bước** cho phép Sinh viên đánh dấu trạng thái hoàn thành từng dây.
- **FR-14** (`REQ-14`, *Must*, Origin: `F-04`, `BR-06`): Hệ thống **phải** sinh mã nguồn firmware `.ino` kèm chú thích tiếng Việt dựa trên bảng `pin_mapping` cố định của Rule Engine và chạy bộ kiểm định **Output Gate** để đối chiếu `100%` hằng số chân trong code với `pin_mapping` (tự động thử sửa tối đa `2` lần nếu lệch; trả `HTTP 502` và không trừ Quota nếu vẫn không đạt).
- **FR-15** (`REQ-15`, *Must*, Origin: `F-04`): Khi chế độ kết nối của Project là `BLYNK` hoặc `SUPABASE_WEB`, hệ thống **phải** sinh tài liệu hướng dẫn cấu hình từng bước Mức 1 khớp với các biến trong code `.ino` vừa sinh (danh sách Virtual Pin `V0..Vn` và kiểu dữ liệu Datastream cho Blynk; hoặc câu lệnh tạo bảng dữ liệu và cấu hình Endpoint/Anon Key cho Web Supabase).
- **FR-16** (`REQ-16`, *Must*, Origin: `F-05`, `BR-09`, `BR-10`, `BR-11`): Hệ thống **phải** lưu mỗi lần sinh giải pháp thành công thành một bản chụp bất biến `project_version_snapshots`, và cho phép Sinh viên mở khóa chỉnh sửa để tái sinh phiên bản mới trên cùng Project tối đa `5` lần (`HTTP 429` khi vượt trần) kèm bảng tóm tắt chênh lệch (`diff_summary`) về linh kiện mua thêm và dây nối thay đổi so với bản liền trước.

### 5.4 Phân hệ Quản trị Hệ thống (Admin Portal)
- **FR-17** (`REQ-17`, *Must*, Origin: `F-06`, `BR-02`, `BR-11`, `BR-12`): Hệ thống **phải** cung cấp giao diện và API chỉ dành cho `ADMIN` (`HTTP 403` với vai trò khác) để thêm mới, cập nhật và lưu trữ mềm (`ARCHIVED`) các bản ghi trong Kho linh kiện chuẩn IOT102 (bao gồm cấu hình chân pin/nguồn, đơn giá VND, link mua hàng, cờ đồ trường phát), đảm bảo không xóa vật lý linh kiện đã được Project tham chiếu.
- **FR-18** (`REQ-18`, *Must*, Origin: `F-07`, `BR-02`, `BR-13`, `BR-16`): Hệ thống **phải** cho phép `ADMIN` quản lý Danh mục Chủ đề mẫu IOT102 (chỉ gắn với linh kiện `ACTIVE`) và cập nhật các tham số Quota toàn hệ thống nằm trong biên an toàn (`1..50` Project, `1..20` lần sinh/Project, `5..500` lượt chat/ngày; trả `HTTP 400` nếu ngoài biên).
- **FR-19** (`REQ-19`, *Must*, Origin: `F-08`, `BR-02`): Hệ thống **phải** cung cấp Dashboard thống kê cho `ADMIN` lọc theo khoảng thời gian hợp lệ (`HTTP 400` nếu ngày bắt đầu lớn hơn ngày kết thúc) hiển thị đủ 4 nhóm chỉ số: (1) Tổng số Project & tỷ lệ chuyển đổi sang `GENERATED`, (2) Top Chủ đề IOT102, (3) Top Linh kiện thuộc diện "Cần mua thêm" nhiều nhất kèm tổng giá trị ước tính VND, và (4) Danh sách yêu cầu linh kiện ngoài kho kèm chức năng cập nhật trạng thái xử lý.
- **FR-20** (`REQ-20`, *Must*, Origin: `F-06`, `F-07`, `F-08`, `BR-14`): Hệ thống **phải** tự động ghi nhật ký bất biến (`append-only`) vào `audit_logs` cho mọi thao tác thay đổi dữ liệu quản trị của `ADMIN` và ghi nhật ký truy vết LLM (`model`, `prompt_tokens`, `completion_tokens`, `latency_ms`, `status`) cho mọi lượt gọi AI.
- **FR-21** (`REQ-21`, *Must*, Origin: `F-01`, `BR-17`): Hệ thống **phải** yêu cầu Sinh viên khai báo MSSV khi đăng ký (hoặc ngay sau lần đăng nhập Google đầu tiên), gợi ý sẵn MSSV lấy từ mail FPT đã được Google xác minh, từ chối MSSV sai định dạng (`HTTP 400`) hoặc đã có người dùng (`HTTP 409`), và chặn tạo Project khi chưa có MSSV (`HTTP 403`).
- **FR-22** (`REQ-22`, *Must*, Origin: `F-01`, `BR-02`, `BR-14`, `BR-18`): Hệ thống **phải** cho phép Sinh viên gửi báo cáo trùng MSSV kèm ảnh minh chứng, và cho phép `ADMIN` xem minh chứng, chuyển MSSV cho người báo cáo hoặc từ chối kèm lý do; mọi lượt xem và quyết định được ghi `audit_logs`, các bên liên quan nhận thông báo trong ứng dụng.

---

## 6. Yêu cầu Phi Chức năng Định lượng (`NFR-01` → `NFR-08`)

- **NFR-01 (Hiệu năng API & Rule Engine):** Thời gian phản hồi của các API truy xuất danh mục, lưu Spec Card và chạy thuật toán kiểm tra/phân bổ chân của Backend Rule Engine phải đạt `p95 <= 500 ms` dưới mức tải `100 CCU`.
- **NFR-02 (Hiệu năng Hội thoại AI):** Thời gian phản hồi hoàn tất mỗi lượt tin nhắn tư vấn của Chatbot AI kèm cập nhật JSON Spec Card phải đạt `p95 <= 8 s` (timeout cứng ở mức `15 s`).
- **NFR-03 (Hiệu năng Sinh Trọn bộ Hồ sơ Giải pháp):** Tổng thời gian xử lý từ lúc bấm *Xác nhận chốt* tới lúc lưu xong Snapshot (gồm Rule Engine + gọi LLM sinh code `.ino` & hướng dẫn + Output Gate kiểm định) phải đạt `p95 <= 45 s` (timeout cứng bao gồm tối đa `2` lần tự sửa là `60 s`).
- **NFR-04 (Độ chính xác Vật lý của Sơ đồ Chân):** `100%` các bản chụp giải pháp (`project_version_snapshots`) được lưu thành công phải có `0` chân GPIO đơn lẻ bị gán trùng và `100%` hằng số chân trong mã nguồn `.ino` khớp với bảng `pin_mapping`.
- **NFR-05 (Bảo mật Xác thực & Phân quyền):** Toàn bộ lưu lượng truyền tải qua `TLS 1.3` (HTTPS); mật khẩu băm bằng `BCrypt` (`cost >= 10`); kiểm soát phân quyền `RBAC` phía máy chủ từ chối `100%` truy cập trái quyền với mã `HTTP 401` / `HTTP 403`; `0` khóa bí mật (LLM API Key, DB Secret) xuất hiện trong mã nguồn hoặc payload trả về trình duyệt.
- **NFR-06 (Khả năng Chịu tải & Mở rộng):** Hệ thống đáp ứng tối thiểu `100 CCU` (người dùng hoạt động đồng thời vào tuần cao điểm chốt đề tài IOT102) và lưu trữ ổn định `>= 50000 bản ghi` Project/Snapshot mà độ trễ truy vấn danh sách không vượt `500 ms`.
- **NFR-07 (Độ sẵn sàng & Sao lưu Dữ liệu):** Độ sẵn sàng hệ thống trong kỳ học đạt `>= 99.5%`; cơ sở dữ liệu PostgreSQL được sao lưu tự động định kỳ mỗi `24 giờ` với mục tiêu điểm khôi phục `RPO <= 24 giờ` và thời gian khôi phục `RTO <= 2 giờ`.
- **NFR-08 (Khả năng Kiểm thử Độc lập AI):** Backend bắt buộc hỗ trợ chế độ `LLM_PROVIDER=mock` trả về dữ liệu JSON xác định trong `<= 100 ms` để đội Dev và CI/CD chạy `100%` bộ kiểm thử tự động không tốn chi phí gọi LLM thật.

---

## 7. Ma trận Truy vết Yêu cầu (`RTM`) & Kịch bản Kiểm thử (`TC-01` → `TC-18`)

### 7.1 Ma trận Truy vết Hai chiều (Requirements Traceability Matrix)

| Mục tiêu (`BO`) | Use Case (`UC`) | User Story (`US`) | Yêu cầu (`FR` / `NFR`) | Quy tắc gốc (`BR`) | Kịch bản kiểm thử (`TC`) |
|---|---|---|---|---|---|
| BO-01 | UC-01 | US-001 | FR-01 | BR-01, BR-12, BR-13 | TC-01 |
| BO-01 | UC-01 | US-002 | FR-02 | BR-01, BR-09 | TC-02 |
| BO-01, BO-03 | UC-02 | US-003 | FR-03 | BR-09, BR-15 | TC-03 |
| BO-03 | UC-02 | US-004 | FR-04 | BR-09, BR-15 | TC-04 |
| BO-01 | UC-03 | US-005 | FR-05 | BR-09 | TC-05 |
| BO-01, BO-03 | UC-03 | US-005 | FR-06 | BR-08 | TC-06 |
| BO-01 | UC-03 | US-006 | FR-07 | BR-13 | TC-06 |
| BO-02, BO-04 | UC-03 | US-006 | FR-08 | BR-08 | TC-07 |
| BO-02 | UC-04 | US-007 | FR-09 | BR-03 | TC-08 |
| BO-02 | UC-04 | US-007 | FR-10 | BR-04 | TC-09 |
| BO-02 | UC-04 | US-008 | FR-11 | BR-05 | TC-10 |
| BO-03 | UC-04 | US-008 | FR-12 | BR-07 | TC-11 |
| BO-01, BO-02 | UC-04 | US-009 | FR-13 | BR-04 | TC-12 |
| BO-02 | UC-04 | US-009 | FR-14 | BR-06 | TC-13 |
| BO-01 | UC-04 | US-010 | FR-15 | BR-03 | TC-12 |
| BO-01 | UC-05 | US-011 | FR-16 | BR-09, BR-10, BR-11 | TC-14 |
| BO-02 | UC-06 | US-012 | FR-17 | BR-02, BR-11, BR-12 | TC-15 |
| BO-01, BO-04 | UC-07 | US-013 | FR-18 | BR-02, BR-13, BR-16 | TC-15 |
| BO-04 | UC-08 | US-014 | FR-19 | BR-02 | TC-16 |
| BO-02, BO-04 | UC-06, UC-08 | US-012, US-014 | FR-20 | BR-14 | TC-16 |
| BO-01 | UC-01 | US-015 | FR-21 | BR-17 | TC-17 |
| BO-01 | UC-01 | US-015 | FR-22 | BR-02, BR-14, BR-18 | TC-18 |
| BO-01 | UC-04 | US-007 | NFR-01 | BR-04 | TC-09 |
| BO-01 | UC-03 | US-005 | NFR-02 | BR-09 | TC-06 |
| BO-01 | UC-04 | US-009 | NFR-03 | BR-06 | TC-13 |
| BO-02 | UC-04 | US-009 | NFR-04 | BR-04, BR-06 | TC-13 |
| BO-02 | UC-01, UC-06 | US-001, US-012 | NFR-05 | BR-01, BR-02 | TC-01, TC-02 |
| BO-01 | UC-01, UC-04 | US-002, US-007 | NFR-06 | BR-09 | TC-09 |
| BO-02 | UC-05, UC-06 | US-011, US-012 | NFR-07 | BR-11 | TC-14, TC-15 |
| BO-02 | UC-04 | US-009 | NFR-08 | BR-06 | TC-13 |

### 7.2 Đặc tả Kịch bản Kiểm thử Chức năng & Biên (`TC-01` → `TC-18`)

#### TC-01: Đăng nhập Sinh viên và Chặn Tài khoản Bị khóa (`FR-01`, `NFR-05`)
- **Mục tiêu:** Xác minh đăng nhập hợp lệ tạo phiên `HttpOnly` thành công và tài khoản `SUSPENDED` bị từ chối truy cập.
- **Điều kiện tiên quyết:** Hệ thống có tài khoản Sinh viên A (`status = ACTIVE`) và Sinh viên B (`status = SUSPENDED`).
- **Các bước:**
  1. Gửi yêu cầu đăng nhập với thông tin hợp lệ của Sinh viên A.
  2. Gửi yêu cầu đăng nhập với thông tin của Sinh viên B.
- **Kết quả mong đợi:** Bước 1 trả `HTTP 200`, thiết lập cookie phiên `HttpOnly` và không chứa khóa bí mật trong body; Bước 2 trả `HTTP 403` kèm thông báo lý do tài khoản bị khóa.

#### TC-02: Cô lập Quyền sở hữu Project giữa các Sinh viên (`FR-02`, `NFR-05`)
- **Mục tiêu:** Xác minh Sinh viên A không thể xem hoặc sửa Project của Sinh viên C.
- **Điều kiện tiên quyết:** Sinh viên A và Sinh viên C đều có Project hợp lệ; Sinh viên A đang đăng nhập.
- **Các bước:**
  1. Sinh viên A gọi `GET /api/v1/projects` để lấy danh sách Project.
  2. Sinh viên A gọi `GET /api/v1/projects/{project_id_cua_C}` và `POST /api/v1/projects/{project_id_cua_C}/generate`.
- **Kết quả mong đợi:** Bước 1 chỉ trả về các Project của Sinh viên A; cả hai lệnh ở Bước 2 đều bị chặn với mã `HTTP 403`.

#### TC-03: Kiểm tra Trần Quota 5 Project và Bắt buộc Chọn 1 MCU (`FR-03`)
- **Mục tiêu:** Xác minh giới hạn tối đa `5` Project đang hoạt động và quy tắc bắt buộc chọn đúng `1` Vi điều khiển chính.
- **Điều kiện tiên quyết:** Tài khoản Sinh viên A đang có sẵn `5` Project ở trạng thái `DRAFT` hoặc `GENERATED`.
- **Các bước:**
  1. Sinh viên A gửi yêu cầu tạo Project thứ `6`.
  2. Sinh viên A lưu trữ (`ARCHIVED`) `1` Project cũ, sau đó gửi yêu cầu tạo Project mới nhưng bỏ trống trường `mcu_component_code`.
- **Kết quả mong đợi:** Bước 1 trả `HTTP 429` thông báo vượt hạn mức `5` Project; Bước 2 trả `HTTP 400` yêu cầu chọn đúng `1` mạch Vi điều khiển chuẩn.

#### TC-04: Khai báo Linh kiện Trường phát và Kiểm tra Biên Số lượng (`FR-04`)
- **Mục tiêu:** Xác minh hệ thống nạp gợi ý đồ trường phát theo chủ đề và kiểm tra biên số lượng `[0, 20]`.
- **Điều kiện tiên quyết:** Chủ đề *Nhà thông minh* đã được gắn danh sách linh kiện gợi ý (`ESP32 DevKit`, `DHT11`, `Rơ-le 1 kênh`).
- **Các bước:**
  1. Sinh viên chọn chủ đề *Nhà thông minh* và xem danh sách gợi ý linh kiện sẵn có.
  2. Sinh viên gửi khai báo số lượng `DHT11 = -1` và `Rơ-le = 25`.
  3. Sinh viên sửa lại `DHT11 = 1`, `Rơ-le = 2` và lưu.
- **Kết quả mong đợi:** Bước 1 hiển thị đúng danh sách gợi ý của chủ đề; Bước 2 trả `HTTP 400` chỉ rõ trường sai biên `[0, 20]`; Bước 3 trả `HTTP 201` và lưu đúng `project_owned_items`.

#### TC-05: Chặn Vượt Hạn mức 40 Tin nhắn Chat AI trong Ngày (`FR-05`)
- **Mục tiêu:** Xác minh bộ giới hạn lượt gọi Chatbot AI theo ngày bảo vệ ngân sách API.
- **Điều kiện tiên quyết:** Tài khoản Sinh viên A đã gửi đủ `40` tin nhắn chat AI trong ngày hiện tại (`Asia/Ho_Chi_Minh`).
- **Các bước:**
  1. Sinh viên A gửi tin nhắn thứ `41` trong khung chat của Project.
- **Kết quả mong đợi:** Hệ thống trả `HTTP 429` trước khi gọi nhà cung cấp LLM, hiển thị thông báo hết lượt chat trong ngày và vẫn giữ nguyên Spec Card để chỉnh tay.

#### TC-06: Tư vấn Ưu tiên Đồ Sẵn có và Đồng bộ Spec Card (`FR-06`, `FR-07`, `NFR-02`)
- **Mục tiêu:** Xác minh Chatbot AI ưu tiên dùng linh kiện trường phát đã khai báo và cập nhật đúng Spec Card trong `<= 8 s`.
- **Điều kiện tiên quyết:** Project đề tài *Nhà thông minh* đã khai báo sẵn có `ESP32 DevKit (x1)` và `Thẻ từ RFID RC522 (x1)`.
- **Các bước:**
  1. Sinh viên gửi tin nhắn: *"Em muốn làm chức năng mở cửa thông minh và báo cháy bằng còi"*.
  2. Quan sát phản hồi chat và dữ liệu Spec Card bên phải.
- **Kết quả mong đợi:** Phản hồi hoàn tất trong `<= 8 s`; AI đề xuất chức năng mở cửa sử dụng `Thẻ từ RFID RC522` (tận dụng đồ đã có) kèm Servo/Khóa chốt và chức năng báo cháy dùng cảm biến khói/lửa + Còi buzzer từ Kho `ACTIVE`; Spec Card hiển thị đủ 2 chức năng có cấu trúc.

#### TC-07: Từ chối Mềm Linh kiện Ngoài Kho và Ghi Log Nhu cầu (`FR-08`)
- **Mục tiêu:** Xác minh AI không bịa linh kiện ngoài kho và tự động lưu log nhu cầu cho Admin.
- **Điều kiện tiên quyết:** Trong Kho linh kiện không có module *Camera AI nhận diện biển số*.
- **Các bước:**
  1. Trong Project *Bãi đỗ xe thông minh*, Sinh viên nhắn: *"Thêm camera AI tự đọc biển số xe ô tô để mở cổng"*.
  2. Kiểm tra Spec Card và bảng `unmet_component_requests`.
- **Kết quả mong đợi:** AI từ chối mềm, gợi ý giải pháp thay thế trong Kho (như *Thẻ từ RFID RC522 + Cảm biến hồng ngoại*), Spec Card không chứa mã camera lạ, và `unmet_component_requests` ghi nhận thêm `1` bản ghi mới.

#### TC-08: Chặn Xung đột Chọn Arduino Uno R3 với Blynk / Supabase (`FR-09`)
- **Mục tiêu:** Xác minh Rule Engine chặn tổ hợp mạch không có WiFi tích hợp khi bật điều khiển qua mạng.
- **Điều kiện tiên quyết:** Spec Card đang chọn MCU là `Arduino Uno R3` và chế độ kết nối là `BLYNK`.
- **Các bước:**
  1. Sinh viên bấm nút *Xác nhận chốt & Sinh giải pháp*.
- **Kết quả mong đợi:** Hệ thống trả `HTTP 422`, không gọi LLM sinh code, hiển thị rõ cảnh báo `Arduino Uno R3 không có WiFi tích hợp` cùng 2 nút xử lý nhanh (Đổi sang `ESP8266`/`ESP32` hoặc Chuyển về `OFFLINE`).

#### TC-09: Phân bổ Chân GPIO Không Trùng, Né Chân Cấm ESP32 & Chặn Quá Tải Chân (`FR-10`, `NFR-01`, `NFR-06`)
- **Mục tiêu:** Xác minh Rule Engine gán chân hợp lệ trong `<= 500 ms`, gộp đúng bus I2C, không gán Output vào GPIO 34–39 của ESP32 và chặn khi vượt tổng chân.
- **Điều kiện tiên quyết:** Project chọn `ESP32 DevKit` với `LCD 1602 I2C`, `OLED I2C` (khác địa chỉ), `DHT11`, `PIR`, `MQ-2` (Analog), `Servo SG90` (PWM), `Còi Buzzer` (Digital Output).
- **Các bước:**
  1. Gửi yêu cầu kiểm tra/phân bổ chân cho cấu hình trên.
  2. Thử đổi MCU sang `ESP8266 NodeMCU` nhưng yêu cầu `3` cảm biến Analog độc lập (`MQ-2`, `Cảm biến mưa Analog`, `Độ ẩm đất Analog`).
- **Kết quả mong đợi:** Bước 1 phản hồi trong `<= 500 ms`, 2 màn hình I2C dùng chung cặp `GPIO21 (SDA) / GPIO22 (SCL)`, không có thiết bị Output nào bị gán vào `GPIO 34..39` hay `GPIO 6..11`, `0` chân đơn lẻ bị trùng; Bước 2 trả `HTTP 422` báo `ESP8266 chỉ có 1 chân Analog A0, thiếu 2 chân Analog`.

#### TC-10: Tự động Cảnh báo và Bổ sung Nguồn Phụ 5V cho Tải Nặng (`FR-11`)
- **Mục tiêu:** Xác minh Rule Engine phát hiện nguy cơ sập nguồn khi dùng bơm nước hoặc nhiều Servo.
- **Điều kiện tiên quyết:** Spec Card có `ESP32 DevKit`, `Bơm nước mini 5V` và `2 động cơ Servo SG90`.
- **Các bước:**
  1. Bấm *Xác nhận chốt & Sinh giải pháp*.
- **Kết quả mong đợi:** Dữ liệu kết quả gắn cảnh báo nguồn mức `HIGH` (yêu cầu cấp Nguồn phụ 5V ngoài và nối chung `GND` với ESP32), đồng thời trong BOM tự động có mặt module Rơ-le/Nguồn phụ 5V.

#### TC-11: Tính Toán Bảng BOM Tách Nhóm Đã Có và Cần Mua Thêm (`FR-12`)
- **Mục tiêu:** Xác minh công thức trừ linh kiện sẵn có và tính tổng tiền mua thêm số nguyên VND trên máy chủ.
- **Điều kiện tiên quyết:** Sinh viên khai báo đã có `ESP32 DevKit (x1, giá 110000 VND)` và `Cảm biến hồng ngoại IR (x1, giá 15000 VND)`. Giải pháp chốt cần `ESP32 DevKit (x1)`, `Cảm biến hồng ngoại IR (x3)` và `Servo SG90 (x1, giá 25000 VND)`.
- **Các bước:**
  1. Sinh giải pháp và kiểm tra dữ liệu Tab BOM.
- **Kết quả mong đợi:** Nhóm *Tận dụng sẵn có* gồm `ESP32 (x1)` và `Cảm biến IR (x1)` với chi phí mua thêm `0 VND`; Nhóm *Cần mua thêm* gồm `Cảm biến IR (x2 = 30000 VND)` và `Servo SG90 (x1 = 25000 VND)`; tổng chi phí mua thêm hiển thị chính xác `55000 VND`.

#### TC-12: Hiển thị Sơ đồ Nối dây 2D Màu Chuẩn, Checklist Cắm dây & Hướng dẫn Blynk/Supabase (`FR-13`, `FR-15`)
- **Mục tiêu:** Xác minh giao diện kết quả hiển thị đầy đủ sơ đồ nối chân theo màu, lưu trạng thái tick checklist và có hướng dẫn cấu hình Blynk/Supabase Mức 1.
- **Điều kiện tiên quyết:** Project chế độ `BLYNK` đã chuyển sang trạng thái `GENERATED`.
- **Các bước:**
  1. Mở Tab *Sơ đồ nối dây 2D & Checklist*, kiểm tra màu dây nguồn/tín hiệu và tích hoàn thành `2` bước đầu.
  2. Tải lại trang và mở sang Tab *Hướng dẫn điều khiển*.
- **Kết quả mong đợi:** Dây nguồn dương hiển thị màu Đỏ, dây `GND` màu Đen, dây GPIO có màu phân biệt khớp tên chân; `2` ô đã tích vẫn được giữ trạng thái sau khi tải lại trang; Tab Hướng dẫn liệt kê đúng các Virtual Pin `V0..Vn` trùng với hằng số trong code `.ino`.

#### TC-13: Hậu kiểm Output Gate Đồng bộ 100% Chân Code `.ino` và Chế độ Mock (`FR-14`, `NFR-03`, `NFR-04`, `NFR-08`)
- **Mục tiêu:** Xác minh Output Gate bắt được trường hợp LLM sinh code sai số chân GPIO, thử sửa tối đa `2` lần và không trừ Quota nếu thất bại.
- **Điều kiện tiên quyết:** Cấu hình `pin_mapping` khóa `DHT11` tại `GPIO 4`; giả lập (`LLM_PROVIDER=mock`) kịch bản 1 trả code lệch chân (`#define DHTPIN 5`) ở cả 3 lần gọi, và kịch bản 2 sửa đúng `#define DHTPIN 4` ở lần retry thứ 1.
- **Các bước:**
  1. Chạy sinh giải pháp với kịch bản giả lập 1.
  2. Chạy sinh giải pháp với kịch bản giả lập 2.
- **Kết quả mong đợi:** Bước 1 trả `HTTP 502` trong `<= 60 s`, không lưu Snapshot lỗi và giữ nguyên `generation_count`; Bước 2 hoàn tất trong `<= 45 s`, lưu Snapshot thành công với `100%` chân trong code khớp `pin_mapping`.

#### TC-14: Mở khóa Chỉnh sửa, Tái sinh Snapshot v2 Kèm Báo cáo Diff & Giữ Nguyên Bản v1 (`FR-16`, `NFR-07`)
- **Mục tiêu:** Xác minh tính bất biến của Snapshot cũ, báo cáo so sánh thay đổi `diff_summary` và giới hạn tối đa `5` lần sinh.
- **Điều kiện tiên quyết:** Project đang ở `GENERATED` phiên bản `v1` (`generation_count = 1`).
- **Các bước:**
  1. Bấm *Chỉnh sửa phương án*, thêm `Màn hình LCD 1602 I2C` vào Spec Card và bấm *Xác nhận tái sinh*.
  2. Chuyển đổi qua lại giữa `v1` và `v2` trên giao diện.
  3. Lặp lại tới khi `generation_count = 5`, sau đó bấm mở khóa tái sinh lần thứ `6`.
- **Kết quả mong đợi:** Bản `v2` hiển thị rõ `diff_summary` (mua thêm `LCD 1602 I2C`, cắm thêm dây `VCC, GND, SDA, SCL`, giữ nguyên dây cũ); nội dung bản `v1` không bị ghi đè; lần mở khóa thứ `6` bị chặn với mã `HTTP 429`.

#### TC-15: Phân quyền Admin, Xóa mềm Linh kiện (`ARCHIVED`) và Kiểm tra Biên Cấu hình Quota (`FR-17`, `FR-18`, `NFR-07`)
- **Mục tiêu:** Xác minh RBAC chặn Sinh viên gọi API Admin, xóa mềm không làm hỏng Project cũ và chặn cấu hình Quota sai biên.
- **Điều kiện tiên quyết:** Linh kiện `SEN_DHT11` đã được dùng trong Project `v1` của Sinh viên A.
- **Các bước:**
  1. Dùng token của Sinh viên A gọi `DELETE /api/v1/admin/components/SEN_DHT11`.
  2. Dùng token của `ADMIN` gọi xóa `SEN_DHT11`, sau đó mở lại Project `v1` của Sinh viên A và thử thêm `SEN_DHT11` vào một Project `DRAFT` mới.
  3. Dùng token của `ADMIN` cập nhật `max_daily_chat_messages = 0`.
- **Kết quả mong đợi:** Bước 1 trả `HTTP 403`; Bước 2 chuyển `SEN_DHT11` sang `ARCHIVED`, Project `v1` cũ vẫn hiển thị nguyên vẹn sơ đồ `DHT11` nhưng Project mới bị chặn thêm `SEN_DHT11` (`HTTP 409`); Bước 3 trả `HTTP 400`.

#### TC-16: Thống kê 4 Chỉ số Thương mại hóa trên Admin Dashboard & Ghi Audit Log (`FR-19`, `FR-20`)
- **Mục tiêu:** Xác minh trang Admin tổng hợp đúng Top linh kiện cần mua thêm, nhu cầu ngoài kho và lưu nhật ký bất biến.
- **Điều kiện tiên quyết:** Hệ thống đã có dữ liệu Project `GENERATED` với BOM mua thêm, bản ghi `unmet_component_requests` và thao tác sửa Kho của Admin.
- **Các bước:**
  1. `ADMIN` gọi Dashboard thống kê với `from_date = 2026-12-20` và `to_date = 2026-12-01` (sai thứ tự ngày).
  2. `ADMIN` gọi lại với khoảng `30 ngày gần nhất` và kiểm tra bảng `audit_logs`.
- **Kết quả mong đợi:** Bước 1 trả `HTTP 400`; Bước 2 trả `HTTP 200` hiển thị chính xác 4 khối số liệu (Phễu Project, Top Chủ đề, Top Linh kiện mua thêm tính đúng VND, Nhu cầu ngoài kho) và `audit_logs` lưu đầy đủ vết thao tác quản trị cũng như token gọi LLM.

#### TC-17: Khai báo MSSV Duy nhất và Chặn Tạo Project khi Chưa có MSSV (`FR-21`)
- **Mục tiêu:** Xác minh mỗi MSSV chỉ thuộc `1` tài khoản và Project chỉ tạo được khi đã có MSSV.
- **Điều kiện tiên quyết:** Sinh viên A đã khai MSSV `SE000001`; Sinh viên B vừa đăng nhập Google lần đầu.
- **Các bước:**
  1. Sinh viên B gửi yêu cầu tạo Project khi chưa khai MSSV.
  2. Sinh viên B khai `SE17` rồi khai `SE000001`.
  3. Sinh viên B khai một MSSV chưa ai dùng và tạo Project.
- **Kết quả mong đợi:** Bước 1 trả `HTTP 403`; Bước 2 trả lần lượt `HTTP 400` và `HTTP 409`, không tiết lộ ai đang giữ MSSV; Bước 3 trả `HTTP 201` cho cả hai yêu cầu.

#### TC-18: Báo cáo Trùng MSSV Kèm Minh chứng và Quyết định của Admin (`FR-22`)
- **Mục tiêu:** Xác minh báo cáo cần ảnh thẻ, ảnh không bị lộ và chỉ `ADMIN` quyết định được.
- **Điều kiện tiên quyết:** Sinh viên A đang giữ MSSV `SE000001`; Sinh viên B báo cáo trùng MSSV này.
- **Các bước:**
  1. Sinh viên B gửi báo cáo khi chưa có ảnh thẻ, sau đó thêm ảnh thẻ và gửi lại.
  2. Sinh viên A mở đường dẫn ảnh minh chứng của Sinh viên B.
  3. `ADMIN` chấp nhận báo cáo bằng `2` yêu cầu gửi cùng lúc.
- **Kết quả mong đợi:** Bước 1 trả `HTTP 400` rồi `HTTP 200`; Bước 2 trả `HTTP 404`; Bước 3 chỉ `1` yêu cầu trả `HTTP 200`, yêu cầu còn lại trả `HTTP 409`, MSSV chuyển sang Sinh viên B, Sinh viên A giữ nguyên Project cũ, ảnh bị xóa và `audit_logs` có bản ghi.

<!-- data-dictionary: generated by data-model.mjs build -->
## 7. Từ điển dữ liệu

| Bảng | Tên | Cột người dùng nhập hoặc thấy |
|---|---|---|
| users | Tài khoản | Họ tên (*), Email (*), Số điện thoại, Vai trò (*), Trạng thái (*), Lý do khóa tài khoản, Ảnh đại diện, Đăng nhập gần nhất |
| sessions | Phiên đăng nhập | Tài khoản (*), Loại mã (*), Hết hạn (*), Đã dùng lúc |
| audit_logs | Nhật ký hệ thống | Người thao tác, Hành động (*), Đối tượng (*), Mã bản ghi, Trước, Sau, Kết quả (*) |
| notifications | Thông báo | Người nhận (*), Tiêu đề (*), Nội dung, Đường dẫn, Đã đọc lúc |
| system_quotas | Cấu hình hạn mức Quota | Số Project tối đa mỗi tài khoản (*), Số lần sinh tối đa mỗi Project (*), Số lượt chat AI mỗi ngày (*), Ghi chú điều chỉnh, Người cập nhật |
| iot_components | Kho linh kiện chuẩn IOT102 | Mã linh kiện (*), Tên linh kiện (*), Nhóm linh kiện (*), Ảnh minh họa, Điện áp hoạt động (*), Điện áp logic (V) (*), Dòng tiêu thụ đỉnh (mA) (*), Cần nguồn phụ ngoài (*), Có WiFi tích hợp (*), Đồ trường thường phát (*), Giá tham khảo (VND) (*), Link mua tham khảo, Thư viện Arduino IDE (*), Sơ đồ chân pin (JSON) (*), Trạng thái (*) |
| topic_templates | Chủ đề đồ án mẫu IOT102 | Mã chủ đề (*), Tên chủ đề (*), Mô tả đề tài (*), Linh kiện trường thường phát (*), Chức năng gợi ý mẫu (*), Trạng thái (*) |
| projects | Đồ án IOT102 | Sinh viên sở hữu (*), Chủ đề mẫu, Tên đồ án (*), Mạch vi điều khiển chính (*), Chế độ điều khiển từ xa (*), Trạng thái (*), Bảng phương án chốt (Spec Card) (*), Số lần đã sinh giải pháp (*), Phiên bản mới nhất (*) |
| project_owned_items | Linh kiện sẵn có (đồ trường phát) | Đồ án (*), Linh kiện (*), Mã linh kiện (*), Số lượng đang có (*) |
| chat_messages | Lịch sử hội thoại AI | Đồ án (*), Người gửi (*), Vai trò gửi (*), Nội dung tin nhắn (*), Thay đổi Spec Card, Model AI xử lý, Số token tiêu thụ (*) |
| project_version_snapshots | Bản chụp giải pháp bất biến | Đồ án (*), Phiên bản (*), Spec đã khóa (*), Bảng BOM 2 nhóm (*), Chi phí mua thêm (VND) (*), Sơ đồ nối dây 2D & Checklist (*), Mã nguồn firmware (.ino) (*), Hướng dẫn điều khiển Mức 1 (*), So sánh thay đổi bản trước, Tiến độ cắm dây (*) |
| unmet_component_requests | Nhu cầu linh kiện ngoài kho | Đồ án (*), Sinh viên yêu cầu (*), Từ khóa linh kiện ngoài kho (*), Câu yêu cầu gốc (*), Phương án thay thế gợi ý, Trạng thái xử lý (*) |
| project_status_history | Lịch sử trạng thái đồ án iot102 | Đồ án IOT102 (*), Trạng thái cũ, Trạng thái mới (*), Lý do, Người đổi (*), Thời điểm đổi (*) |

(*) bắt buộc.
<!-- /data-dictionary -->
