# Product Backlog & Danh mục User Stories (`US-001` → `US-014`)
## Nền tảng Web AI Tư vấn & Tự động Sinh Hồ sơ Giải pháp Đồ án IOT102

- **Phiên bản:** 1.0 (Sẵn sàng chia Sprint cho Đội Phát triển — `Sprint-Ready`)
- **Truy vết yêu cầu:** Liên kết hai chiều với [SRS.md](./SRS.md) (`REQ-01`..`REQ-20`, `UC-01`..`UC-08`) và [technical-spec.md](./technical-spec.md)

---

## Epic 1: Xác thực, Không gian Cá nhân & Khởi tạo Project Đồ án IOT102

### US-001: Đăng ký & Đăng nhập Tài khoản Sinh viên
- **Liên kết Spec:** `REQ-01` (`FR-01`), `UC-01`, `BR-12`, `BR-13` · **Ưu tiên:** Must · **Ước lượng:** 3 SP
- **Câu chuyện:** **Là một** Sinh viên học môn IOT102, **tôi muốn** đăng ký và đăng nhập bằng Google OAuth 2.0 hoặc Email + mật khẩu, **để** lưu trữ và truy cập lại các hồ sơ giải pháp đồ án của nhóm mình trên nhiều thiết bị.
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - **AC-1 (Happy Path):** **Cho rằng** tôi là sinh viên có tài khoản trạng thái `ACTIVE`, **Khi** tôi đăng nhập bằng Google OAuth hợp lệ hoặc nhập đúng Email + mật khẩu, **Thì** hệ thống trả về `HTTP 200` trong `<= 500 ms`, thiết lập phiên làm việc `HttpOnly` và chuyển tôi tới trang quản lý Project cá nhân.
  - **AC-2 (Trùng Email & Tài khoản bị khóa):** **Cho rằng** một email đã tồn tại hoặc tài khoản đang ở trạng thái `SUSPENDED`, **Khi** tôi gửi yêu cầu đăng ký trùng email hoặc đăng nhập vào tài khoản bị khóa, **Thì** hệ thống từ chối tương ứng với mã `HTTP 409` (trùng email) hoặc `HTTP 403` kèm thông báo lý do khóa tài khoản.

### US-002: Quản lý Danh sách Project Cá nhân & Theo dõi Hạn mức Quota
- **Liên kết Spec:** `REQ-02` (`FR-02`), `UC-01`, `BR-01`, `BR-09` · **Ưu tiên:** Must · **Ước lượng:** 2 SP
- **Câu chuyện:** **Là một** Sinh viên học môn IOT102, **tôi muốn** xem danh sách các Project do chính tôi tạo kèm trạng thái, số phiên bản đã sinh và hạn mức Quota còn lại trong ngày, **để** chủ động quản lý các phương án đồ án của nhóm mà không bị lộ cho nhóm khác.
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - **AC-1 (Happy Path):** **Cho rằng** tôi đã đăng nhập và có `3` Project chưa lưu trữ, **Khi** tôi mở trang *Project của tôi*, **Thì** hệ thống trả về `HTTP 200` trong `<= 500 ms` hiển thị đúng `3` Project của tôi cùng bộ đếm `3/5 Project đang hoạt động` và số lượt chat AI còn lại trong tổng `40 lượt/ngày`.
  - **AC-2 (Chặn truy cập chéo tài khoản):** **Cho rằng** một Project thuộc quyền sở hữu của sinh viên khác, **Khi** tôi mở trực tiếp đường dẫn hoặc gọi API đọc/sửa Project đó, **Thì** hệ thống chặn truy cập với mã `HTTP 403`.

