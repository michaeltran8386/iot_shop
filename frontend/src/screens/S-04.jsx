// S-04 Chat AI & Spec Card — Trò chuyện có dẫn dắt với Chatbot AI ưu tiên đồ trường phát, cập nhật Spec Card, kiểm tra xung đột phần cứng và sinh/tái sinh giải pháp (US-005, US-006, US-007, US-011)
import { useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Modal } from "../components/Modal.jsx";
import { Empty, Failed, Loading } from "../components/States.jsx";
import { toast } from "../components/Toast.jsx";
import { api } from "../lib/api.js";
import { useGet } from "../lib/data.js";
import { changed, shake } from "../lib/motion.js";

const DEFAULT_PROMPTS = [
  "Báo cháy bằng cảm biến khói MQ-2 và còi buzzer",
  "Có người chuyển động PIR thì bật đèn LED tự động",
  "Đo nhiệt độ độ ẩm DHT11 trên 32 độ C thì bật quạt qua relay",
  "Quẹt thẻ RFID mở cửa servo SG90 và hiển thị LCD 16x2",
  "Thêm camera AI nhận diện khuôn mặt",
];

function parseJson(raw, fallback) {
  if (raw && typeof raw === "object") return raw;
  try {
    return JSON.parse(String(raw ?? "")) ?? fallback;
  } catch {
    return fallback;
  }
}

function recomputeTally(mcuCode, functions) {
  const counts = new Map([[mcuCode, 1]]);
  for (const fn of functions) {
    if (fn.enabled === false) continue;
    for (const code of [...(fn.input_component_codes ?? []), ...(fn.output_component_codes ?? [])]) {
      if (code && code !== mcuCode) counts.set(code, (counts.get(code) ?? 0) + 1);
    }
  }
  return [...counts.entries()].map(([component_code, qty_required]) => ({ component_code, qty_required }));
}

