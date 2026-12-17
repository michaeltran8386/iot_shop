// S-04 Chat AI & Spec Card — Bố cục kiểu Cursor IDE tận dụng toàn màn hình: Trái = Lưới Phương án chốt (Dễ trước, bấm Chi tiết mở Modal), Phải = Sidebar Chat AI (US-005..US-011)
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Modal } from "../components/Modal.jsx";
import { MarkdownText } from "../components/MarkdownText.jsx";
import { useFlip } from "../components/Motion.jsx";

const STATUS_LABEL_VI = {
  DRAFT: "Nháp",
  EDITING: "Đang chỉnh sửa",
  SPEC_LOCKED: "Đang xử lý",
  GENERATED: "Đã sinh",
  ARCHIVED: "Đã lưu trữ",
};
import { Empty, Failed, Loading } from "../components/States.jsx";
import { toast } from "../components/Toast.jsx";
import { api } from "../lib/api.js";
import { useGet } from "../lib/data.js";
import { bump, changed, shake } from "../lib/motion.js";
import { suggestedFunctions } from "../lib/topics.js";

const CHAT_WIDTH_KEY = "iot102_chat_width_px";
const DEFAULT_CHAT_WIDTH = 400;
const MIN_CHAT_WIDTH = 320;
const MAX_CHAT_WIDTH = 820;

function readSavedChatWidth() {
  try {
    const n = Number(localStorage.getItem(CHAT_WIDTH_KEY));
    if (Number.isFinite(n) && n >= MIN_CHAT_WIDTH && n <= MAX_CHAT_WIDTH) return n;
  } catch {
    // ignore storage read error
  }
  return DEFAULT_CHAT_WIDTH;
}