### US-003: Khởi tạo Project theo Chủ đề IOT102 & Chọn Vi điều khiển Chính
- **Liên kết Spec:** `REQ-03` (`FR-03`), `UC-02`, `BR-09`, `BR-15` · **Ưu tiên:** Must · **Ước lượng:** 3 SP
- **Câu chuyện:** **Là một** Sinh viên học môn IOT102, **tôi muốn** chọn chủ đề đồ án mẫu (như Nhà thông minh, Bãi đỗ xe thông minh, Sào phơi đồ thông minh) và chọn đúng mạch vi điều khiển nhóm đang có, **để** hệ thống định hình đúng khung phần cứng ngay từ bước đầu.
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - **AC-1 (Happy Path):** **Cho rằng** tài khoản của tôi đang có `< 5` Project hoạt động, **Khi** tôi chọn một chủ đề đồ án và chọn `1` trong `3` mạch chuẩn (`Arduino Uno R3`, `ESP8266 NodeMCU`, hoặc `ESP32 DevKit`), **Thì** hệ thống trả `HTTP 201` khởi tạo Project ở trạng thái `DRAFT`.
  - **AC-2 (Vượt trần 5 Project hoặc thiếu MCU):** **Cho rằng** tài khoản của tôi đã có đủ `5` Project hoạt động hoặc tôi không chọn mạch vi điều khiển chính, **Khi** tôi bấm tạo Project mới, **Thì** hệ thống từ chối với mã `HTTP 429` (khi chạm trần `5` Project) hoặc `HTTP 400` (khi thiếu/chọn sai số lượng MCU).

### US-004: Khai báo Linh kiện Sẵn có (Đồ Trường phát) sau khi Chọn Chủ đề
- **Liên kết Spec:** `REQ-04` (`FR-04`), `UC-02`, `BR-09`, `BR-15` · **Ưu tiên:** Must · **Ước lượng:** 3 SP
- **Câu chuyện:** **Là một** Sinh viên học môn IOT102, **tôi muốn** xem gợi ý bộ linh kiện trường thường phát theo chủ đề vừa chọn và tích khai báo số lượng linh kiện nhóm đang có sẵn, **để** AI ưu tiên tận dụng đồ có sẵn và trừ ra khỏi danh sách cần tốn tiền mua thêm.
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - **AC-1 (Happy Path):** **Cho rằng** tôi vừa chọn chủ đề *Nhà thông minh*, **Khi** hệ thống hiển thị danh sách gợi ý đồ trường phát và tôi khai báo số lượng từng linh kiện sẵn có nằm trong đoạn `[0, 20]`, **Thì** hệ thống lưu danh sách linh kiện sẵn có với mã `HTTP 200` trong `<= 500 ms`.
  - **AC-2 (Sai biên số lượng hoặc mã linh kiện ngừng dùng):** **Cho rằng** tôi nhập số lượng linh kiện âm (`-1`), lớn hơn `20` hoặc gửi mã linh kiện ở trạng thái `ARCHIVED`, **Khi** tôi bấm lưu khai báo, **Thì** hệ thống từ chối với mã `HTTP 400` hoặc `HTTP 409` và chỉ rõ dòng linh kiện vi phạm.
  - **AC-3 (Kiểm tra biên số âm rõ ràng):** **Cho rằng** tôi đang ở màn hình khai báo đồ trường phát, **Khi** tôi nhập số lượng `25` cho cảm biến `SEN_DHT11`, **Thì** hệ thống từ chối yêu cầu với mã `HTTP 400` và giữ nguyên dữ liệu trên biểu mẫu để tôi chỉnh lại trong khoảng `0..20`.

---

