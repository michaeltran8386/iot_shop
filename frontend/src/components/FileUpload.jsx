import { useState } from "react";
import { upload } from "../lib/api.js";
import { toast } from "./Toast.jsx";
import { VideoPlayer } from "./VideoPlayer.jsx";

export function Preview({ url, alt = "Tệp đã tải lên" }) {
  if (!url) return null;
  if (/\.(mp4|webm)$/.test(url)) return <VideoPlayer src={url} title={alt} />;
  if (/\.pdf$/.test(url)) return <a href={url} target="_blank" rel="noreferrer">Mở tệp PDF</a>;
  return <img className="shot" src={url} alt={alt} loading="lazy" />;
}
export function FileUpload({ id, value, onChange, accept = "image/*,video/mp4,video/webm,application/pdf" }) {
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setBusy(true);
    await upload(file).then((r) => onChange(r.url), toast);
    setBusy(false);
  };
  return (
    <div className="upload">
      <input id={id} type="file" accept={accept} onChange={pick} disabled={busy} />
      {busy && <span className="muted">Đang tải lên…</span>}
      <Preview url={value} />
    </div>
  );
}
