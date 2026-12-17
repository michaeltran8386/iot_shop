// A private picture: fetched with the login token, so it has no address that works for anybody else.
import { useEffect, useState } from "react";
import { blobUrl } from "../lib/api.js";
import { Modal } from "./Modal.jsx";

export const EVIDENCE_KINDS = { card: "Thẻ sinh viên", schedule: "Lịch học", other: "Minh chứng khác" };

/** @param {{id: number, kind: string, children?: any}} p */
export function EvidenceImage({ id, kind, children }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const label = EVIDENCE_KINDS[kind] ?? kind;
  useEffect(() => {
    let made = "";
    let gone = false;
    blobUrl(`/v1/student/claim-files/${id}`).then(
      (u) => {
        if (gone) return URL.revokeObjectURL(u);
        made = u;
        setUrl(u);
      },
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);
  return (
    <figure className="evidence">
      <button type="button" className="evidence-open" disabled={!url} onClick={() => setOpen(true)} aria-label={`Phóng to ảnh ${label}`}>
        {url ? <img src={url} alt={label} /> : <span className="muted">{failed ? "Không mở được ảnh" : "Đang tải ảnh…"}</span>}
      </button>
      <figcaption>{label}{children}</figcaption>
      {open && (
        <Modal title={label} onClose={() => setOpen(false)} wide>
          <img className="evidence-full" src={url} alt={label} />
        </Modal>
      )}
    </figure>
  );
}