### US-015: Khai báo MSSV & Báo cáo MSSV Trùng
- **Liên kết Spec:** `REQ-21`, `REQ-22` (`FR-21`, `FR-22`), `UC-01`, `BR-17`, `BR-18` · **Ưu tiên:** Must · **Ước lượng:** 5 SP
- **Câu chuyện:** **Là một** Sinh viên học môn IOT102, **tôi muốn** gắn MSSV với tài khoản của mình và lấy lại MSSV khi người khác đã khai trước, **để** đồ án của nhóm luôn gắn đúng người.
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - **AC-1 (Khai báo MSSV):** **Cho rằng** tôi vừa đăng ký hoặc đăng nhập Google lần đầu, **Khi** tôi nhập một MSSV đúng định dạng và chưa ai dùng, **Thì** hệ thống trả `HTTP 201`, gắn MSSV với tài khoản và cho phép tạo Project.
  - **AC-2 (MSSV trùng):** **Cho rằng** MSSV của tôi đã có tài khoản khác dùng (`HTTP 409`), **Khi** tôi gửi báo cáo kèm ít nhất `1` ảnh thẻ sinh viên và `ADMIN` chấp nhận, **Thì** MSSV chuyển sang tài khoản của tôi, ảnh bị xóa và cả hai bên nhận thông báo.
  - **AC-3 (Từ chối & Quyền riêng tư):** **Cho rằng** báo cáo chưa đủ căn cứ, **Khi** `ADMIN` từ chối kèm lý do, **Thì** người đang giữ MSSV không bị ảnh hưởng, tôi thấy lý do và gửi lại được; người khác mở ảnh của tôi bị chặn với mã `HTTP 404`.

## Epic 2: Tư vấn Chatbot AI Có Khung Dẫn dắt & Bảng Phương án Chốt (Spec Card)

### US-005: Trò chuyện Dẫn dắt với Chatbot AI Tận dụng Linh kiện Sẵn có
- **Liên kết Spec:** `REQ-05`, `REQ-06` (`FR-05`, `FR-06`), `UC-03`, `BR-09`, `NFR-02` · **Ưu tiên:** Must · **Ước lượng:** 5 SP
- **Câu chuyện:** **Là một** Sinh viên học môn IOT102, **tôi muốn** trao đổi ý tưởng đề tài với Chatbot AI hiểu rõ những linh kiện trường đã phát cho nhóm tôi, **để** được gợi ý các chức năng cụ thể theo cấu trúc `Cảm biến đầu vào → Điều kiện → Thiết bị đầu ra` mà tốn ít chi phí mua thêm nhất.
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - **AC-1 (Happy Path):** **Cho rằng** tôi còn lượt trong hạn mức `40` tin nhắn/ngày và đã khai báo sẵn có `Thẻ từ RFID RC522`, **Khi** tôi nhắn muốn làm chức năng mở cửa tự động, **Thì** hệ thống phản hồi trong `<= 8 s` (`HTTP 200`) với phương án ưu tiên dùng `COM_RFID_RC522` kết hợp cơ cấu chấp hành từ Kho `ACTIVE`.
  - **AC-2 (Vượt trần 40 lượt chat AI/ngày):** **Cho rằng** tôi đã gửi đủ `40` tin nhắn chat AI trong ngày hiện tại (`Asia/Ho_Chi_Minh`), **Khi** tôi gửi tin nhắn thứ `41`, **Thì** hệ thống chặn trước khi gọi LLM với mã `HTTP 429` và thông báo thời điểm mở lại hạn mức vào `00:00` ngày tiếp theo.

### US-006: Đồng bộ Bảng Phương án Chốt (Spec Card) & Xử lý Yêu cầu Linh kiện Ngoài Kho
- **Liên kết Spec:** `REQ-07`, `REQ-08` (`FR-07`, `FR-08`), `UC-03`, `BR-08`, `BR-13` · **Ưu tiên:** Must · **Ước lượng:** 5 SP
- **Câu chuyện:** **Là một** Sinh viên học môn IOT102, **tôi muốn** nhìn thấy và bật/tắt trực tiếp các chức năng AI vừa tư vấn trên Bảng phương án chốt (Spec Card) và được gợi ý giải pháp thay thế khi lỡ đòi linh kiện lạ ngoài kho, **để** phương án cuối cùng luôn nằm trong phạm vi phần cứng kiểm định chạy được thật.
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - **AC-1 (Đồng bộ & Chỉnh Spec Card):** **Cho rằng** AI vừa trích xuất danh sách chức năng từ cuộc hội thoại, **Khi** kết quả trả về giao diện và tôi bật/tắt `1` chức năng hoặc đổi chế độ kết nối (`OFFLINE`, `BLYNK`, `SUPABASE_WEB`), **Thì** Spec Card cập nhật trạng thái với mã `HTTP 200` trong `<= 500 ms` và chỉ chứa các linh kiện `ACTIVE`.
  - **AC-2 (Từ chối mềm linh kiện ngoài kho):** **Cho rằng** tôi nhắn yêu cầu lắp *Camera AI đọc biển số xe* chưa có trong Kho linh kiện chuẩn, **Khi** hệ thống xử lý tin nhắn, **Thì** AI từ chối đưa mã linh kiện lạ vào Spec Card, đề xuất phương án tương đương có trong Kho (như `COM_RFID_RC522`) và Backend ghi thêm `1` bản ghi vào `unmet_component_requests`.