const DEFAULT_PROMPTS = [
  "Báo cháy khói MQ-2 + còi buzzer",
  "Có người PIR thì bật đèn LED",
  "Đo nhiệt độ DHT11 > 32°C bật quạt",
  "Quẹt thẻ RFID mở cửa servo SG90",
  "Gắn camera AI nhận diện khuôn mặt",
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
  const [hwModalOpen, setHwModalOpen] = useState(false);
  const [hwBusy, setHwBusy] = useState(false);
  const [genBusy, setGenBusy] = useState(false);
  const [genConfirmOpen, setGenConfirmOpen] = useState(false);
  const [detailModal, setDetailModal] = useState(null);
  const [ownedModalOpen, setOwnedModalOpen] = useState(false);
  const [chatWidth, setChatWidth] = useState(readSavedChatWidth);
  const [resizing, setResizing] = useState(false);

  const gridRef = useRef(null);
  const chatWidthRef = useRef(chatWidth);
  chatWidthRef.current = chatWidth;
  const chatFormRef = useRef(null);
  const chatScrollRef = useRef(null);
  const specBoxRef = useRef(null);
  const specGridRef = useRef(null);

  const project = workspace?.project ?? null;
  const topic = workspace?.topic ?? null;
  const ownedItems = workspace?.owned_items ?? [];
  const messages = workspace?.messages ?? [];
  const ownedSet = useMemo(() => new Set(ownedItems.filter((o) => o.qty_owned > 0).map((o) => o.component_code)), [ownedItems]);

  const specCard = useMemo(() => parseJson(project?.spec_card_json, { functions: [], required_components_tally: [] }), [project]);
  const functions = Array.isArray(specCard.functions) ? specCard.functions : [];
  useFlip(specGridRef, [functions.length, functions.map((f) => `${f.func_id}:${f.enabled}`).join(",")]);
  const extraOwnedItems = Array.isArray(workspace?.extra_owned_items)
    ? workspace.extra_owned_items
    : Array.isArray(specCard.extra_owned_items)
      ? specCard.extra_owned_items
      : [];

  const samplePrompts = useMemo(() => {
    const fromTopic = suggestedFunctions(topic);
    return fromTopic.length ? fromTopic : DEFAULT_PROMPTS;
  }, [topic]);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el && (messages.length > 0 || chatBusy)) el.scrollTop = el.scrollHeight;
  }, [messages.length, chatBusy]);

  const updateChatWidth = (next) => {
    const maxAllowed = gridRef.current
      ? Math.max(MIN_CHAT_WIDTH, Math.min(MAX_CHAT_WIDTH, Math.round(gridRef.current.getBoundingClientRect().width - 340)))
      : MAX_CHAT_WIDTH;
    const clamped = Math.max(MIN_CHAT_WIDTH, Math.min(maxAllowed, Math.round(next)));
    chatWidthRef.current = clamped;
    setChatWidth(clamped);
    try {
      localStorage.setItem(CHAT_WIDTH_KEY, String(clamped));
    } catch {
      // ignore storage write error
    }
  };

  const startResize = (e) => {
    if (e.button !== 0 || !gridRef.current) return;
    e.preventDefault();
    setResizing(true);
    const rect = gridRef.current.getBoundingClientRect();
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const onMove = (ev) => {
      updateChatWidth(rect.right - ev.clientX);
    };
    const onUp = () => {
      setResizing(false);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleResizerKeyDown = (e) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      updateChatWidth(chatWidthRef.current + 36);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      updateChatWidth(chatWidthRef.current - 36);
    }
  };

  const isExpanded = chatWidth >= 540;
  const toggleChatExpand = () => {
    updateChatWidth(isExpanded ? DEFAULT_CHAT_WIDTH : 640);
  };

  const isLockedGenerated = project?.status === "GENERATED";
  const isArchived = project?.status === "ARCHIVED";
  const canEditSpec = Boolean(project) && ["DRAFT", "EDITING"].includes(project.status);
  const unoWifiConflict = project?.mcu_component_code === "MCU_ARDUINO_UNO_R3" && project?.connectivity_mode !== "OFFLINE";

  const saveSpecCard = async (nextSpec, msg = "Đã cập nhật phương án") => {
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

  const submitChat = async () => {
    setChatErr(null);
    if (!activeId || chatBusy || !canEditSpec) return;
    const text = prompt.trim();
    if (!text) {
      setChatErr("Vui lòng nhập mô tả chức năng cho AI.");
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
        toast("Có linh kiện ngoài danh mục hỗ trợ — AI đã ghi nhận và gợi ý thay thế");
      } else {
        toast("AI đã cập nhật phương án chốt ở khung bên trái");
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

  const handleChatSubmit = (e) => {
    e.preventDefault();
    submitChat();
  };

  const handleChatKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitChat();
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
      await saveSpecCard({ ...specCard, functions: nextFns }, `Đã duyệt "${fn.title_vi}"`);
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

  const handleSaveDetailModal = async (e) => {
    e.preventDefault();
    if (!detailModal || !canEditSpec) return;
    const updated = {
      func_id: detailModal.func_id,
      title_vi: detailModal.title_vi.trim() || "Chức năng mới",
      enabled: true,
      input_component_codes: detailModal.inputCode ? [detailModal.inputCode] : [],
      condition_vi: detailModal.condition_vi.trim() || "Khi đạt ngưỡng kích hoạt",
      output_component_codes: detailModal.outputCode ? [detailModal.outputCode] : [],
      remote_sync: project?.connectivity_mode === "OFFLINE" ? "Xử lý tại chỗ" : `Đồng bộ ${project?.connectivity_mode}`,
    };
    const exists = functions.some((f) => f.func_id === updated.func_id);
    const nextFns = exists ? functions.map((f) => (f.func_id === updated.func_id ? updated : f)) : [...functions, updated];
    try {
      await saveSpecCard({ ...specCard, functions: nextFns }, "Đã lưu chi tiết chức năng");
      setDetailModal(null);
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
      setHwModalOpen(true);
      changed(specBoxRef.current);
      toast("Phần cứng đạt chuẩn — xem chi tiết chân & dự toán");
    } catch (err) {
      setHwResult({
        ok: false,
        message: err?.message ?? "Xung đột phần cứng",
        code: err?.data?.code,
        options: err?.data?.resolution_options ?? [],
      });
      setHwModalOpen(true);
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
      setHwModalOpen(false);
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
      if (err?.data?.resolution_options?.length) {
        setHwResult({
          ok: false,
          message: err?.message,
          code: err?.data?.code,
          options: err?.data?.resolution_options,
        });
        setHwModalOpen(true);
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
      toast("Đã mở khóa — bạn có thể chat thêm hoặc chỉnh sửa phương án");
      await reloadWs();
    } catch (err) {
      toast(err);
    }
  };

  const openDetailFor = (fn, isNew = false) => {
    const base = fn ?? {
      func_id: `FN-${String(functions.length + 1).padStart(2, "0")}`,
      title_vi: "",
      input_component_codes: [peripherals.find((c) => c.category === "SENSOR")?.component_code ?? ""],
      condition_vi: "",
      output_component_codes: [peripherals.find((c) => c.category === "ACTUATOR")?.component_code ?? ""],
      remote_sync: project?.connectivity_mode === "OFFLINE" ? "Xử lý tại chỗ" : `Đồng bộ ${project?.connectivity_mode}`,
    };
    setDetailModal({
      isNew,
      func_id: base.func_id,
      title_vi: base.title_vi ?? "",
      inputCode: base.input_component_codes?.[0] ?? "",
      condition_vi: base.condition_vi ?? "",
      outputCode: base.output_component_codes?.[0] ?? "",
      allOutputs: base.output_component_codes ?? [],
      remote_sync: base.remote_sync ?? "",
    });
  };

  const mcuName = compMap.get(project?.mcu_component_code)?.name_vi ?? project?.mcu_component_code ?? "Chưa chọn";

  return (
    <main className="page workbench" data-screen="S-04">
      {/* Thanh ngữ cảnh trên cùng kiểu IDE: gọn 1 dòng, full bề ngang */}
      <header className="wb-topbar">
        <div className="wb-title-group">
          <h1>Phương án &amp; Chat AI</h1>
          {projects.length > 0 && (
            <select
              className="compact-select wb-project-select"
              aria-label="Đồ án đang tư vấn"
              value={activeId ?? ""}
              onChange={(e) => {
                setHwResult(null);
                setUnmetNotice([]);
                go(`/chat-ai-spec-card/${e.target.value}`);
              }}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.project_title} ({STATUS_LABEL_VI[p.status] ?? p.status})
                </option>
              ))}
            </select>
          )}
          <span className="tag wb-mcu-tag" title={mcuName}>{mcuName}</span>
          {activeId && (
            <button type="button" className="btn quiet sm" onClick={() => setOwnedModalOpen(true)}>
              Đồ sẵn có ({ownedItems.length + extraOwnedItems.length})
            </button>
          )}
        </div>

        <div className="row-actions">
          {project?.latest_version_no > 0 && (
            <button type="button" className="btn quiet sm" onClick={() => go(`/ho-so-mach-noi-day/${activeId}`)}>
              Xem hồ sơ v{project.latest_version_no}
            </button>
          )}
          <button type="button" className="btn quiet sm" disabled={!activeId || hwBusy} onClick={handleValidateHardware}>
            {hwBusy ? "Đang kiểm..." : "Kiểm tra chân"}
          </button>
          {isLockedGenerated ? (
            <button type="button" className="btn primary sm" onClick={handleUnlockEdit}>
              Mở khóa chỉnh sửa ({project.generation_count}/5)
            </button>
          ) : (
            <button
              type="button"
              data-motion="approve"
              data-tour="generate-solution"
              className="btn primary sm"
              disabled={!canEditSpec || genBusy || functions.length === 0}
              onClick={() => setGenConfirmOpen(true)}
            >
              {genBusy ? "Đang sinh..." : "Chốt & Sinh giải pháp"}
            </button>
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

      {/* Bố cục Cursor/Antigravity IDE: TRÁI = Các phương án chốt, GIỮA = Thanh kéo mở rộng, PHẢI = Chat AI */}
      <section
        ref={gridRef}
        className={`cursor-grid ${resizing ? "is-resizing" : ""}`}
        style={/** @type {import("react").CSSProperties & Record<string, string>} */ ({ "--chat-w": `${chatWidth}px` })}
      >
        {/* BÊN TRÁI: VÙNG PHƯƠNG ÁN CHỐT */}
        <section ref={specBoxRef} className="panel wb-pane wb-left" aria-label="Bảng phương án chốt">
          <div className="wb-pane-head">
            <div className="wb-pane-meta">
              <h2>Các phương án chốt ({functions.length})</h2>
              <span className="tag status-info">{STATUS_LABEL_VI[project?.status] ?? "Nháp"} · Lần sinh {project?.generation_count ?? 0}/5</span>
            </div>
            <div className="row-actions">
              <select
                className="compact-select"
                aria-label="Chế độ điều khiển từ xa"
                value={project?.connectivity_mode ?? "OFFLINE"}
                disabled={!canEditSpec}
                onChange={(e) => handleConnectivityChange(e.target.value)}
              >
                <option value="OFFLINE">Chế độ: Offline</option>
                <option value="BLYNK">Chế độ: Blynk App</option>
                <option value="SUPABASE_WEB">Chế độ: Supabase Web</option>
              </select>
              {canEditSpec && (
                <button type="button" className="btn quiet sm" onClick={() => openDetailFor(null, true)}>
                  + Thêm chức năng
                </button>
              )}
            </div>
          </div>

          {isArchived && (
            <div className="alert-banner warn" role="status">
              <span>Đồ án đang ở kho Đã lưu trữ — chỉ xem lại, bấm Khôi phục ở màn Đồ án của tôi để chỉnh tiếp.</span>
            </div>
          )}

          {unoWifiConflict && (
            <div className="alert-banner" role="alert">
              <span>
                <b>Cảnh báo:</b> Arduino Uno R3 không có WiFi tích hợp — hãy đổi chế độ về Offline hoặc đổi MCU sang ESP8266/ESP32.
              </span>
            </div>
          )}

          {hwResult && (
            <div
              className={`alert-banner ${hwResult.ok ? "" : "warn"}`}
              style={hwResult.ok ? { borderColor: "var(--color-success)", background: "color-mix(in srgb, var(--color-success) 7%, var(--color-surface))" } : undefined}
              role="status"
            >
              <div className="fn-head">
                <span>
                  {hwResult.ok
                    ? `✓ Phần cứng đạt chuẩn · Dự toán mua thêm: ${Number(hwResult.bom?.total_additional_cost_vnd ?? 0).toLocaleString("vi-VN")} đ${hwResult.bom?.unpriced_items_count > 0 ? ` + ${hwResult.bom.unpriced_items_count} món chưa có giá` : ""}`
                    : `⚠ ${hwResult.message}`}
                </span>
                <button type="button" className="btn quiet sm" onClick={() => setHwModalOpen(true)}>
                  Xem chi tiết
                </button>
              </div>
            </div>
          )}

          <div className="wb-scroll-body">
            {functions.length > 0 ? (
              <div ref={specGridRef} className="spec-cards-grid">
                {functions.map((fn) => {
                  const inNames = (fn.input_component_codes ?? []).map((c) => compMap.get(c)?.name_vi ?? c).join(", ");
                  const outNames = (fn.output_component_codes ?? []).map((c) => compMap.get(c)?.name_vi ?? c).join(", ");
                  return (
                    <article key={fn.func_id} data-flip={fn.func_id} className={`spec-tile ${fn.enabled === false ? "pending" : ""}`}>
                      <div className="fn-head">
                        <strong className="spec-tile-title">{fn.title_vi}</strong>
                        <span className={`tag ${fn.enabled === false ? "status-warn" : "status-ok"}`}>
                          {fn.enabled === false ? "Chờ duyệt" : "Đã chốt"}
                        </span>
                      </div>

                      <p className="spec-tile-summary">
                        <span>{inNames || "Kích hoạt tự động"}</span>
                        <span aria-hidden="true"> → </span>
                        <b>{outNames || "Chưa chọn đầu ra"}</b>
                      </p>

                      <div className="spec-tile-foot">
                        <button type="button" className="btn quiet sm" onClick={() => openDetailFor(fn, false)}>
                          Chi tiết
                        </button>
                        <div className="row-actions">
                          {fn.enabled === false && (
                            <button
                              type="button"
                              data-motion="approve"
                              className="btn quiet sm"
                              disabled={!canEditSpec}
                              onClick={() => handleAcceptFunction(fn)}
                            >
                              Duyệt
                            </button>
                          )}
                          <button
                            type="button"
                            data-motion="remove"
                            className="btn quiet danger-ghost sm"
                            disabled={!canEditSpec}
                            onClick={() => handleRemoveFunction(fn)}
                          >
                            Bỏ
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="empty-workbench">
                <strong>Chưa có chức năng nào trong phương án</strong>
                <p className="muted">
                  Hãy nhắn ý tưởng ở khung <b>Chat AI bên phải</b> (hoặc bấm <b>+ Thêm chức năng</b>), hệ thống sẽ tự tổng hợp thành từng thẻ gọn tại đây.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* THANH KÉO MỞ RỘNG KHUNG CHAT (kiểu Antigravity / Cursor) */}
        <hr
          className="split-resizer"
          aria-orientation="vertical"
          aria-valuemin={MIN_CHAT_WIDTH}
          aria-valuemax={MAX_CHAT_WIDTH}
          aria-valuenow={chatWidth}
          aria-label="Kéo sang trái hoặc phải để thay đổi kích thước khung Chat AI (nhấp đúp để đặt lại)"
          tabIndex={0}
          title="Kéo sang trái để mở rộng khung Chat AI · Nhấp đúp để đặt lại mặc định"
          onPointerDown={startResize}
          onDoubleClick={() => updateChatWidth(DEFAULT_CHAT_WIDTH)}
          onKeyDown={handleResizerKeyDown}
        />

        {/* BÊN PHẢI: SIDEBAR CHAT VỚI AI KIỂU CURSOR */}
        <aside className="panel wb-pane wb-right" aria-label="Chat với Trợ lý AI IOT102">
          <div className="wb-pane-head">
            <div>
              <h2>Chat với AI</h2>
              <small className="muted">
                Lượt hôm nay: <b>{quota?.usage?.daily_chat_messages ?? 0}/{quota?.limits?.max_daily_chat_messages ?? 40}</b>
              </small>
            </div>
            <div className="row-actions">
              <span className="tag">
                Trợ lý AI IOT102
              </span>
              <button
                type="button"
                className="btn quiet sm chat-expand-btn"
                title={isExpanded ? "Thu gọn khung Chat AI về mặc định" : "Mở rộng khung Chat AI sang trái"}
                onClick={toggleChatExpand}
              >
                {isExpanded ? "Thu gọn ⟩" : "⟨ Mở rộng"}
              </button>
            </div>
          </div>

          <div ref={chatScrollRef} className="wb-chat-scroll">
            {messages.length === 0 && (
              <div className="chat-bubble muted">
                Gõ tự nhiên chức năng bạn muốn làm (ví dụ: <i>"Có khói MQ-2 thì bật còi, nhiệt độ trên 32°C bật quạt"</i>). AI sẽ ưu tiên đồ trường phát sẵn có của bạn và cập nhật ngay sang khung Phương án chốt bên trái.
              </div>
            )}
            {messages.map((m) => (
              <article
                key={m.id}
                className="chat-bubble"
                style={{
                  background: m.sender_role === "USER" ? "color-mix(in srgb, var(--color-primary) 9%, var(--color-surface))" : "var(--color-canvas)",
                  borderLeft: m.sender_role === "ASSISTANT" ? "3px solid var(--color-primary)" : undefined,
                }}
              >
                <div className="fn-head">
                  <strong>{m.sender_role === "USER" ? "Bạn" : "AI IOT102"}</strong>
                </div>
                <MarkdownText content={m.content} />
              </article>
            ))}
            {chatBusy && (
              <article className="chat-bubble chat-typing" aria-live="polite" style={{ background: "var(--color-canvas)", borderLeft: "3px solid var(--color-primary)" }}>
                <div className="fn-head">
                  <strong>AI IOT102</strong>
                </div>
                <p className="typing-line">
                  <span>AI đang trả lời…</span>
                  <span className="typing-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                </p>
              </article>
            )}
          </div>

          {unmetNotice.length > 0 && (
            <div className="alert-banner warn" role="status">
              <div className="fn-head">
                <strong>Linh kiện ngoài danh sách hỗ trợ</strong>
                <button type="button" className="btn quiet sm" onClick={() => setUnmetNotice([])}>Ẩn</button>
              </div>
              {unmetNotice.map((u) => (
                <small key={u.requested_keyword}>
                  <code>{u.requested_keyword}</code> → Gợi ý thay thế: {u.suggested_alternative}
                </small>
              ))}
            </div>
          )}

          <div className="wb-chat-dock">
            <section className="prompt-chips-scroll" aria-label="Gợi ý nhanh">
              {samplePrompts.map((text) => (
                <button
                  key={text}
                  type="button"
                  className="quick-chip"
                  disabled={!canEditSpec || chatBusy}
                  onClick={(e) => {
                    setPrompt(text);
                    bump(e.currentTarget);
                  }}
                >
                  + {text}
                </button>
              ))}
            </section>

            <form ref={chatFormRef} onSubmit={handleChatSubmit} noValidate className="chat-input-bar">
              <div className="field field-prompt" style={{ flex: 1 }}>
                <textarea
                  rows={2}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={handleChatKeyDown}
                  disabled={!canEditSpec || chatBusy}
                  aria-label="Mô tả chức năng mong muốn"
                  aria-invalid={Boolean(chatErr)}
                  placeholder={canEditSpec ? "Nhập yêu cầu cho AI (Enter để gửi)..." : "Bấm Mở khóa chỉnh sửa để chat tiếp"}
                />
              </div>
              <button type="submit" data-motion="save" className="btn primary" disabled={!canEditSpec || chatBusy}>
                {chatBusy ? "..." : "Gửi AI"}
              </button>
            </form>
            {chatErr && <p className="error" role="alert">{chatErr}</p>}
          </div>
        </aside>
      </section>

      {/* MODAL CHI TIẾT PHƯƠNG ÁN / SỬA CHỨC NĂNG */}
      {detailModal && (
        <Modal title={detailModal.isNew ? "Thêm chức năng mới" : `Chi tiết phương án: ${detailModal.title_vi}`} onClose={() => setDetailModal(null)} wide>
          <form onSubmit={handleSaveDetailModal} style={{ display: "grid", gap: "12px" }}>
            <div className="setup-row-3">
              <label className="field">
                <span>Tên chức năng chuẩn hóa</span>
                <input
                  type="text"
                  required
                  disabled={!canEditSpec}
                  value={detailModal.title_vi}
                  onChange={(e) => setDetailModal((prev) => ({ ...prev, title_vi: e.target.value }))}
                  placeholder="Ví dụ: Điều khiển quạt theo nhiệt độ"
                />
              </label>
              <label className="field">
                <span>Đồng bộ từ xa</span>
                <input type="text" readOnly value={detailModal.remote_sync || `Chế độ ${project?.connectivity_mode ?? "OFFLINE"}`} />
              </label>
            </div>

            <div className="setup-row-3">
              <label className="field">
                <span>Cảm biến / Đầu vào chính</span>
                <select
                  disabled={!canEditSpec}
                  value={detailModal.inputCode}
                  onChange={(e) => setDetailModal((prev) => ({ ...prev, inputCode: e.target.value }))}
                >
                  <option value="">-- Kích hoạt tự động / Không cần cảm biến --</option>
                  {peripherals.filter((c) => ["SENSOR", "INTERFACE", "COMMUNICATION"].includes(c.category)).map((c) => (
                    <option key={c.component_code} value={c.component_code}>
                      {c.name_vi} ({c.component_code}) {ownedSet.has(c.component_code) ? "· Sẵn có 0đ" : ""}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Thiết bị đầu ra chính</span>
                <select
                  disabled={!canEditSpec}
                  value={detailModal.outputCode}
                  onChange={(e) => setDetailModal((prev) => ({ ...prev, outputCode: e.target.value }))}
                >
                  <option value="">-- Chọn thiết bị đầu ra --</option>
                  {peripherals.filter((c) => ["ACTUATOR", "DISPLAY", "POWER", "POWER_ACCESSORY"].includes(c.category)).map((c) => (
                    <option key={c.component_code} value={c.component_code}>
                      {c.name_vi} ({c.component_code}) {ownedSet.has(c.component_code) ? "· Sẵn có 0đ" : ""}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="field">
              <span>Điều kiện kích hoạt chi tiết</span>
              <input
                type="text"
                required
                disabled={!canEditSpec}
                value={detailModal.condition_vi}
                onChange={(e) => setDetailModal((prev) => ({ ...prev, condition_vi: e.target.value }))}
                placeholder="Ví dụ: Nhiệt độ > 32°C hoặc phát hiện khí khói"
              />
            </label>

            {detailModal.allOutputs?.length > 1 && (
              <div className="chip-row">
                <small className="muted">Tất cả đầu ra của chức năng này:</small>
                {detailModal.allOutputs.map((c) => (
                  <span key={c} className={`tag ${ownedSet.has(c) ? "status-ok" : ""}`}>
                    {compMap.get(c)?.name_vi ?? c} ({c}) {ownedSet.has(c) ? "· 0đ" : ""}
                  </span>
                ))}
              </div>
            )}

            <div className="row-actions" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="btn quiet" onClick={() => setDetailModal(null)}>
                Đóng
              </button>
              {canEditSpec && (
                <button type="submit" className="btn primary">
                  Lưu thay đổi
                </button>
              )}
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL DANH SÁCH ĐỒ TRƯỜNG PHÁT SẴN CÓ */}
      {ownedModalOpen && (
        <Modal title={`Linh kiện sẵn có (${ownedItems.length + extraOwnedItems.length} loại)`} onClose={() => setOwnedModalOpen(false)}>
          <div style={{ display: "grid", gap: "12px" }}>
            <p className="muted" style={{ margin: 0, fontSize: "14px" }}>
              AI luôn ưu tiên dùng lại linh kiện trong Kho (0đ) và lưu ý các món đồ dư khóa trước khi tư vấn.
            </p>
            {ownedItems.length > 0 ? (
              <ul className="owned-modal-list">
                {ownedItems.map((o) => (
                  <li key={o.component_code}>
                    <span title={`Mã kho: ${o.component_code}`}>{o.name_vi}</span>
                    <span className="tag status-ok">x{o.qty_owned}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted" style={{ margin: 0 }}>Chưa khai báo linh kiện chuẩn nào trong Kho.</p>
            )}

            {extraOwnedItems.length > 0 && (
              <div style={{ display: "grid", gap: "6px" }}>
                <strong style={{ fontSize: "14px" }}>Đồ dư ngoài danh sách / Khóa trước để lại ({extraOwnedItems.length})</strong>
                <ul className="owned-modal-list">
                  {extraOwnedItems.map((ex) => (
                    <li key={ex.name_vi}>
                      <span>{ex.name_vi} <small className="muted">(ngoài kho chuẩn)</small></span>
                      <span className="tag status-info">x{ex.qty_owned}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="row-actions" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="btn quiet" onClick={() => setOwnedModalOpen(false)}>
                Đóng
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  setOwnedModalOpen(false);
                  go(`/khai-bao-do-an/${activeId}`);
                }}
              >
                Chỉnh sửa đồ sẵn có
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL CHI TIẾT KIỂM TRA PHẦN CỨNG & DỰ TOÁN */}
      {hwModalOpen && hwResult && (
        <Modal title={hwResult.ok ? "Kết quả kiểm tra phần cứng & Dự toán" : "Phát hiện xung đột linh kiện / chân cắm"} onClose={() => setHwModalOpen(false)}>
          <div style={{ display: "grid", gap: "12px" }}>
            {hwResult.ok ? (
              <>
                <p style={{ margin: 0 }}>
                  Hệ thống đã kiểm tra và phân bổ chân cắm cho <b>{mcuName}</b> hoàn toàn hợp lệ, không trùng chân.
                </p>
                <div className="chip-row">
                  <span className="tag status-ok">Tiết kiệm: {Number(hwResult.bom?.total_saved_vnd ?? 0).toLocaleString("vi-VN")} đ</span>
                  <span className="tag status-warn">Dự toán mua thêm: {Number(hwResult.bom?.total_additional_cost_vnd ?? 0).toLocaleString("vi-VN")} đ{hwResult.bom?.unpriced_items_count > 0 ? ` + ${hwResult.bom.unpriced_items_count} món chưa có giá` : ""}</span>
                </div>
                {hwResult.wiring?.power_warnings?.length > 0 && (
                  <div className="alert-banner warn">
                    {hwResult.wiring.power_warnings.map((w) => (
                      <span key={w.code ?? w.message_vi}>{w.message_vi}</span>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <>
                <p style={{ margin: 0 }}>{hwResult.message}</p>
                {hwResult.options?.length > 0 && (
                  <div className="row-actions" style={{ justifyContent: "flex-start" }}>
                    {hwResult.options.map((opt) => (
                      <button key={opt.label_vi} type="button" className="btn primary sm" onClick={() => applyResolution(opt)}>
                        {opt.label_vi}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
            <div className="row-actions" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="btn quiet" onClick={() => setHwModalOpen(false)}>
                Đóng
              </button>
            </div>
          </div>
        </Modal>
      )}
      {genConfirmOpen && project && (
        <Modal title="Xác nhận sinh giải pháp" onClose={() => setGenConfirmOpen(false)}>
          <div style={{ display: "grid", gap: "12px" }}>
            <p style={{ margin: 0 }}>
              Thao tác này dùng 1 lượt sinh (còn{" "}
              <strong>{Math.max(0, 5 - Number(project.generation_count ?? 0))}/5</strong>). Tiếp tục?
            </p>
            <small className="muted">
              Hệ thống sẽ kiểm tra chân cắm, khóa danh sách linh kiện và sinh sơ đồ 2D + code .ino cho phiên bản tiếp theo.
            </small>
            <div className="row-actions" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="btn quiet" onClick={() => setGenConfirmOpen(false)}>
                Hủy
              </button>
              <button
                type="button"
                data-motion="approve"
                className="btn primary"
                disabled={genBusy}
                onClick={() => {
                  setGenConfirmOpen(false);
                  handleGenerate();
                }}
              >
                Tiếp tục sinh giải pháp
              </button>
            </div>
          </div>
        </Modal>
      )}
    </main>
  );
}
