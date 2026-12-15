/**
 * rule-families.mjs — the kinds of business rule a real system always has. A strong analyst asks about them unprompted;
 * here the topic decides which ones apply, a concrete draft rule is proposed for each, and the user corrects the list.
 * Used by ba-session.mjs (round 3 + check) and score.mjs. Zero dependencies.
 */
const fold = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
const OWNERISH = /khach|benh nhan|sinh vien|hoc sinh|hoc vien|doc gia|nguoi mua|thanh vien|phu huynh|chu so huu|\bchu\b|owner|customer|patient|student|member|guest|buyer/;
const BOSS = /quan ly|quan tri|admin|manager|giam doc|truong/;

/** the thing the system is about: the most frequent known noun in the topic */
const NOUNS = ["chiến mã", "ngựa", "thú cưng", "bệnh nhân", "sân", "phòng", "bàn", "xe", "sách", "sản phẩm", "món", "đơn hàng", "khóa học", "lớp học", "học viên", "sinh viên", "hợp đồng", "thiết bị", "tài sản", "nhân viên", "dự án", "công việc", "vé", "tour", "căn hộ", "lô hàng"];
export function mainObject(text) {
  const t = fold(text);
  const best = NOUNS.map((n) => [n, t.split(fold(n)).length - 1]).sort((a, b) => b[1] - a[1])[0];
  return best[1] ? best[0] : "đối tượng";
}
const names = (s) => [...new Set([...(s.roles ?? []).map((r) => r.name), ...(s.flows ?? []).filter((f) => !["dropped", "merged"].includes(f.status)).map((f) => f.actor)].filter(Boolean))];
const textOf = (s) => `${s.topic_excerpt ?? ""}\n${(s.features ?? []).map((f) => f.text).join("\n")}\n${(s.flows ?? []).map((f) => `${f.name} ${(f.steps ?? []).join(" ")}`).join("\n")}`;
const isMulti = (s) => names(s).length > 1 || (s.constraints ?? []).some((c) => c.category === "accounts" && c.mode !== "none");
const flowOf = (s, re) => (s.flows ?? []).find((f) => !["dropped", "merged"].includes(f.status) && re.test(fold(`${f.name} ${f.source ?? ""}`)))?.id ?? "*";