---

## Epic 3: Hardware Rule Engine & Tự động Sinh Bộ Hồ sơ Giải pháp IOT102

### US-007: Kiểm tra Xung đột WiFi & Phân bổ Chân GPIO Không Trùng Lặp
- **Liên kết Spec:** `REQ-09`, `REQ-10` (`FR-09`, `FR-10`), `UC-04`, `BR-03`, `BR-04`, `NFR-01` · **Ưu tiên:** Must · **Ước lượng:** 8 SP
- **Câu chuyện:** **Là một** Sinh viên học môn IOT102, **tôi muốn** hệ thống tự động phát hiện xung đột thiếu WiFi hoặc thiếu chân GPIO và tự động chia chân cắm chuẩn xác cho mạch của tôi trước khi sinh code, **để** không bao giờ gặp cảnh mua đồ về lắp nhưng mạch không kết nối được mạng hoặc bị chập/treo chân boot.
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - **AC-1 (Phân bổ chân hợp lệ):** **Cho rằng** Spec Card chọn `ESP32 DevKit` với chế độ `BLYNK` và số chân yêu cầu nằm trong khả năng của mạch, **Khi** tôi bấm *Xác nhận chốt*, **Thì** Backend Rule Engine hoàn tất phân bổ chân trong `<= 500 ms` với `0` chân đơn lẻ trùng nhau, gộp đúng bus `I2C`/`SPI` và `0` thiết bị Output nào bị gán vào chân Input-only (`GPIO 34..39`) hay chân cấm (`GPIO 6..11`).
  - **AC-2 (Chặn xung đột thiếu WiFi hoặc thiếu chân):** **Cho rằng** Spec Card chọn `Arduino Uno R3` kèm chế độ `BLYNK` (hoặc yêu cầu `3` chân Analog trên `ESP8266 NodeMCU` chỉ có `1` chân `A0`), **Khi** tôi bấm *Xác nhận chốt*, **Thì** hệ thống chặn thao tác với mã `HTTP 422` kèm danh sách nút tùy chọn khắc phục rõ ràng.

### US-008: Cảnh báo An toàn Nguồn Phụ 5V & Xuất Bảng BOM Tách Nhóm Đã Có / Cần Mua Thêm
- **Liên kết Spec:** `REQ-11`, `REQ-12` (`FR-11`, `FR-12`), `UC-04`, `BR-05`, `BR-07` · **Ưu tiên:** Must · **Ước lượng:** 5 SP
- **Câu chuyện:** **Là một** Sinh viên học môn IOT102, **tôi muốn** nhận được bảng Danh sách linh kiện (BOM) tách riêng phần đồ đã có và phần cần mua thêm kèm tổng chi phí dự kiến và cảnh báo nguồn phụ 5V khi có tải nặng, **để** đi mua đúng số linh kiện còn thiếu và không làm cháy mạch vi điều khiển trường phát.
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - **AC-1 (Tách BOM & Tính tiền VND chính xác):** **Cho rằng** nhóm đã khai báo có `1` cảm biến hồng ngoại `SEN_IR_OBSTACLE` (đơn giá `15000 VND`) và mạch chốt cần `3` cảm biến `SEN_IR_OBSTACLE`, **Khi** hệ thống sinh giải pháp, **Thì** Tab BOM hiển thị `1` cái ở nhóm *Tận dụng sẵn có* (`0 VND`) và `2` cái ở nhóm *Cần mua thêm* với thành tiền `30000 VND` tính bằng số nguyên trên máy chủ.
  - **AC-2 (Cảnh báo nguồn tải nặng):** **Cho rằng** Spec Card có *Bơm nước mini 5V*, *Quạt DC* hoặc `>= 2` động cơ *Servo SG90* (hoặc tổng dòng đỉnh `> 400 mA`), **Khi** hệ thống chốt phương án, **Thì** hệ thống tự động gắn cảnh báo nguồn mức `HIGH` yêu cầu cấp Nguồn phụ 5V ngoài nối chung `GND` và tự bổ sung module Rơ-le / Nguồn phụ 5V vào BOM.