export default function Screen() {
  const { id } = useParams();
  const go = useNavigate();

  const { data: listData, loading: listLoading, error: listErr, reload: reloadList } = useGet("/projects?size=50", ["projects"]);
  const { data: compData } = useGet("/v1/catalog/components", ["iot_components"]);
  const { data: quota, reload: reloadQuota } = useGet("/v1/quotas/me", ["projects", "chat_messages"]);

  const projects = listData?.items ?? [];
  const activeId = useMemo(() => {
    if (id) return Number(id);
    const active = projects.find((p) => p.status !== "ARCHIVED") ?? projects[0];
    return active?.id ?? null;
  }, [id, projects]);

  const { data: workspace, loading: wsLoading, error: wsErr, reload: reloadWs } = useGet(
    activeId ? `/v1/projects/${activeId}/workspace` : null,
    ["projects", "chat_messages", "project_owned_items"],
  );

  const components = compData?.items ?? [];
  const compMap = useMemo(() => new Map(components.map((c) => [c.component_code, c])), [components]);
  const peripherals = useMemo(() => components.filter((c) => c.category !== "MCU"), [components]);

  const [prompt, setPrompt] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatErr, setChatErr] = useState(null);
  const [unmetNotice, setUnmetNotice] = useState([]);
  const [hwResult, setHwResult] = useState(null);
  const [hwBusy, setHwBusy] = useState(false);
  const [genBusy, setGenBusy] = useState(false);
  const [editFn, setEditFn] = useState(null);
  const [selectedFnId, setSelectedFnId] = useState(null);

  const chatFormRef = useRef(null);
  const specBoxRef = useRef(null);

  const project = workspace?.project ?? null;
  const topic = workspace?.topic ?? null;
  const ownedItems = workspace?.owned_items ?? [];
  const messages = workspace?.messages ?? [];
  const ownedSet = useMemo(() => new Set(ownedItems.filter((o) => o.qty_owned > 0).map((o) => o.component_code)), [ownedItems]);

  const specCard = useMemo(() => parseJson(project?.spec_card_json, { functions: [], required_components_tally: [] }), [project]);
  const functions = Array.isArray(specCard.functions) ? specCard.functions : [];

  const samplePrompts = useMemo(() => {
    const fromTopic = parseJson(topic?.sample_prompts_json, []);
    return Array.isArray(fromTopic) && fromTopic.length ? fromTopic : DEFAULT_PROMPTS;
  }, [topic]);

  const activeFn = useMemo(
    () => functions.find((f) => f.func_id === selectedFnId) ?? functions[0] ?? null,
    [functions, selectedFnId],
  );

  const isLockedGenerated = project?.status === "GENERATED";
  const isArchived = project?.status === "ARCHIVED";
  const canEditSpec = Boolean(project) && ["DRAFT", "EDITING"].includes(project.status);
  const unoWifiConflict = project?.mcu_component_code === "MCU_ARDUINO_UNO_R3" && project?.connectivity_mode !== "OFFLINE";

  const saveSpecCard = async (nextSpec, msg = "Đã cập nhật Spec Card") => {
    if (!activeId || !project) return;
    const mcu = nextSpec.mcu_component_code ?? project.mcu_component_code;
    const payload = {
      ...nextSpec,
      mcu_component_code: mcu,
      required_components_tally: recomputeTally(mcu, nextSpec.functions ?? []),
    };
    await api.patch(`/v1/projects/${activeId}/spec-card`, { spec_card: payload });
    setHwResult(null);
    changed(specBoxRef.current);
    toast(msg);
    await reloadWs();
  };

  const sendChat = async (e) => {
    e.preventDefault();
    setChatErr(null);
    if (!activeId) return;
    const text = prompt.trim();
    if (!text) {
      setChatErr("Vui lòng nhập mô tả chức năng hoặc câu hỏi cho AI.");
      shake(chatFormRef.current?.querySelector(".field-prompt") ?? chatFormRef.current);
      return;
    }
    setChatBusy(true);
    try {
      const res = await api.post(`/v1/projects/${activeId}/chat`, { message: text });
      setPrompt("");
      setUnmetNotice(res.unmet_requests ?? []);
      setHwResult(null);
      changed(specBoxRef.current);
      if (res.unmet_requests?.length) {
        toast("Có linh kiện ngoài kho IOT102 — AI đã ghi nhận và gợi ý thay thế (BR-08)");
      } else {
        toast("AI đã phân tích và đồng bộ vào Spec Card");
      }
      await Promise.all([reloadWs(), reloadQuota()]);
    } catch (err) {
      setChatErr(err?.message ?? "Không thể gửi tin nhắn AI");
      shake(chatFormRef.current);
      toast(err);
    } finally {
      setChatBusy(false);
    }
  };

  const handleConnectivityChange = async (nextMode) => {
    if (!canEditSpec || !project) return;
    try {
      await saveSpecCard({ ...specCard, connectivity_mode: nextMode }, `Đã chuyển chế độ kết nối sang ${nextMode}`);
    } catch (err) {
      toast(err);
    }
  };

  const handleAcceptFunction = async (fn) => {
    if (!fn || !canEditSpec) return;
    const nextFns = functions.map((f) => (f.func_id === fn.func_id ? { ...f, enabled: true } : f));
    try {
      await saveSpecCard({ ...specCard, functions: nextFns }, `Đã chấp nhận "${fn.title_vi}" vào Spec Card`);
    } catch (err) {
      toast(err);
    }
  };

  const handleRemoveFunction = async (fn) => {
    if (!fn || !canEditSpec) return;
    const prevFns = functions;
    const nextFns = functions.filter((f) => f.func_id !== fn.func_id);
    try {
      await api.patch(`/v1/projects/${activeId}/spec-card`, {
        spec_card: {
          ...specCard,
          functions: nextFns,
          required_components_tally: recomputeTally(project.mcu_component_code, nextFns),
        },
      });
      setHwResult(null);
      changed(specBoxRef.current);
      await reloadWs();
      toast(`Đã loại bỏ "${fn.title_vi}"`, {
        undo: async () => {
          await saveSpecCard({ ...specCard, functions: prevFns }, `Đã khôi phục "${fn.title_vi}"`);
        },
      });
    } catch (err) {
      toast(err);
    }
  };

  const handleSaveEditFn = async (e) => {
    e.preventDefault();
    if (!editFn) return;
    const updated = {
      func_id: editFn.func_id,
      title_vi: editFn.title_vi.trim() || "Chức năng mới",
      enabled: true,
      input_component_codes: editFn.inputCode ? [editFn.inputCode] : [],
      condition_vi: editFn.condition_vi.trim() || "Khi đạt ngưỡng kích hoạt",
      output_component_codes: editFn.outputCode ? [editFn.outputCode] : [],
      remote_sync: project?.connectivity_mode === "OFFLINE" ? "Xử lý tại chỗ" : `Đồng bộ ${project?.connectivity_mode}`,
    };
    const exists = functions.some((f) => f.func_id === updated.func_id);
    const nextFns = exists ? functions.map((f) => (f.func_id === updated.func_id ? updated : f)) : [...functions, updated];
    try {
      await saveSpecCard({ ...specCard, functions: nextFns }, "Đã lưu chỉnh sửa chức năng trong Spec Card");
      setEditFn(null);
    } catch (err) {
      toast(err);
    }
  };

  const handleValidateHardware = async () => {
    if (!activeId) return;
    setHwBusy(true);
    try {
      const res = await api.post(`/v1/projects/${activeId}/validate-hardware`, {});
      setHwResult({ ok: true, bom: res.bom, wiring: res.wiring_preview });
      changed(specBoxRef.current);
      toast("Kiểm tra phần cứng hợp lệ — sẵn sàng sinh giải pháp!");
    } catch (err) {
      setHwResult({
        ok: false,
        message: err?.message ?? "Xung đột phần cứng",
        code: err?.data?.code,
        options: err?.data?.resolution_options ?? [],
      });
      shake(specBoxRef.current);
      toast(err);
    } finally {
      setHwBusy(false);
    }
  };

  const applyResolution = async (opt) => {
    if (!project) return;
    try {
      if (opt.action === "SWITCH_MCU" && opt.target_mcu) {
        await saveSpecCard({ ...specCard, mcu_component_code: opt.target_mcu }, `Đã đổi mạch sang ${opt.target_mcu}`);
      } else if (opt.action === "SWITCH_CONNECTIVITY" && opt.target_mode) {
        await saveSpecCard({ ...specCard, connectivity_mode: opt.target_mode }, `Đã chuyển chế độ về ${opt.target_mode}`);
      }
      setHwResult(null);
    } catch (err) {
      toast(err);
    }
  };

  const handleGenerate = async () => {
    if (!activeId) return;
    setGenBusy(true);
    try {
      const res = await api.post(`/v1/projects/${activeId}/generate`, {});
      toast(`Đã sinh hồ sơ giải pháp v${res.snapshot.version_number} thành công!`);
      go(`/ho-so-mach-noi-day/${activeId}`);
    } catch (err) {
      if (err?.data?.resolution_options) {
        setHwResult({
          ok: false,
          message: err?.message,
          code: err?.data?.code,
          options: err?.data?.resolution_options,
        });
      }
      shake(specBoxRef.current);
      toast(err);
    } finally {
      setGenBusy(false);
    }
  };

  const handleUnlockEdit = async () => {
    if (!activeId) return;
    try {
      await api.post(`/v1/projects/${activeId}/unlock-edit`, {});
      toast("Đã mở khóa chỉnh sửa phương án — bạn có thể chat thêm và tái sinh phiên bản mới");
      await reloadWs();
    } catch (err) {
      toast(err);
    }
  };

  const openEditorFor = (fn) => {
    const base = fn ?? {
      func_id: `FN-${String(functions.length + 1).padStart(2, "0")}`,
      title_vi: "",
      input_component_codes: [peripherals.find((c) => c.category === "SENSOR")?.component_code ?? ""],
      condition_vi: "",
      output_component_codes: [peripherals.find((c) => c.category === "ACTUATOR")?.component_code ?? ""],
    };
    setEditFn({
      func_id: base.func_id,
      title_vi: base.title_vi ?? "",
      inputCode: base.input_component_codes?.[0] ?? "",
      condition_vi: base.condition_vi ?? "",
      outputCode: base.output_component_codes?.[0] ?? "",
    });
  };

  return (
    <main className="page" data-screen="S-04">
      <header>
        <div>
          <h1>Chat AI & Spec Card</h1>
          <p>Trò chuyện có dẫn dắt với Chatbot AI ưu tiên đồ trường phát, cập nhật Spec Card, kiểm tra xung đột phần cứng và sinh/tái sinh giải pháp</p>
        </div>
        <div className="row-actions">
          {projects.length > 0 && (
            <label className="field" style={{ minWidth: "230px" }}>
              <span>Đồ án đang tư vấn</span>
              <select
                value={activeId ?? ""}
                onChange={(e) => {
                  setHwResult(null);
                  setUnmetNotice([]);
                  setSelectedFnId(null);
                  go(`/chat-ai-spec-card/${e.target.value}`);
                }}
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.project_title} ({p.status})
                  </option>
                ))}
              </select>
            </label>
          )}
          {quota && (
            <div className="quota-pill">
              <span>Chat hôm nay</span>
              <strong>
                {quota.usage.daily_chat_messages} / {quota.limits.max_daily_chat_messages}
              </strong>
            </div>
          )}
        </div>
      </header>

      {listErr && <Failed error={listErr} retry={reloadList}>Không tải được danh sách đồ án.</Failed>}
      {!listErr && !listLoading && !activeId && (
        <Empty
          action={
            <button type="button" className="btn primary" onClick={() => go("/khai-bao-do-an")}>
              Khai báo đồ án đầu tiên
            </button>
          }
        >
          Bạn chưa có đồ án IOT102 nào để tư vấn. Hãy tạo đồ án mới và khai báo linh kiện trường phát trước.
        </Empty>
      )}
      {activeId && wsLoading && !workspace && <Loading rows={5} />}
      {activeId && wsErr && <Failed error={wsErr} retry={reloadWs}>Chưa tải được không gian tư vấn đồ án #{activeId}.</Failed>}

      <section className="workspace-split">
        {/* Left: Guided AI Chat */}
        <div className="panel" style={{ display: "grid", gap: "14px" }}>
          <div className="fn-head">
            <div>
              <h2>Trợ lý thiết kế IOT102</h2>
              <small className="muted">
                Mạch chính: <strong>{compMap.get(project?.mcu_component_code)?.name_vi ?? project?.mcu_component_code ?? "Chưa chọn"}</strong> · Sẵn có:{" "}
                {ownedItems.length ? `${ownedItems.length} loại linh kiện` : "Chưa khai báo"}
              </small>
            </div>
            {activeId && (
              <button type="button" className="btn quiet" onClick={() => go(`/khai-bao-do-an/${activeId}`)}>
                Sửa đồ sẵn có
              </button>
            )}
          </div>

          {ownedItems.length > 0 && (
            <section className="chip-row" aria-label="Linh kiện trường phát sẵn có">
              {ownedItems.map((o) => (
                <span key={o.component_code} className="tag status-ok">
                  ✓ {o.name_vi} (x{o.qty_owned})
                </span>
              ))}
            </section>
          )}

          <div className="chat-thread" style={{ display: "grid", gap: "10px", maxHeight: "360px", overflowY: "auto", paddingRight: "4px" }}>
            {messages.map((m) => (
              <article
                key={m.id}
                className="fn-item"
                style={{
                  background: m.sender_role === "USER" ? "color-mix(in srgb, var(--color-primary) 8%, var(--color-surface))" : "var(--color-canvas)",
                  borderLeft: m.sender_role === "ASSISTANT" ? "3px solid var(--color-primary)" : undefined,
                }}
              >
                <div className="fn-head">
                  <strong>{m.sender_role === "USER" ? "Nhóm sinh viên" : "AI Tư vấn IOT102"}</strong>
                  <small className="muted">{m.model_name ?? "user"}</small>
                </div>
                <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{m.content}</p>
              </article>
            ))}
          </div>

          {unmetNotice.length > 0 && (
            <div className="alert-banner warn" role="status">
              <strong>Phát hiện yêu cầu linh kiện ngoài Kho IOT102 (BR-08)</strong>
              {unmetNotice.map((u) => (
                <span key={u.requested_keyword}>
                  Từ khóa <code>{u.requested_keyword}</code> chưa có trong Kho chuẩn. Gợi ý thay thế: {u.suggested_alternative}
                </span>
              ))}
            </div>
          )}

          <div>
            <small className="muted" style={{ display: "block", marginBottom: "6px" }}>
              Gợi ý câu hỏi nhanh theo chuẩn Input → Điều kiện → Output:
            </small>
            <div className="chip-row">
              {samplePrompts.map((text) => (
                <button
                  key={text}
                  type="button"
                  className="quick-chip"
                  disabled={!canEditSpec}
                  onClick={() => setPrompt(text)}
                >
                  + {text}
                </button>
              ))}
            </div>
          </div>

          <form ref={chatFormRef} onSubmit={sendChat} noValidate style={{ display: "grid", gap: "10px" }}>
            <label className="field field-prompt">
              <span>Mô tả chức năng mong muốn</span>
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                disabled={!canEditSpec || chatBusy}
                aria-invalid={Boolean(chatErr)}
                placeholder="Ví dụ: Khi có khói MQ-2 vượt ngưỡng thì bật còi báo cháy và gửi cảnh báo lên Blynk..."
              />
            </label>
            {chatErr && <p className="error" role="alert">{chatErr}</p>}
            <div className="row-actions" style={{ justifyContent: "flex-end" }}>
              <button type="submit" data-motion="save" className="btn primary" disabled={!canEditSpec || chatBusy}>
                {chatBusy ? "AI đang phân tích..." : "Gửi tư vấn AI"}
              </button>
            </div>
          </form>
        </div>

        {/* Right: Live Spec Card + Hardware Gate */}
        <div ref={specBoxRef} className="panel spec-card">
          <div className="fn-head">
            <div>
              <span className="spec-badge">Spec Card · Trạng thái: {project?.status ?? "DRAFT"}</span>
              <h2>Bảng phương án chốt</h2>
            </div>
            <span className="tag mono">
              Đã sinh {project?.generation_count ?? 0}/5
            </span>
          </div>

          <label className="field">
            <span>Chế độ kết nối</span>
            <select
              value={project?.connectivity_mode ?? "OFFLINE"}
              disabled={!canEditSpec}
              onChange={(e) => handleConnectivityChange(e.target.value)}
            >
              <option value="OFFLINE">OFFLINE — Chạy tự động tại chỗ</option>
              <option value="BLYNK">BLYNK — App Blynk Cloud trên điện thoại</option>
              <option value="SUPABASE_WEB">SUPABASE_WEB — Web Dashboard qua REST API</option>
            </select>
          </label>

          {isLockedGenerated && (
            <div className="alert-banner warn" role="status">
              <strong>Đồ án đang ở trạng thái Đã sinh giải pháp (v{project.latest_version_no})</strong>
              <span>Để thêm/bớt chức năng hoặc tái sinh phiên bản mới (tối đa 5 lần), hãy bấm Mở khóa chỉnh sửa.</span>
              <div>
                <button type="button" className="btn primary" onClick={handleUnlockEdit}>
                  Mở khóa chỉnh sửa phương án
                </button>
              </div>
            </div>
          )}

          {isArchived && (
            <div className="alert-banner warn" role="status">
              <strong>Đồ án đã lưu trữ (ARCHIVED)</strong>
              <span>Chỉ xem lại lịch sử, không thể sinh thêm phiên bản mới.</span>
            </div>
          )}

          <div className="fn-head">
            <strong>Danh sách chức năng ({functions.length})</strong>
            {canEditSpec && (
              <button type="button" className="btn quiet" onClick={() => openEditorFor(null)}>
                + Thêm chức năng
              </button>
            )}
          </div>

          <ul className="fn-list">
            {functions.map((fn) => {
              const selected = activeFn?.func_id === fn.func_id;
              return (
                <li
                  key={fn.func_id}
                  className={`fn-item ${fn.enabled === false ? "off" : ""}`}
                  style={{ borderColor: selected ? "var(--color-primary)" : undefined }}
                >
                  <div className="fn-head">
                    <div>
                      <small className="muted">Tên chức năng chuẩn hóa</small>
                      <strong style={{ display: "block" }}>{fn.title_vi}</strong>
                    </div>
                    <span className={`tag ${fn.enabled === false ? "status-muted" : "status-ok"}`}>
                      {fn.enabled === false ? "Đề xuất chờ duyệt" : "Đã vào Spec"}
                    </span>
                  </div>

                  <div>
                    <small className="muted">Cảm biến đầu vào & Điều kiện ngưỡng</small>
                    <p style={{ margin: "2px 0 0" }}>
                      {(fn.input_component_codes ?? []).map((c) => compMap.get(c)?.name_vi ?? c).join(", ") || "Chưa chọn"} — {fn.condition_vi}
                    </p>
                  </div>

                  <div>
                    <small className="muted">Thiết bị đầu ra & Mã linh kiện trong Kho</small>
                    <div className="chip-row" style={{ marginTop: "4px" }}>
                      {(fn.output_component_codes ?? []).map((c) => (
                        <span key={c} className={`tag ${ownedSet.has(c) ? "status-ok" : ""}`}>
                          {compMap.get(c)?.name_vi ?? c} ({c}) {ownedSet.has(c) ? "· Sẵn có 0đ" : ""}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <small className="muted">Cảnh báo tương thích WiFi / Số chân GPIO</small>
                    <p style={{ margin: "2px 0 0", color: unoWifiConflict ? "var(--color-danger)" : "var(--color-ink-muted)" }}>
                      {unoWifiConflict
                        ? "Xung đột BR-03: Arduino Uno R3 không có WiFi tích hợp."
                        : `Tương thích ${project?.mcu_component_code ?? "MCU"} (${project?.connectivity_mode ?? "OFFLINE"}).`}
                    </p>
                  </div>

                  <div className="row-actions" style={{ justifyContent: "flex-start", marginTop: "6px" }}>
                    <button
                      type="button"
                      data-motion="approve"
                      className="btn quiet"
                      disabled={!canEditSpec}
                      onClick={() => handleAcceptFunction(fn)}
                    >
                      Chấp nhận đề xuất vào Spec Card
                    </button>
                    <button
                      type="button"
                      data-motion="status"
                      className="btn quiet"
                      disabled={!canEditSpec}
                      onClick={() => openEditorFor(fn)}
                    >
                      Sửa chức năng / đổi linh kiện
                    </button>
                    <button
                      type="button"
                      data-motion="remove"
                      className="btn quiet"
                      disabled={!canEditSpec}
                      onClick={() => handleRemoveFunction(fn)}
                    >
                      Loại bỏ chức năng
                    </button>
                  </div>
                </li>
              );
            })}

            {functions.length === 0 && (
              <li className="fn-item">
                <p style={{ margin: 0 }}>
                  Chưa có chức năng nào. Hãy chọn một gợi ý nhanh bên trái hoặc nhập mô tả chức năng rồi bấm <strong>Gửi tư vấn AI</strong>.
                </p>
                <div className="row-actions" style={{ justifyContent: "flex-start", marginTop: "8px" }}>
                  <button type="button" className="btn quiet" disabled>
                    Chấp nhận đề xuất vào Spec Card
                  </button>
                  <button type="button" className="btn quiet" disabled={!canEditSpec} onClick={() => openEditorFor(null)}>
                    Sửa chức năng / đổi linh kiện
                  </button>
                  <button type="button" className="btn quiet" disabled>
                    Loại bỏ chức năng
                  </button>
                </div>
              </li>
            )}
          </ul>

          {hwResult && !hwResult.ok && (
            <div className="alert-banner" role="alert">
              <strong>Lỗi phần cứng ({hwResult.code ?? "422"})</strong>
              <span>{hwResult.message}</span>
              {hwResult.options?.length > 0 && (
                <div className="row-actions" style={{ justifyContent: "flex-start" }}>
                  {hwResult.options.map((opt) => (
                    <button key={opt.label_vi} type="button" className="btn primary" onClick={() => applyResolution(opt)}>
                      {opt.label_vi}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {hwResult?.ok && (
            <div className="alert-banner" style={{ borderColor: "var(--color-success)", background: "color-mix(in srgb, var(--color-success) 7%, var(--color-surface))" }}>
              <strong>✓ Kiểm tra Rule Engine đạt chuẩn IOT102</strong>
              <span>
                Dự toán mua thêm: <strong>{Number(hwResult.bom?.total_additional_cost_vnd ?? 0).toLocaleString("vi-VN")} đ</strong> · Không trùng chân GPIO.
              </span>
            </div>
          )}

          <div className="row-actions" style={{ justifyContent: "space-between", paddingTop: "8px", borderTop: "1px solid var(--color-border)" }}>
            <button type="button" className="btn quiet" disabled={!activeId || hwBusy} onClick={handleValidateHardware}>
              {hwBusy ? "Đang kiểm tra..." : "Kiểm tra phần cứng"}
            </button>
            <div className="row-actions">
              {project?.latest_version_no > 0 && (
                <button type="button" className="btn quiet" onClick={() => go(`/ho-so-mach-noi-day/${activeId}`)}>
                  Xem hồ sơ (v{project.latest_version_no})
                </button>
              )}
              <button
                type="button"
                data-motion="approve"
                className="btn primary"
                disabled={!canEditSpec || genBusy || functions.length === 0}
                onClick={handleGenerate}
              >
                {genBusy ? "Đang sinh code & sơ đồ..." : "Xác nhận chốt & Sinh giải pháp"}
              </button>
            </div>
          </div>
        </div>
      </section>

      {editFn && (
        <Modal title="Sửa chức năng & Đổi linh kiện IOT102" onClose={() => setEditFn(null)} wide>
          <form onSubmit={handleSaveEditFn} style={{ display: "grid", gap: "12px" }}>
            <label className="field">
              <span>Tên chức năng chuẩn hóa</span>
              <input
                type="text"
                required
                value={editFn.title_vi}
                onChange={(e) => setEditFn((prev) => ({ ...prev, title_vi: e.target.value }))}
                placeholder="Ví dụ: Phát hiện khói & còi báo cháy"
              />
            </label>
            <label className="field">
              <span>Cảm biến đầu vào (Kho ACTIVE)</span>
              <select
                value={editFn.inputCode}
                onChange={(e) => setEditFn((prev) => ({ ...prev, inputCode: e.target.value }))}
              >
                <option value="">-- Không dùng cảm biến --</option>
                {peripherals.filter((c) => ["SENSOR", "INTERFACE"].includes(c.category)).map((c) => (
                  <option key={c.component_code} value={c.component_code}>
                    {c.name_vi} ({c.component_code})
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Điều kiện ngưỡng kích hoạt</span>
              <input
                type="text"
                required
                value={editFn.condition_vi}
                onChange={(e) => setEditFn((prev) => ({ ...prev, condition_vi: e.target.value }))}
                placeholder="Ví dụ: Nồng độ khói > ngưỡng an toàn hoặc nhiệt độ > 32°C"
              />
            </label>
            <label className="field">
              <span>Thiết bị đầu ra (Kho ACTIVE)</span>
              <select
                value={editFn.outputCode}
                onChange={(e) => setEditFn((prev) => ({ ...prev, outputCode: e.target.value }))}
              >
                <option value="">-- Chọn thiết bị đầu ra --</option>
                {peripherals.filter((c) => ["ACTUATOR", "DISPLAY", "POWER"].includes(c.category)).map((c) => (
                  <option key={c.component_code} value={c.component_code}>
                    {c.name_vi} ({c.component_code})
                  </option>
                ))}
              </select>
            </label>
            <div className="row-actions" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="btn quiet" onClick={() => setEditFn(null)}>
                Hủy
              </button>
              <button type="submit" className="btn primary">
                Lưu chức năng
              </button>
            </div>
          </form>
        </Modal>
      )}
    </main>
  );
}
