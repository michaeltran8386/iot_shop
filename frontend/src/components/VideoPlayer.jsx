import { useState } from "react";
export function VideoPlayer({ src, poster = undefined, title }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return <p className="empty">{bad ? "Không phát được video này — hãy tải lại tệp MP4." : "Chưa có video cho mục này."}</p>;
  return (
    <figure className="video">
      <video controls preload="metadata" playsInline src={src} poster={poster} aria-label={title} onError={() => setBad(true)}>
        <track kind="captions" label="Tiếng Việt" />
      </video>
      {title && <figcaption>{title}</figcaption>}
    </figure>
  );
}