### US-009: Hiển thị Sơ đồ Nối dây 2D Theo Màu, Checklist Cắm dây & Sinh Code `.ino` Qua Output Gate
- **Liên kết Spec:** `REQ-13`, `REQ-14` (`FR-13`, `FR-14`), `UC-04`, `BR-06`, `NFR-03`, `NFR-04`, `NFR-08` · **Ưu tiên:** Must · **Ước lượng:** 8 SP
- **Câu chuyện:** **Là một** Sinh viên học môn IOT102, **tôi muốn** nhìn sơ đồ nối chân 2D theo màu dây kèm bảng hướng dẫn cắm dây từng bước có ô đánh dấu và tải file code `.ino` khớp tuyệt đối từng số chân trên sơ đồ, **để** cả nhóm lắp mạch và nạp code chạy ngay mà không bị lệch chân giữa hình và code.
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - **AC-1 (Đồng bộ 100% Sơ đồ 2D, Checklist & Code `.ino`):** **Cho rằng** Project đã vượt qua kiểm tra Rule Engine ở trạng thái `SPEC_LOCKED`, **Khi** quá trình sinh giải pháp hoàn tất, **Thì** toàn bộ tác vụ kết thúc trong `<= 45 s` (`HTTP 200`), hiển thị sơ đồ nối dây 2D đúng quy ước màu (`Đỏ = 5V`, `Cam = 3.3V`, `Đen = GND`, `Màu tín hiệu = GPIO`), lưu được trạng thái tick từng bước cắm dây và `100%` hằng số chân trong file `.ino` khớp với sơ đồ.
  - **AC-2 (Output Gate chặn code lệch chân):** **Cho rằng** LLM trả về bản nháp code `.ino` có chứa số chân lệch với `locked_pin_mapping` và vẫn không sửa đúng sau `2` lần retry tự động, **Khi** Output Gate kiểm định thất bại, **Thì** hệ thống hủy lưu bản lỗi, trả mã `HTTP 502` và giữ nguyên không trừ lượt sinh `generation_count` của Project.

### US-010: Xem Hướng dẫn Cấu hình Điều khiển Từ xa Mức 1 (Blynk / Web Supabase)
- **Liên kết Spec:** `REQ-15` (`FR-15`), `UC-04`, `BR-03` · **Ưu tiên:** Must · **Ước lượng:** 3 SP
- **Câu chuyện:** **Là một** Sinh viên học môn IOT102, **tôi muốn** nhận bài hướng dẫn từng bước cách cài đặt Virtual Pin trên Blynk hoặc cách thiết lập cơ sở dữ liệu kết nối Web trên Supabase khớp đúng với các biến trong code `.ino` vừa sinh, **để** cấu hình được phần điều khiển/giám sát từ xa cho đồ án mà không bị sai tên biến mạng.
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - **AC-1 (Hướng dẫn khớp biến mạng):** **Cho rằng** Project chọn chế độ `BLYNK` (hoặc `SUPABASE_WEB`) và đã sinh giải pháp thành công, **Khi** tôi mở Tab *Hướng dẫn điều khiển*, **Thì** hệ thống hiển thị đầy đủ các bước thiết lập kèm bảng ánh xạ `100%` các Virtual Pin `V0..Vn` (với Blynk) hoặc lệnh SQL tạo bảng & cấu hình URL/Key (với Supabase) trùng khớp với code `.ino`.
  - **AC-2 (Chế độ Offline không sinh hướng dẫn Cloud thừa):** **Cho rằng** Project chọn chế độ `OFFLINE`, **Khi** giải pháp được sinh ra, **Thì** Tab hướng dẫn chỉ hiển thị quy trình nạp code Arduino IDE và kiểm tra qua Serial Monitor (`115200 baud`), không hiển thị thông tin cấu hình Blynk hay Supabase gây nhầm lẫn.

