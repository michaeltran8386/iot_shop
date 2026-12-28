import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api.js";
import { Modal } from "./Modal.jsx";
import { toast } from "./Toast.jsx";

const ROLE_LABEL = {
  EDITOR: "Cùng sửa & Chat AI",
  VIEWER: "Xem BOM & Tick Checklist",
};

/**
 * Modal quản lý thành viên cùng nhóm đồ án (mời theo Email FPT / MSSV, phân quyền & gỡ thành viên).
 * @param {{ projectId: number | string, projectTitle?: string, isOwner?: boolean, onClose: () => void }} props
 */
export function TeamShareModal({ projectId, projectTitle, isOwner = true, onClose }) {
  const [items, setItems] = useState([]);
  const [owner, setOwner] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(null);
  const [identifier, setIdentifier] = useState("");
  const [memberRole, setMemberRole] = useState("EDITOR");
  const [submitting, setSubmitting] = useState(false);
  const [removingId, setRemovingId] = useState(null);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await api.get(`/v1/projects/${projectId}/members`);
      setItems(Array.isArray(res?.items) ? res.items : []);
      setOwner(res?.owner ?? null);
    } catch (e) {
      setErr(e?.message ?? "Không tải được danh sách thành viên nhóm");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  const handleInvite = async (e) => {
    e.preventDefault();
    const clean = identifier.trim();
    if (!clean) {
      toast("Vui lòng nhập Email FPT hoặc MSSV của bạn cùng nhóm");
      return;
    }
    setSubmitting(true);
    try {
      await api.post(`/v1/projects/${projectId}/members`, {
        identifier: clean,
        member_role: memberRole,
      });
      setIdentifier("");
      toast("Đã thêm thành viên vào nhóm đồ án");
      await loadMembers();
    } catch (e2) {
      toast(e2);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async (m) => {
    setRemovingId(m.user_id);
    try {
      await api.del(`/v1/projects/${projectId}/members/${m.user_id}`);
      toast(`Đã gỡ ${m.full_name || m.email} khỏi nhóm`);
      await loadMembers();
    } catch (e2) {
      toast(e2);
    } finally {
      setRemovingId(null);
    }
  };

  const handleCopyLink = async () => {
    const shareUrl = `${window.location.origin}/ho-so-mach-noi-day/${projectId}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast("Đã chép đường dẫn đồ án");
    } catch {
      toast(`Đường dẫn đồ án: ${shareUrl}`);
    }
  };

  return (
    <Modal title={`Nhóm đồ án: ${projectTitle || `#${projectId}`}`} onClose={onClose} wide>
      <div style={{ display: "grid", gap: "16px" }}>
        <div className="row-actions" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <span className="muted" style={{ fontSize: "13px" }}>
            Thành viên trong nhóm có thể cùng xem hồ sơ nối dây, tick checklist hoặc chat AI theo vai trò được cấp.
          </span>
          <button type="button" className="btn quiet sm" onClick={handleCopyLink}>
            Sao chép link đồ án cho nhóm
          </button>
        </div>

        {isOwner && (
          <form onSubmit={handleInvite} style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
            <input
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="Nhập Email FPT hoặc MSSV (VD: SE170001)"
              aria-label="Email FPT hoặc MSSV thành viên"
              style={{ flex: "1 1 220px" }}
            />
            <select value={memberRole} onChange={(e) => setMemberRole(e.target.value)} aria-label="Vai trò thành viên">
              <option value="EDITOR">Cùng sửa &amp; Chat AI</option>
              <option value="VIEWER">Xem BOM &amp; Tick Checklist</option>
            </select>
            <button type="submit" className="btn primary sm" disabled={submitting}>
              {submitting ? "Đang mời..." : "Thêm vào nhóm"}
            </button>
          </form>
        )}

        {err && (
          <p className="error" role="alert" style={{ margin: 0 }}>
            {err}
          </p>
        )}

        <ul className="team-member-list">
          <li className="team-member-row is-owner">
            <div className="team-member-info">
              <strong>{owner?.full_name ?? (isOwner ? "Bạn (Chủ đồ án)" : "Chủ đồ án")}</strong>
              {(owner?.student_code || owner?.email) && (
                <small className="muted">
                  {owner.student_code ? `${owner.student_code} · ` : ""}
                  {owner.email ?? ""}
                </small>
              )}
            </div>
            <div className="row-actions">
              <span className="tag status-ok">Chủ đồ án (Owner)</span>
            </div>
          </li>

          {loading && items.length === 0 && (
            <li className="muted" style={{ padding: "8px 0" }}>
              Đang tải danh sách thành viên...
            </li>
          )}

          {!loading && items.length === 0 && !err && (
            <li className="muted" style={{ padding: "8px 0" }}>
              Chưa có thành viên nào được mời vào đồ án này.
            </li>
          )}

          {items.map((m) => (
            <li key={m.user_id} className="team-member-row">
              <div className="team-member-info">
                <strong>{m.full_name || m.email}</strong>
                <small className="muted">
                  {m.student_code ? `${m.student_code} · ` : ""}
                  {m.email}
                </small>
              </div>
              <div className="row-actions">
                <span className={`tag ${m.member_role === "EDITOR" ? "status-info" : "status-neutral"}`}>
                  {ROLE_LABEL[m.member_role] ?? m.member_role}
                </span>
                {isOwner && (
                  <button
                    type="button"
                    className="btn quiet danger-ghost sm"
                    disabled={removingId === m.user_id}
                    onClick={() => handleRemove(m)}
                  >
                    {removingId === m.user_id ? "Đang gỡ..." : "Gỡ"}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}
