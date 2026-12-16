// Safe, zero-dependency Markdown renderer (headings, lists, fenced code, inline code, bold, italic, http/https links).
// Renders strictly to React JSX nodes without dangerouslySetInnerHTML.
import { Fragment } from "react";

/**
 * Splits a single line of text into styled React inline elements (**bold**, *italic*, `code`, [link](https://...)).
 * @param {string} text
 * @param {string} keyPrefix
 */
function renderInline(text, keyPrefix = "md") {
  const src = String(text ?? "");
  /** @type {import("react").ReactNode[]} */
  const nodes = [];
  const tokenRe = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*|\[[^\]]+\]\((https?:\/\/[^\s)]+)\))/g;
  let lastIdx = 0;
  let part = 0;
  let match = tokenRe.exec(src);

  while (match !== null) {
    if (match.index > lastIdx) {
      nodes.push(src.slice(lastIdx, match.index));
    }
    const raw = match[0];
    const key = `${keyPrefix}-${part++}`;
    if (raw.startsWith("`") && raw.endsWith("`")) {
      nodes.push(
        <code key={key} className="md-inline-code">
          {raw.slice(1, -1)}
        </code>,
      );
    } else if (raw.startsWith("**") && raw.endsWith("**")) {
      nodes.push(<strong key={key}>{renderInline(raw.slice(2, -2), key)}</strong>);
    } else if (raw.startsWith("*") && raw.endsWith("*")) {
      nodes.push(<em key={key}>{renderInline(raw.slice(1, -1), key)}</em>);
    } else if (raw.startsWith("[")) {
      const m = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(raw);
      if (m) {
        nodes.push(
          <a key={key} href={m[2]} target="_blank" rel="noreferrer">
            {m[1]}
          </a>,
        );
      } else {
        nodes.push(raw);
      }
    }
    lastIdx = match.index + raw.length;
    match = tokenRe.exec(src);
  }

  if (lastIdx < src.length) {
    nodes.push(src.slice(lastIdx));
  }
  return nodes.length > 0 ? nodes : src;
}

/**
 * Renders sanitized Markdown safely for setup guides and AI chat messages.
 * @param {{ content?: string, className?: string }} props
 */
export function MarkdownText({ content = "", className = "" }) {
  const lines = String(content ?? "").replace(/\r\n/g, "\n").split("\n");
  /** @type {import("react").ReactNode[]} */
  const blocks = [];
  let i = 0;
  let bIdx = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block ```
    if (trimmed.startsWith("```")) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(
        <pre key={`b-${bIdx++}`} className="md-code-block">
          <code>{codeLines.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    // ATX headings (# .. ####)
    const hMatch = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (hMatch) {
      const level = hMatch[1].length;
      const body = renderInline(hMatch[2], `h-${bIdx}`);
      if (level === 1) blocks.push(<h3 key={`b-${bIdx++}`} className="md-h1">{body}</h3>);
      else if (level === 2) blocks.push(<h3 key={`b-${bIdx++}`} className="md-h2">{body}</h3>);
      else blocks.push(<h4 key={`b-${bIdx++}`} className="md-h3">{body}</h4>);
      i += 1;
      continue;
    }

    // Horizontal rule (--- or ***)
    if (/^[-*_]{3,}$/.test(trimmed)) {
      blocks.push(<hr key={`b-${bIdx++}`} className="md-hr" />);
      i += 1;
      continue;
    }

    // Blockquote (> ...)
    if (trimmed.startsWith(">")) {
      const qLines = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        qLines.push({ lineNo: i, text: lines[i].trim().replace(/^>\s?/, "") });
        i += 1;
      }
      blocks.push(
        <blockquote key={`b-${bIdx++}`} className="md-quote">
          {qLines.map((q, pos) => (
            <Fragment key={`q-${q.lineNo}`}>
              {pos > 0 && <br />}
              {renderInline(q.text, `q-${q.lineNo}`)}
            </Fragment>
          ))}
        </blockquote>,
      );
      continue;
    }

    // Ordered or Unordered list block (including indented sub-items)
    const isOlStart = /^\d+\.\s+/.test(trimmed);
    const isUlStart = /^[-*•]\s+/.test(trimmed);
    if (isOlStart || isUlStart) {
      /** @type {Array<{ lineNo: number, text: string, subs: Array<{ lineNo: number, text: string }> }>} */
      const items = [];
      const ordered = isOlStart;
      while (i < lines.length) {
        const cur = lines[i];
        const curTrim = cur.trim();
        if (!curTrim) break;
        const isSub = /^\s{2,}[-*•]\s+/.test(cur);
        if (isSub && items.length > 0) {
          items[items.length - 1].subs.push({ lineNo: i, text: curTrim.replace(/^[-*•]\s+/, "") });
          i += 1;
          continue;
        }
        const matchItem = ordered ? /^\d+\.\s+(.*)$/.exec(curTrim) : /^[-*•]\s+(.*)$/.exec(curTrim);
        if (!matchItem) break;
        items.push({ lineNo: i, text: matchItem[1], subs: [] });
        i += 1;
      }
      const ListTag = ordered ? "ol" : "ul";
      const key = `b-${bIdx++}`;
      blocks.push(
        <ListTag key={key} className="md-list">
          {items.map((it) => (
            <li key={`li-${it.lineNo}`}>
              {renderInline(it.text, `li-${it.lineNo}`)}
              {it.subs.length > 0 && (
                <ul className="md-sublist">
                  {it.subs.map((sub) => (
                    <li key={`sub-${sub.lineNo}`}>{renderInline(sub.text, `sub-${sub.lineNo}`)}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ListTag>,
      );
      continue;
    }

    // Paragraph (join consecutive plain lines until blank line or structural marker)
    const paraLines = [];
    while (i < lines.length) {
      const curTrim = lines[i].trim();
      if (!curTrim || /^(#{1,4}\s|```|>|[-*•]\s|\d+\.\s)/.test(curTrim)) break;
      paraLines.push({ lineNo: i, text: curTrim });
      i += 1;
    }
    const pKey = `b-${bIdx++}`;
    blocks.push(
      <p key={pKey} className="md-p">
        {paraLines.map((ln, pos) => (
          <Fragment key={`p-${ln.lineNo}`}>
            {pos > 0 && <br />}
            {renderInline(ln.text, `p-${ln.lineNo}`)}
          </Fragment>
        ))}
      </p>,
    );
  }

  return <div className={`md-doc ${className}`.trim()}>{blocks}</div>;
}