### US-011: Mở khóa Chỉnh sửa Phương án & Tái sinh Phiên bản Mới (Regenerate Kèm Diff)
- **Liên kết Spec:** `REQ-16` (`FR-16`), `UC-05`, `BR-09`, `BR-10`, `BR-11` · **Ưu tiên:** Must · **Ước lượng:** 5 SP
- **Câu chuyện:** **Là một** Sinh viên học môn IOT102, **tôi muốn** mở khóa chỉnh sửa lại Project đã chốt khi cửa hàng hết một loại cảm biến hoặc khi nhóm muốn thêm chức năng mới và xem được bảng so sánh những dây nào cần cắm lại, **để** cập nhật mạch đang lắp dở mà không phải tháo tung toàn bộ hay chat lại từ đầu.
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - **AC-1 (Tái sinh Snapshot v2 & Giữ nguyên v1):** **Cho rằng** Project đang ở trạng thái `GENERATED` với `generation_count < 5`, **Khi** tôi mở khóa chỉnh sửa, thêm `1` module mới và bấm *Xác nhận tái sinh*, **Thì** hệ thống tạo Snapshot mới `v(N+1)` kèm bảng `diff_summary` chỉ rõ linh kiện mua thêm và dây cắm thêm, đồng thời bản Snapshot `vN` cũ vẫn xem lại được nguyên vẹn `100%`.
  - **AC-2 (Chặn khi dùng hết 5 lượt sinh/Project):** **Cho rằng** Project đã đạt `generation_count = 5` (mức tối đa mặc định), **Khi** tôi bấm mở khóa tái sinh lần thứ `6`, **Thì** hệ thống từ chối với mã `HTTP 429` nhưng vẫn cho phép xem và tải toàn bộ `5` phiên bản đã lưu.

---

## Epic 4: Quản trị Kho Linh kiện Chuẩn, Chủ đề Mẫu, Quota & Phân tích Thương mại hóa

### US-012: Quản trị Kho Linh kiện Chuẩn IOT102 & Lưu trữ Mềm (`ARCHIVED`)
- **Liên kết Spec:** `REQ-17`, `REQ-20` (`FR-17`, `FR-20`), `UC-06`, `BR-02`, `BR-11`, `BR-12`, `BR-14` · **Ưu tiên:** Must · **Ước lượng:** 5 SP
- **Câu chuyện:** **Là một** Quản trị viên vận hành hệ thống, **tôi muốn** nạp, cập nhật thông số chân/nguồn/giá/link mua và lưu trữ mềm các linh kiện trong Kho linh kiện chuẩn IOT102, **để** kiểm soát `100%` linh kiện AI được phép sử dụng mà không làm lỗi các Project cũ của sinh viên.
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - **AC-1 (Thêm/cập nhật linh kiện & ghi Audit Log):** **Cho rằng** tôi đăng nhập với vai trò `ADMIN`, **Khi** tôi thêm mới hoặc cập nhật một linh kiện có `component_code` duy nhất và `reference_price_vnd >= 0`, **Thì** hệ thống lưu thành công (`HTTP 201` / `HTTP 200`) và ghi thêm `1` bản ghi vào `audit_logs`.
  - **AC-2 (Xóa mềm & Chặn trái quyền RBAC):** **Cho rằng** một linh kiện đã được tham chiếu trong ít nhất `1` Project hoặc người gọi API chỉ có vai trò `STUDENT`, **Khi** `STUDENT` gọi API quản trị kho hoặc `ADMIN` bấm xóa linh kiện đó, **Thì** `STUDENT` bị chặn với mã `HTTP 403`, còn thao tác xóa của `ADMIN` chỉ chuyển linh kiện sang `ARCHIVED` và giữ nguyên hiển thị ở các Snapshot cũ.