export const FAMILIES = [
  {
    id: "access", label: "ai xem được dữ liệu của ai", type: "Authorization",
    need: (s) => isMulti(s) && (names(s).some((n) => OWNERISH.test(fold(n))) || /cua minh|so huu|ho so/.test(fold(textOf(s)))),
    have: /chi (duoc )?(xem|thay|truy cap)|cua (chinh )?minh|thuoc (quyen )?so huu|nguoi khac/,
    draft: (s, o) => ({ flow: flowOf(s, /so huu|cua minh|ho so|lich su/), statement: `${names(s).find((n) => OWNERISH.test(fold(n))) ?? "Người dùng"} chỉ xem được ${o} và hồ sơ, chi phí, lịch sử của chính mình; mở bản ghi của người khác bị từ chối (HTTP 403), danh sách chỉ trả về bản ghi của mình` }),
  },
  {
    id: "permission", label: "ai được làm gì", type: "Authorization",
    need: isMulti, have: /chi (vai tro |nguoi co |co )?[^.;]{2,60}(duoc|moi co quyen)|phan quyen|rbac|http 403/,
    draft: (s) => ({ flow: "*", statement: `Mỗi thao tác thêm/sửa/duyệt chỉ dành cho vai trò phụ trách (${names(s).slice(0, 5).join(", ")}); vai trò khác gọi thẳng API bị từ chối (HTTP 403); vai trò lấy từ phiên đăng nhập, không lấy từ trình duyệt` }),
  },
  {
    id: "overlap", label: "trùng lịch", type: "Constraint",
    need: (s) => /\blich\b|dat (san|phong|ban|cho|xe)|khung gio|ca (lam|truc)|booking/.test(fold(textOf(s))),
    have: /trung|chong (lich|gio)|giao nhau|overlap/,
    draft: (s, o) => ({ flow: flowOf(s, /\blich\b|dat |\bca\b/), statement: `Không xếp trùng: cùng một ${o}, cùng một nơi hoặc cùng một người phụ trách không có hai lịch giao nhau về giờ (ca 08:00–09:00 và 09:00–10:00 không tính là trùng); trùng → từ chối (HTTP 409) và nêu lịch bị trùng` }),
  },
  {
    id: "limits", label: "giới hạn của số nhập vào", type: "Constraint",
    need: () => true, have: /gioi han|toi (da|thieu)|\bmin\b|\bmax\b|ngoai khoang|tu \d+ den \d+|>=|<=|≥|≤/,
    draft: () => ({ flow: "*", statement: "Mọi số nhập vào có giới hạn nhỏ nhất và lớn nhất ghi trong mô hình dữ liệu (ví dụ điểm 0–10, số lượng ≥ 1); ngoài giới hạn, số âm hoặc sai kiểu bị từ chối (HTTP 400) và chỉ rõ ô sai" }),
  },
  {
    id: "alert", label: "ngưỡng cảnh báo", type: "Action Enabler",
    need: (s) => /canh bao|nguong|bat thuong|sap het|qua tai/.test(fold(textOf(s))),
    have: /canh bao|nguong|alert/,
    draft: (s) => ({ flow: flowOf(s, /canh bao|nguong|sap het/), statement: "Khi chỉ số vượt ngưỡng an toàn hoặc lệch > 20% so với trung bình 3 lần gần nhất, hệ thống tự tạo cảnh báo mức Cao, báo cho người phụ trách và giữ trạng thái \"chưa xử lý\" tới khi có người xác nhận" }),
  },
  {
    id: "unique", label: "mã không được trùng", type: "Constraint",
    need: () => true, have: /duy nhat|khong (duoc )?trung (ma|email|ten)|trung ma|unique/,
    draft: (s, o) => ({ flow: "*", statement: `Mã định danh của ${o} và email tài khoản là duy nhất; trùng → từ chối (HTTP 409); mã đã dùng không cấp lại sau khi lưu trữ` }),
  },
  {
    id: "lifecycle", label: "các bước trạng thái", type: "State",
    need: (s) => /trang thai|tien do|xac nhan|hoan thanh|duyet|xu ly|huy\b/.test(fold(textOf(s))),
    have: /trang thai|chuyen (sang|tu)|->|→|nhap|hoan thanh/,
    draft: (s) => ({ flow: flowOf(s, /trang thai|hoan thanh|xu ly/), statement: "Phiếu và công việc đi đúng thứ tự Mới → Đang xử lý → Hoàn thành (hoặc Đã hủy kèm lý do); nhảy bước hoặc sửa bản ghi đã hoàn thành bị từ chối (HTTP 409); mỗi lần đổi ghi người, giờ, trạng thái cũ và mới" }),
  },
  {
    id: "blocked", label: "khi nào bị chặn", type: "Action Enabler",
    need: (s) => /khoa |cach ly|chan thuong|ngan chan|het hang|no qua han|tam ngung|bao tri/.test(fold(textOf(s))),
    have: /khoa|chan |khong duoc|cam /,
    draft: (s, o) => ({ flow: flowOf(s, /khoa|cach ly|chan thuong|bao tri/), statement: `Khi ${o} đang bị khóa hoặc không đủ điều kiện, hệ thống chặn mọi lịch và đăng ký mới (HTTP 409) và nêu lý do; chỉ người có thẩm quyền chuyên môn được khóa và mở khóa, luôn kèm lý do` }),
  },
  {
    id: "approval", label: "duyệt và tự duyệt", type: "Authorization",
    need: (s) => /duyet|de xuat|phe duyet|xin phep|phieu/.test(fold(textOf(s))),
    have: /tu (phe )?duyet|chinh minh|nguoi (khac )?duyet|duyet/,
    draft: (s) => ({ flow: flowOf(s, /duyet|de xuat|phieu/), statement: `Phiếu đề xuất do ${names(s).find((n) => BOSS.test(fold(n))) ?? "người quản lý"} duyệt; người tạo không tự duyệt phiếu của mình (HTTP 403); từ chối phải có lý do; phiếu đã duyệt không duyệt lại lần hai` }),
  },
  {
    id: "dates", label: "ngày quá khứ và hạn chót", type: "Constraint",
    need: (s) => /\bhan\b|lich|ngay|dinh ky|dang ky|thoi han/.test(fold(textOf(s))),
    have: /qua khu|han (chot|dang ky|nop)|het han|qua han|truoc (ngay|han)/,
    draft: (s) => ({ flow: flowOf(s, /lich|dang ky|dinh ky/), statement: "Không tạo lịch hoặc đăng ký cho ngày đã qua hoặc sau hạn chót (HTTP 400); hạn tính tới 23:59 giờ Việt Nam của ngày đó; giờ lưu UTC; việc định kỳ nhắc trước 7 ngày và chuyển Quá hạn khi trễ" }),
  },
  {
    id: "delete", label: "xóa dữ liệu có lịch sử", type: "Constraint",
    need: () => true, have: /\bxoa\b|luu tru|archiv|append-only/,
    draft: (s, o) => ({ flow: "*", statement: `Xóa ${o} hoặc danh mục đã có lịch sử chỉ là lưu trữ (ẩn khỏi danh sách, vẫn xem lại được); hồ sơ chuyên môn và nhật ký chỉ ghi thêm, không sửa, không xóa` }),
  },
  {
    id: "money", label: "tiền", type: "Computation",
    need: (s) => /chi phi|doanh thu|thanh toan|\bgia\b|tien|hoc phi|luong\b|le phi/.test(fold(textOf(s))),
    have: /vnd|so nguyen|lam tron|khoa so|dong\b/,
    draft: (s) => ({ flow: flowOf(s, /chi phi|doanh thu|thanh toan|tien/), statement: "Tiền lưu số nguyên VND; máy chủ tự tính tổng, không tin tổng gửi từ trình duyệt; tháng đã khóa sổ không sửa, muốn chỉnh phải thêm bút toán điều chỉnh" }),
  },
  {
    id: "audit", label: "nhật ký thao tác", type: "Constraint",
    need: (s) => isMulti(s) && /nhat ky|audit|an toan thong tin|minh bach|y te|benh an|tien/.test(fold(textOf(s))),
    have: /nhat ky|audit|ghi vet|luu vet/,
    draft: () => ({ flow: "*", statement: "Thêm, sửa, duyệt, khóa và truy cập bị từ chối đều ghi nhật ký: ai, vai trò, lúc nào, bản ghi nào, giá trị cũ → mới; nhật ký không sửa, không xóa, lưu tối thiểu 5 năm" }),
  },
];

const activeRules = (s) => (s.rules ?? []).filter((r) => r.status !== "dropped");
/** families the topic needs / families that already have a rule (by tag, or recognisable in the wording) */
export function ruleFamilies(s) {
  const none = s.families_none ?? {};
  const need = FAMILIES.filter((f) => f.need(s) && !(String(none[f.id] ?? "").trim().length >= 10));
  const rules = activeRules(s);
  const have = need.filter((f) => rules.some((r) => r.family === f.id || (!r.family && f.have.test(fold(r.statement)))));
  return { need: need.map((f) => f.id), have: have.map((f) => f.id) };
}
/** one concrete draft rule per missing family; the user corrects the list in round 3 */
export function draftRules(s) {
  const { need, have } = ruleFamilies(s);
  const o = mainObject(textOf(s));
  return FAMILIES.filter((f) => need.includes(f.id) && !have.includes(f.id)).map((f) => ({ family: f.id, type: f.type, ...f.draft(s, o) }));
}
export const familyLabel = (id) => FAMILIES.find((f) => f.id === id)?.label ?? id;
