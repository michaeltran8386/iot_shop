// S-04 Chat AI & Spec Card — Bố cục kiểu Cursor IDE tận dụng toàn màn hình: Trái = Lưới Phương án chốt (Dễ trước, bấm Chi tiết mở Modal), Phải = Sidebar Chat AI (US-005..US-011)
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Modal } from "../components/Modal.jsx";
import { MarkdownText } from "../components/MarkdownText.jsx";
import { useFlip } from "../components/Motion.jsx";
import { TeamShareModal } from "../components/TeamShareModal.jsx";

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
import { getLastProjectId, setLastProjectId } from "../lib/project-context.js";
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
  "Đất khô dưới 40% tự bật bơm tưới cây qua Rơ-le",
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
  const { data: sharedRes } = useGet("/v1/projects/shared-with-me", ["projects"]);
  const { data: compData } = useGet("/v1/catalog/components", ["iot_components"]);
  const { data: quota, reload: reloadQuota } = useGet("/v1/quotas/me", ["projects", "chat_messages"]);

  const projects = useMemo(() => {
    const ownList = listData?.items ?? [];
    const sharedList = sharedRes?.items ?? [];
    const byId = new Map();
    for (const p of ownList) {
      if (p?.id != null) byId.set(p.id, p);
    }
    for (const p of sharedList) {
      if (p?.id != null && !byId.has(p.id)) byId.set(p.id, p);
    }
    return [...byId.values()];
  }, [listData, sharedRes]);

  const activeId = useMemo(() => {
    if (id) {
      const parsed = Number(id);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    }
    const remembered = getLastProjectId();
    if (remembered && projects.some((p) => p.id === remembered)) return remembered;
    const active = projects.find((p) => p.status !== "ARCHIVED") ?? projects[0];
    return active?.id ?? null;
  }, [id, projects]);

  useEffect(() => {
    if (activeId) setLastProjectId(activeId);
  }, [activeId]);

  const {
    data: workspace,
    loading: wsLoading,
    error: wsErr,
    reload: reloadWs,
  } = useGet(activeId ? `/v1/projects/${activeId}/workspace` : null, ["projects", "chat_messages", "project_owned_items"]);

  const components = compData?.items ?? [];
  const compMap = useMemo(() => new Map(components.map((c) => [c.component_code, c])), [components]);
  const peripherals = useMemo(() => components.filter((c) => c.category !== "MCU"), [components]);

  const [prompt, setPrompt] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatErr, setChatErr] = useState(null);
  const [unmetNotice, setUnmetNotice] = useState([]);
  const [hwResult, setHwResult] = useState(null);
  const [liveCheck, setLiveCheck] = useState(null);
  const [hwModalOpen, setHwModalOpen] = useState(false);
  const [hwBusy, setHwBusy] = useState(false);
  const [genBusy, setGenBusy] = useState(false);
  const [genConfirmOpen, setGenConfirmOpen] = useState(false);
  const [detailModal, setDetailModal] = useState(null);
  const [ioSearch, setIoSearch] = useState("");
  const [ownedModalOpen, setOwnedModalOpen] = useState(false);
  const [ownedDraft, setOwnedDraft] = useState([]);
  const [addOwnedCode, setAddOwnedCode] = useState("");
  const [ownedSaving, setOwnedSaving] = useState(false);
  const [teamOpen, setTeamOpen] = useState(false);
  const [renameModalOpen, setRenameModalOpen] = useState(false);
  const [renameTitle, setRenameTitle] = useState("");
  const [renameBusy, setRenameBusy] = useState(false);
  const [mobilePane, setMobilePane] = useState("spec");
  const [hasUnreadSpecUpdate, setHasUnreadSpecUpdate] = useState(false);
  const [chatWidth, setChatWidth] = useState(readSavedChatWidth);
  const [resizing, setResizing] = useState(false);

  const gridRef = useRef(null);
  const chatWidthRef = useRef(chatWidth);
  chatWidthRef.current = chatWidth;
  const chatFormRef = useRef(null);
  const promptInputRef = useRef(null);
  const chatScrollRef = useRef(null);
  const specBoxRef = useRef(null);
  const specGridRef = useRef(null);

  const project = workspace?.project ?? null;
  const topic = workspace?.topic ?? null;
  const ownedItems = workspace?.owned_items ?? [];
  const messages = workspace?.messages ?? [];
  const ownedSet = useMemo(() => new Set(ownedItems.filter((o) => o.qty_owned > 0).map((o) => o.component_code)), [ownedItems]);

  const specCard = useMemo(() => parseJson(project?.spec_card_json, { functions: [], required_components_tally: [] }), [project]);
  const functions = useMemo(() => (Array.isArray(specCard.functions) ? specCard.functions : []), [specCard]);
  const liveCheckSignature =
    activeId && functions.some((f) => f.enabled !== false)
      ? `${activeId}|${project?.mcu_component_code ?? ""}|${project?.connectivity_mode ?? ""}|${ownedItems.length}|${JSON.stringify(functions)}`
      : "";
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

  useEffect(() => {
    setLiveCheck(null);
    if (!liveCheckSignature || !activeId) {
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await api.post(`/v1/projects/${activeId}/validate-hardware`, {});
        if (!cancelled) {
          setLiveCheck({ ok: true, metrics: res.metrics, bom: res.bom, wiring: res.wiring_preview });
        }
      } catch (err) {
        if (!cancelled) {
          setLiveCheck({
            ok: false,
            message: err?.message ?? "Xung đột phần cứng",
            code: err?.data?.code,
            options: err?.data?.resolution_options ?? [],
          });
        }
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeId, liveCheckSignature]);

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
  const accessRole = workspace?.access_role ?? project?.access_role ?? "OWNER";
  const isOwner = !workspace?.access_role || workspace.access_role === "OWNER";
  const isViewer = accessRole === "VIEWER";
  const canEditSpec = Boolean(project) && ["DRAFT", "EDITING"].includes(project.status) && !isViewer;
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
      if (mobilePane === "chat") setHasUnreadSpecUpdate(true);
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
    if (detailModal.outputCodes.length === 0) {
      toast("Vui lòng chọn ít nhất 1 thiết bị đầu ra hoặc màn hình");
      return;
    }
    const updated = {
      func_id: detailModal.func_id,
      title_vi: detailModal.title_vi.trim() || "Chức năng mới",
      enabled: true,
      input_component_codes: detailModal.inputCodes,
      condition_vi: detailModal.condition_vi.trim() || "Khi đạt ngưỡng kích hoạt",
      output_component_codes: detailModal.outputCodes,
      remote_sync:
        detailModal.remote_sync.trim() ||
        (project?.connectivity_mode === "OFFLINE" ? "Xử lý tại chỗ" : `Đồng bộ ${project?.connectivity_mode}`),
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
      input_component_codes: [peripherals.find((c) => c.category === "SENSOR")?.component_code ?? ""].filter(Boolean),
      condition_vi: "",
      output_component_codes: [peripherals.find((c) => c.category === "ACTUATOR")?.component_code ?? ""].filter(Boolean),
      remote_sync: project?.connectivity_mode === "OFFLINE" ? "Xử lý tại chỗ" : `Đồng bộ ${project?.connectivity_mode}`,
    };
    setIoSearch("");
    setDetailModal({
      isNew,
      func_id: base.func_id,
      title_vi: base.title_vi ?? "",
      inputCodes: Array.isArray(base.input_component_codes) ? [...base.input_component_codes].filter(Boolean) : [],
      condition_vi: base.condition_vi ?? "",
      outputCodes: Array.isArray(base.output_component_codes) ? [...base.output_component_codes].filter(Boolean) : [],
      remote_sync:
        base.remote_sync ?? (project?.connectivity_mode === "OFFLINE" ? "Xử lý tại chỗ" : `Đồng bộ ${project?.connectivity_mode}`),
    });
  };

  const toggleDetailIo = (field, code) => {
    if (!canEditSpec) return;
    setDetailModal((prev) => {
      if (!prev) return prev;
      const list = prev[field] ?? [];
      const next = list.includes(code) ? list.filter((c) => c !== code) : [...list, code];
      return { ...prev, [field]: next };
    });
  };

  const openOwnedModal = () => {
    const draft = ownedItems.map((o) => ({
      component_code: o.component_code,
      name_vi: o.name_vi ?? compMap.get(o.component_code)?.name_vi ?? o.component_code,
      qty_owned: Number(o.qty_owned ?? 1),
    }));
    setOwnedDraft(draft);
    const existing = new Set(draft.map((d) => d.component_code));
    const firstAvailable = peripherals.find((c) => !existing.has(c.component_code));
    setAddOwnedCode(firstAvailable?.component_code ?? "");
    setOwnedModalOpen(true);
  };

  const updateOwnedDraftQty = (code, delta) => {
    setOwnedDraft((prev) =>
      prev.map((item) =>
        item.component_code === code ? { ...item, qty_owned: Math.max(0, Math.min(20, Number(item.qty_owned ?? 0) + delta)) } : item,
      ),
    );
  };

  const handleAddOwnedComponent = () => {
    if (!addOwnedCode) return;
    const comp = compMap.get(addOwnedCode);
    if (!comp) return;
    setOwnedDraft((prev) => {
      if (prev.some((x) => x.component_code === addOwnedCode)) return prev;
      return [...prev, { component_code: addOwnedCode, name_vi: comp.name_vi, qty_owned: 1 }];
    });
    const nextExisting = new Set([...ownedDraft.map((d) => d.component_code), addOwnedCode]);
    const nextAvail = peripherals.find((c) => !nextExisting.has(c.component_code));
    setAddOwnedCode(nextAvail?.component_code ?? "");
  };

  const handleSaveOwnedDraft = async () => {
    if (!activeId || !project || !canEditSpec || ownedSaving) return;
    setOwnedSaving(true);
    try {
      await api.put(`/v1/projects/${activeId}/owned-items`, {
        mcu_component_code: project.mcu_component_code,
        items: ownedDraft
          .filter((item) => Number(item.qty_owned) > 0)
          .map((item) => ({ component_code: item.component_code, qty_owned: Number(item.qty_owned) })),
        extra_owned_items: extraOwnedItems,
      });
      toast("Đã cập nhật danh sách đồ sẵn có");
      setOwnedModalOpen(false);
      await reloadWs();
    } catch (err) {
      toast(err);
    } finally {
      setOwnedSaving(false);
    }
  };

  const handleRenameProject = async (e) => {
    e.preventDefault();
    if (!activeId || !isOwner || renameBusy) return;
    const nextTitle = renameTitle.trim();
    if (nextTitle.length < 2 || nextTitle.length > 200) {
      toast("Tên đồ án phải từ 2 đến 200 ký tự");
      return;
    }
    setRenameBusy(true);
    try {
      await api.patch(`/v1/projects/${activeId}/title`, { project_title: nextTitle });
      toast("Đã đổi tên đồ án");
      setRenameModalOpen(false);
      await Promise.all([reloadWs(), reloadList()]);
    } catch (err) {
      toast(err);
    } finally {
      setRenameBusy(false);
    }
  };

  const mcuName = compMap.get(project?.mcu_component_code)?.name_vi ?? project?.mcu_component_code ?? "Chưa chọn";
  const inputCandidates = useMemo(
    () => peripherals.filter((c) => ["SENSOR", "INTERFACE", "COMMUNICATION"].includes(c.category)),
    [peripherals],
  );
  const outputCandidates = useMemo(() => peripherals.filter((c) => ["ACTUATOR", "DISPLAY"].includes(c.category)), [peripherals]);
  const ioNeedle = ioSearch.trim().toLowerCase();
  const filteredInputs = useMemo(
    () =>
      ioNeedle
        ? inputCandidates.filter((c) => c.name_vi?.toLowerCase().includes(ioNeedle) || c.component_code?.toLowerCase().includes(ioNeedle))
        : inputCandidates,
    [inputCandidates, ioNeedle],
  );
  const filteredOutputs = useMemo(
    () =>
      ioNeedle
        ? outputCandidates.filter((c) => c.name_vi?.toLowerCase().includes(ioNeedle) || c.component_code?.toLowerCase().includes(ioNeedle))
        : outputCandidates,
    [outputCandidates, ioNeedle],
  );
  const ownedDraftCodes = new Set(ownedDraft.map((d) => d.component_code));
  const addableOwnedPeripherals = peripherals.filter((c) => !ownedDraftCodes.has(c.component_code));

  return (
    <main className="page workbench" data-screen="S-04" data-mobile-pane={mobilePane}>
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
                setLiveCheck(null);
                setUnmetNotice([]);
                setHasUnreadSpecUpdate(false);
                go(`/chat-ai-spec-card/${e.target.value}`);
              }}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.project_title} ({STATUS_LABEL_VI[p.status] ?? p.status}){p.member_role ? " · Nhóm" : ""}
                </option>
              ))}
            </select>
          )}
          <span className="tag wb-mcu-tag" title={mcuName}>
            {mcuName}
          </span>
          {isViewer && <span className="tag status-info">Quyền Xem &amp; Cắm mạch</span>}
          {activeId && (
            <button type="button" className="btn quiet sm" onClick={openOwnedModal}>
              Đồ sẵn có ({ownedItems.length + extraOwnedItems.length})
            </button>
          )}
          {isOwner && activeId && project && !isArchived && (
            <button
              type="button"
              className="btn quiet sm"
              onClick={() => {
                setRenameTitle(project.project_title ?? "");
                setRenameModalOpen(true);
              }}
            >
              Đổi tên
            </button>
          )}
          {activeId && (
            <button type="button" className="btn quiet sm" onClick={() => setTeamOpen(true)}>
              Nhóm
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
          {isLockedGenerated && !isViewer ? (
            <button type="button" className="btn primary sm" onClick={handleUnlockEdit}>
              Mở khóa chỉnh sửa ({project.generation_count}/5)
            </button>
          ) : (
            <button
              type="button"
              data-motion="approve"
              data-tour="generate-solution"
              className="btn primary sm"
              disabled={!canEditSpec || !isOwner || genBusy || functions.length === 0}
              onClick={() => setGenConfirmOpen(true)}
            >
              {genBusy ? "Đang sinh..." : "Chốt & Sinh giải pháp"}
            </button>
          )}
        </div>
      </header>

      {listErr && (
        <Failed error={listErr} retry={reloadList}>
          Không tải được danh sách đồ án.
        </Failed>
      )}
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
      {activeId && wsErr && (
        <Failed error={wsErr} retry={reloadWs}>
          Chưa tải được không gian tư vấn đồ án #{activeId}.
        </Failed>
      )}

      {/* Thanh chuyển khung trên điện thoại (<= 860px) */}
      <div className="wb-mobile-switcher" role="tablist" aria-label="Chuyển khung làm việc trên điện thoại">
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === "spec"}
          className={mobilePane === "spec" ? "btn primary sm" : "btn quiet sm"}
          onClick={() => {
            setMobilePane("spec");
            setHasUnreadSpecUpdate(false);
          }}
        >
          {`Phương án chốt (${functions.length})${hasUnreadSpecUpdate ? " • Mới" : ""}`}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === "chat"}
          className={mobilePane === "chat" ? "btn primary sm" : "btn quiet sm"}
          onClick={() => setMobilePane("chat")}
        >
          {`Chat với AI (${messages.length})`}
        </button>
      </div>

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
              <span className="tag status-info">
                {STATUS_LABEL_VI[project?.status] ?? "Nháp"} · Lần sinh {project?.generation_count ?? 0}/5
              </span>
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

          {liveCheck?.ok && liveCheck.metrics && (
            <div className="wb-resource-strip" role="status" aria-label="Thông số tài nguyên phần cứng trực tiếp">
              <span className="wb-gauge-pill">
                GPIO an toàn:{" "}
                <strong>
                  {liveCheck.metrics.gpio_used}/{liveCheck.metrics.gpio_safe_total}
                </strong>
              </span>
              <span className="wb-gauge-pill">
                Dòng trên mạch:{" "}
                <strong>
                  {liveCheck.metrics.board_rail_ma}/{liveCheck.metrics.board_rail_limit_ma} mA
                </strong>
              </span>
              <span className="wb-gauge-pill">
                Nguồn 5V ngoài: <strong>{liveCheck.metrics.external_5v_required ? "Cần cấp riêng" : "Không cần"}</strong>
              </span>
              <span className="wb-gauge-pill">
                Dự toán mua thêm: <strong>{Number(liveCheck.metrics.total_additional_cost_vnd).toLocaleString("vi-VN")} đ</strong>
              </span>
            </div>
          )}

          {liveCheck && !liveCheck.ok && (
            <div className="wb-resource-strip" role="alert">
              <span className="wb-gauge-pill">
                ⚠ <strong>{liveCheck.message}</strong>
              </span>
              <button
                type="button"
                className="btn quiet sm"
                onClick={() => {
                  setHwResult(liveCheck);
                  setHwModalOpen(true);
                }}
              >
                Xem hướng xử lý
              </button>
            </div>
          )}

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
              style={
                hwResult.ok
                  ? { borderColor: "var(--color-success)", background: "color-mix(in srgb, var(--color-success) 7%, var(--color-surface))" }
                  : undefined
              }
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
                  Hãy nhắn ý tưởng ở khung <b>Chat AI bên phải</b> (hoặc bấm <b>+ Thêm chức năng</b>), hệ thống sẽ tự tổng hợp thành từng
                  thẻ gọn tại đây.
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
                Lượt hôm nay:{" "}
                <b>
                  {quota?.usage?.daily_chat_messages ?? 0}/{quota?.limits?.max_daily_chat_messages ?? 40}
                </b>
              </small>
            </div>
            <div className="row-actions">
              <span className="tag">Trợ lý AI IOT102</span>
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
                Gõ tự nhiên chức năng bạn muốn làm (ví dụ: <i>"Có khói MQ-2 thì bật còi, nhiệt độ trên 32°C bật quạt"</i>). AI sẽ ưu tiên đồ
                trường phát sẵn có của bạn và cập nhật ngay sang khung Phương án chốt bên trái.
              </div>
            )}
            {messages.map((m) => (
              <article key={m.id} className={`chat-bubble ${m.sender_role === "USER" ? "from-user" : "from-ai"}`}>
                <div className="fn-head">
                  <strong className="chat-sender">{m.sender_role === "USER" ? "Bạn" : "AI IOT102"}</strong>
                </div>
                <MarkdownText content={m.content} />
              </article>
            ))}
            {chatBusy && (
              <article className="chat-bubble from-ai chat-typing" aria-live="polite">
                <div className="fn-head">
                  <strong className="chat-sender">AI IOT102</strong>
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
                <button type="button" className="btn quiet sm" onClick={() => setUnmetNotice([])}>
                  Ẩn
                </button>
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
                    promptInputRef.current?.focus();
                  }}
                >
                  + {text}
                </button>
              ))}
            </section>

            <form ref={chatFormRef} onSubmit={handleChatSubmit} noValidate className="chat-input-bar">
              <div className="field field-prompt" style={{ flex: 1 }}>
                <textarea
                  ref={promptInputRef}
                  rows={2}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={handleChatKeyDown}
                  disabled={!canEditSpec || chatBusy}
                  aria-label="Mô tả chức năng mong muốn"
                  aria-invalid={Boolean(chatErr)}
                  placeholder={
                    canEditSpec
                      ? "Nhập yêu cầu cho AI (Enter để gửi)..."
                      : isViewer
                        ? "Bạn đang có quyền Xem & Cắm mạch (chỉ xem phương án)"
                        : "Bấm Mở khóa chỉnh sửa để chat tiếp"
                  }
                />
              </div>
              <button type="submit" data-motion="save" className="btn primary" disabled={!canEditSpec || chatBusy}>
                {chatBusy ? "..." : "Gửi AI"}
              </button>
            </form>
            {chatErr && (
              <p className="error" role="alert">
                {chatErr}
              </p>
            )}
          </div>
        </aside>
      </section>

      {/* MODAL CHI TIẾT PHƯƠNG ÁN / SỬA CHỨC NĂNG */}
      {detailModal && (
        <Modal
          title={detailModal.isNew ? "Thêm chức năng mới" : `Chi tiết phương án: ${detailModal.title_vi}`}
          onClose={() => setDetailModal(null)}
          wide
        >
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
                <input
                  type="text"
                  disabled={!canEditSpec}
                  value={detailModal.remote_sync}
                  onChange={(e) => setDetailModal((prev) => ({ ...prev, remote_sync: e.target.value }))}
                  placeholder={
                    project?.connectivity_mode === "OFFLINE"
                      ? "Xử lý tại chỗ"
                      : `Ví dụ: Gửi trạng thái lên ${project?.connectivity_mode ?? "BLYNK"} V1`
                  }
                />
              </label>
            </div>

            {peripherals.length > 10 && (
              <label className="field">
                <span>Tìm nhanh linh kiện đầu vào / đầu ra</span>
                <input
                  type="search"
                  value={ioSearch}
                  onChange={(e) => setIoSearch(e.target.value)}
                  placeholder="Gõ tên hoặc mã linh kiện (VD: DHT11, Servo, LCD...)"
                />
              </label>
            )}

            <div className="field">
              <span>Cảm biến / Đầu vào ({detailModal.inputCodes.length} đã chọn)</span>
              <fieldset className="multi-io-picker" aria-label="Cảm biến và đầu vào" style={{ border: 0, margin: 0, padding: 0 }}>
                <button
                  type="button"
                  disabled={!canEditSpec}
                  aria-pressed={detailModal.inputCodes.length === 0}
                  className={`io-chip-option ${detailModal.inputCodes.length === 0 ? "selected" : ""}`}
                  onClick={() => setDetailModal((prev) => ({ ...prev, inputCodes: [] }))}
                >
                  Không dùng cảm biến (tự động)
                </button>
                {filteredInputs.map((c) => {
                  const isSelected = detailModal.inputCodes.includes(c.component_code);
                  return (
                    <button
                      key={c.component_code}
                      type="button"
                      disabled={!canEditSpec}
                      aria-pressed={isSelected}
                      className={`io-chip-option ${isSelected ? "selected" : ""}`}
                      onClick={() => toggleDetailIo("inputCodes", c.component_code)}
                    >
                      <span>{c.name_vi}</span>
                      {ownedSet.has(c.component_code) && <small>· 0đ</small>}
                    </button>
                  );
                })}
              </fieldset>
            </div>

            <div className="field">
              <span>Thiết bị chấp hành / Hiển thị (chọn 1 hoặc nhiều · {detailModal.outputCodes.length} đã chọn)</span>
              <fieldset
                className="multi-io-picker"
                aria-label="Thiết bị chấp hành và hiển thị"
                style={{ border: 0, margin: 0, padding: 0 }}
              >
                {filteredOutputs.map((c) => {
                  const isSelected = detailModal.outputCodes.includes(c.component_code);
                  return (
                    <button
                      key={c.component_code}
                      type="button"
                      disabled={!canEditSpec}
                      aria-pressed={isSelected}
                      className={`io-chip-option ${isSelected ? "selected" : ""}`}
                      onClick={() => toggleDetailIo("outputCodes", c.component_code)}
                    >
                      <span>{c.name_vi}</span>
                      {ownedSet.has(c.component_code) && <small>· 0đ</small>}
                    </button>
                  );
                })}
              </fieldset>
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
            {canEditSpec ? (
              <>
                {ownedDraft.length > 0 ? (
                  <ul className="owned-modal-list">
                    {ownedDraft.map((o) => (
                      <li key={o.component_code}>
                        <span title={`Mã kho: ${o.component_code}`}>{o.name_vi}</span>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn quiet sm"
                            aria-label={`Giảm số lượng ${o.name_vi}`}
                            disabled={o.qty_owned <= 0 || ownedSaving}
                            onClick={() => updateOwnedDraftQty(o.component_code, -1)}
                          >
                            −
                          </button>
                          <span className={`tag ${o.qty_owned > 0 ? "status-ok" : "status-neutral"}`}>x{o.qty_owned}</span>
                          <button
                            type="button"
                            className="btn quiet sm"
                            aria-label={`Tăng số lượng ${o.name_vi}`}
                            disabled={o.qty_owned >= 20 || ownedSaving}
                            onClick={() => updateOwnedDraftQty(o.component_code, 1)}
                          >
                            +
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted" style={{ margin: 0 }}>
                    Chưa khai báo linh kiện chuẩn nào trong Kho.
                  </p>
                )}

                {addableOwnedPeripherals.length > 0 && (
                  <div className="row-actions" style={{ flexWrap: "wrap" }}>
                    <select
                      aria-label="Thêm linh kiện sẵn có từ danh mục"
                      value={addOwnedCode}
                      onChange={(e) => setAddOwnedCode(e.target.value)}
                      style={{ flex: "1 1 200px" }}
                    >
                      {addableOwnedPeripherals.map((c) => (
                        <option key={c.component_code} value={c.component_code}>
                          {c.name_vi} ({c.component_code})
                        </option>
                      ))}
                    </select>
                    <button type="button" className="btn quiet sm" onClick={handleAddOwnedComponent}>
                      + Thêm
                    </button>
                  </div>
                )}
              </>
            ) : ownedItems.length > 0 ? (
              <ul className="owned-modal-list">
                {ownedItems.map((o) => (
                  <li key={o.component_code}>
                    <span title={`Mã kho: ${o.component_code}`}>{o.name_vi}</span>
                    <span className="tag status-ok">x{o.qty_owned}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted" style={{ margin: 0 }}>
                Chưa khai báo linh kiện chuẩn nào trong Kho.
              </p>
            )}

            {extraOwnedItems.length > 0 && (
              <div style={{ display: "grid", gap: "6px" }}>
                <strong style={{ fontSize: "14px" }}>Đồ dư ngoài danh sách / Khóa trước để lại ({extraOwnedItems.length})</strong>
                <ul className="owned-modal-list">
                  {extraOwnedItems.map((ex) => (
                    <li key={ex.name_vi}>
                      <span>
                        {ex.name_vi} <small className="muted">(ngoài kho chuẩn)</small>
                      </span>
                      <span className="tag status-info">x{ex.qty_owned}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="row-actions" style={{ justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button type="button" className="btn quiet" onClick={() => setOwnedModalOpen(false)}>
                Đóng
              </button>
              {!isViewer && (
                <button
                  type="button"
                  className="btn quiet"
                  onClick={() => {
                    setOwnedModalOpen(false);
                    go(`/khai-bao-do-an/${activeId}`);
                  }}
                >
                  Mở trang Khai báo đầy đủ
                </button>
              )}
              {canEditSpec && (
                <button type="button" className="btn primary" disabled={ownedSaving} onClick={handleSaveOwnedDraft}>
                  {ownedSaving ? "Đang lưu..." : "Lưu cập nhật đồ sẵn có"}
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}

      {teamOpen && activeId && (
        <TeamShareModal projectId={activeId} projectTitle={project?.project_title} isOwner={isOwner} onClose={() => setTeamOpen(false)} />
      )}

      {renameModalOpen && project && (
        <Modal title="Đổi tên đồ án" onClose={() => setRenameModalOpen(false)}>
          <form onSubmit={handleRenameProject} style={{ display: "grid", gap: "12px" }}>
            <label className="field">
              <span>Tên đồ án (2–200 ký tự)</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={200}
                value={renameTitle}
                onChange={(e) => setRenameTitle(e.target.value)}
                placeholder="Nhập tên đồ án mới"
              />
            </label>
            <div className="row-actions" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="btn quiet" onClick={() => setRenameModalOpen(false)}>
                Hủy
              </button>
              <button type="submit" className="btn primary" disabled={renameBusy}>
                {renameBusy ? "Đang lưu..." : "Lưu tên mới"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL CHI TIẾT KIỂM TRA PHẦN CỨNG & DỰ TOÁN */}
      {hwModalOpen && hwResult && (
        <Modal
          title={hwResult.ok ? "Kết quả kiểm tra phần cứng & Dự toán" : "Phát hiện xung đột linh kiện / chân cắm"}
          onClose={() => setHwModalOpen(false)}
        >
          <div style={{ display: "grid", gap: "12px" }}>
            {hwResult.ok ? (
              <>
                <p style={{ margin: 0 }}>
                  Hệ thống đã kiểm tra và phân bổ chân cắm cho <b>{mcuName}</b> hoàn toàn hợp lệ, không trùng chân.
                </p>
                <div className="chip-row">
                  <span className="tag status-ok">Tiết kiệm: {Number(hwResult.bom?.total_saved_vnd ?? 0).toLocaleString("vi-VN")} đ</span>
                  <span className="tag status-warn">
                    Dự toán mua thêm: {Number(hwResult.bom?.total_additional_cost_vnd ?? 0).toLocaleString("vi-VN")} đ
                    {hwResult.bom?.unpriced_items_count > 0 ? ` + ${hwResult.bom.unpriced_items_count} món chưa có giá` : ""}
                  </span>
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
              Thao tác này dùng 1 lượt sinh (còn <strong>{Math.max(0, 5 - Number(project.generation_count ?? 0))}/5</strong>). Tiếp tục?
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