### US-013: Quản lý Chủ đề Mẫu IOT102 & Cấu hình Hạn mức Quota Toàn Hệ thống
- **Liên kết Spec:** `REQ-18`, `REQ-20` (`FR-18`, `FR-20`), `UC-07`, `BR-02`, `BR-13`, `BR-16` · **Ưu tiên:** Must · **Ước lượng:** 3 SP
- **Câu chuyện:** **Là một** Quản trị viên vận hành hệ thống, **tôi muốn** cấu hình các Chủ đề mẫu IOT102 kèm danh sách đồ trường thường phát và điều chỉnh các trần Quota miễn phí, **để** dẫn dắt sinh viên vào đúng khung đề tài chuẩn và kiểm soát chi phí gọi LLM API theo từng giai đoạn vận hành.
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - **AC-1 (Cập nhật Chủ đề mẫu & Quota hợp lệ):** **Cho rằng** tôi đăng nhập vai trò `ADMIN`, **Khi** tôi lưu Chủ đề mẫu chỉ gắn với linh kiện `ACTIVE` hoặc cập nhật Quota trong biên (`1..50` Project, `1..20` lần sinh, `5..500` lượt chat/ngày), **Thì** hệ thống lưu cấu hình với mã `HTTP 200` và ghi nhận vào `audit_logs`.
  - **AC-2 (Chặn cấu hình vượt biên hoặc gắn linh kiện `ARCHIVED`):** **Cho rằng** tôi nhập `max_daily_chat_messages = 0` (ngoài biên `5..500`) hoặc gắn linh kiện `ARCHIVED` vào chủ đề mẫu, **Khi** tôi bấm lưu, **Thì** hệ thống từ chối tương ứng với mã `HTTP 400` hoặc `HTTP 409`.

### US-014: Xem Dashboard Thống kê Vận hành & Nhu cầu Linh kiện Chuẩn bị Thương mại hóa
- **Liên kết Spec:** `REQ-19`, `REQ-20` (`FR-19`, `FR-20`), `UC-08`, `BR-02`, `BR-14` · **Ưu tiên:** Must · **Ước lượng:** 3 SP
- **Câu chuyện:** **Là một** Quản trị viên vận hành hệ thống, **tôi muốn** theo dõi tỷ lệ sinh viên chốt giải pháp, Top chủ đề hot, Top linh kiện sinh viên thiếu phải mua thêm nhiều nhất và danh sách linh kiện ngoài kho được hỏi nhiều nhất, **để** có số liệu thực tế chuẩn bị nhập combo linh kiện, gắn link bán hàng hoặc bật thu phí giải pháp ở giai đoạn 2.
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - **AC-1 (Truy xuất 4 khối chỉ số kinh doanh):** **Cho rằng** tôi đăng nhập vai trò `ADMIN` và chọn khoảng ngày lọc hợp lệ (`from_date <= to_date`), **Khi** trang Dashboard tải dữ liệu, **Thì** hệ thống trả `HTTP 200` trong `<= 500 ms` hiển thị đủ 4 khối: Phễu chuyển đổi Project, Top Chủ đề IOT102, Bảng xếp hạng Linh kiện cần mua thêm kèm tổng giá trị VND, và Danh sách `unmet_component_requests` cho phép đổi trạng thái xử lý.
  - **AC-2 (Sai khoảng ngày lọc hoặc sai quyền):** **Cho rằng** ngày bắt đầu lớn hơn ngày kết thúc (`from_date > to_date`) hoặc tài khoản `STUDENT` gọi endpoint thống kê, **Khi** gửi yêu cầu tới máy chủ, **Thì** hệ thống từ chối tương ứng với mã `HTTP 400` (sai ngày) hoặc `HTTP 403` (sai vai trò).
