// S-06 Kho linh kiện — Quản lý toàn bộ 3 dòng vi điều khiển chuẩn và các module cảm biến/chấp hành để AI và Rule Engine sử dụng không sai chân (US-012)
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { DataTable } from "../components/DataTable.jsx";
import { ArduinoLibrariesBuilder, PinSchemaBuilder } from "../components/JsonVisualBuilders.jsx";
import { Modal } from "../components/Modal.jsx";
import { RecordForm } from "../components/RecordForm.jsx";
import { toast } from "../components/Toast.jsx";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { changed } from "../lib/motion.js";

const ENUM_LABELS = {
  category: {
    MCU: "Vi điều khiển",
    SENSOR: "Cảm biến",
    ACTUATOR: "Chấp hành",
    DISPLAY: "Hiển thị",
    COMMUNICATION: "Giao tiếp",
    INTERFACE: "Nhập liệu",
    POWER_ACCESSORY: "Nguồn & Phụ kiện",
  },
  status: {
    ACTIVE: "Đang hỗ trợ",
    ARCHIVED: "Đã lưu trữ",
  },
  operating_voltage: {
    "3.3V": "3.3V",
    "5V": "5V",
    "3.3V_5V": "3.3V / 5V",
    "5V_12V_EXT": "5V–12V (Nguồn ngoài)",
  },
};

const DEFAULT_PIN_SCHEMA =
  '{"interface_type":"DIGITAL_IN","module_terminals":[{"terminal":"VCC","connects_to":"POWER_3V3"},{"terminal":"GND","connects_to":"GND"},{"terminal":"OUT","connects_to":"DIGITAL_IN"}]}';

const COLUMNS = [
  { name: "component_code", label: "Mã linh kiện", render: (r) => <span className="mono">{r.component_code}</span> },
  { name: "name_vi", label: "Tên linh kiện" },
  {
    name: "category",
    label: "Nhóm linh kiện",
    render: (r) => <span className="tag">{ENUM_LABELS.category[r.category] ?? r.category}</span>,
  },
  {
    name: "operating_voltage",
    label: "Điện áp hoạt động",
    render: (r) => ENUM_LABELS.operating_voltage[r.operating_voltage] ?? String(r.operating_voltage ?? "").replace(/_/g, "/"),
  },
  {
    name: "reference_price_vnd",
    label: "Giá tham khảo",
    render: (r) => (
      <span style={{ whiteSpace: "nowrap" }}>
        {Number(r.reference_price_vnd) > 0 ? `${Number(r.reference_price_vnd).toLocaleString("vi-VN")} đ` : "Chưa có giá"}
      </span>
    ),
  },
  {
    name: "status",
    label: "Trạng thái",
    render: (r) => (
      <span className={`tag ${r.status === "ACTIVE" ? "status-ok" : "status-muted"}`}>{ENUM_LABELS.status[r.status] ?? r.status}</span>
    ),
  },
];
const FIELDS = [
  { name: "component_code", label: "Mã linh kiện" },
  { name: "name_vi", label: "Tên linh kiện" },
  { name: "category", label: "Nhóm linh kiện" },
  { name: "image_url", label: "Ảnh minh họa" },
  { name: "operating_voltage", label: "Điện áp hoạt động" },
  { name: "logic_voltage_v", label: "Điện áp logic" },
  { name: "peak_current_ma", label: "Dòng tiêu thụ đỉnh" },
  { name: "requires_external_power", label: "Cần nguồn phụ ngoài" },
  { name: "has_builtin_wifi", label: "Có WiFi tích hợp" },
  { name: "is_common_school_issued", label: "Đồ trường thường phát" },
  { name: "reference_price_vnd", label: "Giá tham khảo" },
  { name: "purchase_url", label: "Link mua tham khảo" },
  { name: "status", label: "Trạng thái" },
];

export default function Screen() {
  const { can } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [edit, setEdit] = useState(null); // null | {} (new) | row
  const [libsJson, setLibsJson] = useState("[]");
  const [pinSchemaJson, setPinSchemaJson] = useState(DEFAULT_PIN_SCHEMA);

  const openEdit = (row) => {
    setLibsJson(row?.arduino_libraries_json ?? "[]");
    setPinSchemaJson(row?.pin_schema_json ?? DEFAULT_PIN_SCHEMA);
    setEdit(row);
  };

  useEffect(() => {
    const prefill = searchParams.get("prefill");
    if (!prefill) return;
    setLibsJson("[]");
    setPinSchemaJson(DEFAULT_PIN_SCHEMA);
    setEdit({
      name_vi: prefill,
      status: "ACTIVE",
      operating_voltage: "3.3V_5V",
      logic_voltage_v: 3.3,
      category: "SENSOR",
    });
    const next = new URLSearchParams(searchParams);
    next.delete("prefill");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const toggleArchive = async (row, reload, ev) => {
    const btn = ev?.currentTarget;
    try {
      const res = await api.post(`/v1/admin/components/${row.id}/archive`, {});
      if (btn) changed(btn);
      toast(res.item.status === "ARCHIVED" ? `Đã lưu trữ mềm ${row.name_vi} (BR-11)` : `Đã kích hoạt lại ${row.name_vi}`);
      reload();
    } catch (err) {
      toast(err);
    }
  };

  return (
    <main className="page" data-screen="S-06">
      <header>
        <div>
          <h1>Kho linh kiện</h1>
          <p>Quản lý toàn bộ 3 dòng vi điều khiển chuẩn và các module cảm biến/chấp hành để AI và Rule Engine sử dụng không sai chân</p>
        </div>
        {can("create", "iot_components") && (
          <button type="button" className="btn primary" onClick={() => openEdit({})}>
            Thêm linh kiện chuẩn
          </button>
        )}
      </header>
      <DataTable
        table="iot_components"
        columns={COLUMNS}
        filters={["category", "status", "operating_voltage"]}
        enumLabels={ENUM_LABELS}
        empty='Chưa có linh kiện nào trong Kho chuẩn IOT102. Bấm "Thêm linh kiện chuẩn" để nạp dữ liệu.'
        error="Chưa tải được Kho linh kiện chuẩn. Kiểm tra kết nối rồi bấm Thử lại."
        actions={(row, reload) => (
          <>
            {can("update", "iot_components") && (
              <button type="button" className="btn quiet" onClick={() => openEdit(row)}>
                Sửa
              </button>
            )}
            {can("update", "iot_components") && (
              <button type="button" data-motion="status" className="btn quiet" onClick={(ev) => toggleArchive(row, reload, ev)}>
                {row.status === "ARCHIVED" ? "Kích hoạt lại" : "Lưu trữ mềm"}
              </button>
            )}
          </>
        )}
      />
      {edit && (
        <Modal title={edit.id ? "Sửa kho linh kiện chuẩn IOT102" : "Thêm linh kiện chuẩn"} onClose={() => setEdit(null)} wide>
          <RecordForm
            table="iot_components"
            fields={FIELDS}
            item={edit.id ? edit : undefined}
            initial={edit}
            fixed={{ arduino_libraries_json: libsJson, pin_schema_json: pinSchemaJson }}
            submit={edit.id ? "Lưu cập nhật" : "Thêm linh kiện chuẩn"}
            done={() => setEdit(null)}
            onCancel={() => setEdit(null)}
          >
            <ArduinoLibrariesBuilder value={libsJson} onChange={setLibsJson} />
            <PinSchemaBuilder category={edit.category} value={pinSchemaJson} onChange={setPinSchemaJson} />
          </RecordForm>
        </Modal>
      )}
    </main>
  );
}
