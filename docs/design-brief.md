# Design brief — IOT102 Studio

## Context
- Domain / users: Nền tảng kỹ thuật giáo dục IoT & trợ lý AI cho Sinh viên FPT học môn IOT102 (làm việc trên laptop và kiểm tra cắm dây trên điện thoại) cùng Quản trị viên nạp kho linh kiện chuẩn.
- What users do most often: (1) Chat AI dẫn dắt để chốt Bảng phương án Spec Card tận dụng đồ trường phát; (2) Đối chiếu Sơ đồ nối dây 2D theo màu + Checklist cắm dây và tải mã nguồn `.ino`.
- Tone: technical, calm, precise.

## Metaphor & signature element
- Metaphor: Bàn kỹ thuật phòng Lab IoT & bản vẽ mạch in (PCB) trên giấy kỹ thuật sáng, ngăn nắp.
- Signature element (the one thing people remember): Khi sinh viên rê hoặc tích chọn một bước trong Bảng Checklist cắm dây, đúng sợi dây màu tương ứng (Đỏ 5V, Cam 3.3V, Đen GND, Xanh GPIO) trên sơ đồ 2D lập tức sáng nổi bật kèm nhãn điện áp an toàn.

## References (inspiration, not imitation)
| Reference (DESIGN.md) | Take | Change |
|---|---|---|
| cal | Bố cục thẻ kỹ thuật sạch sẽ, phân cấp tiêu đề gọn gàng trên nền sáng với khoảng thở rõ ràng | Thay nút đen tuyền bằng sắc xanh mạch PCB (`#0d6e6e`), dùng phông `Space Grotesk` kết hợp `Be Vietnam Pro` hỗ trợ đầy đủ dấu tiếng Việt |
| mercury | Kỷ luật giữ đúng một nút hành động chính nổi bật trên mỗi màn hình, các thao tác phụ dùng nút viền mảnh | Dùng nền bàn lab sáng (`#f4f6f4`) thay vì chế độ tối tím đêm, giữ độ tương phản cao khi sinh viên nhìn mạch ở phòng lab |
| ramp | Đường viền mảnh dẻ giống sổ kỹ thuật, tiết chế màu nhấn và phân tách chữ chính / chữ phụ bằng sắc độ xám | Bổ sung sắc hổ phách đồng (`#c2590a`) dùng tiết chế riêng cho nháp AI và cảnh báo điện áp 3.3V/5V thay cho màu chanh neon |

## Decisions
- Mode: light
- Density: medium
- Type: display Space Grotesk / body Be Vietnam Pro / mono JetBrains Mono (đủ dấu tiếng Việt ă â đ ê ô ơ ư)
- Shape: radius sm `4px` / md `8px` / lg `12px`, đường viền mảnh `#d5ddd9` kết hợp bóng đổ nhẹ cho thẻ nổi
- Motion personality: calm (`160–220 ms`, không nảy quá đà, hỗ trợ `prefers-reduced-motion`)

## Anti-goals
- Tránh màu tím indigo mặc định của các template SaaS AI hay gradient tím-xanh lòe loẹt; tránh nhồi nhét bảng dữ liệu ngang tràn màn hình trên điện thoại 375 px.
