import { useMemo, useState } from "react";

function normalizeText(str) {
  return String(str ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Song song ô tìm kiếm và dropdown chọn linh kiện.
 * @param {{
 *   label: string,
 *   items: Array<{ component_code: string, name_vi: string, category?: string }>,
 *   value: string,
 *   onChange: (code: string) => void,
 *   emptyLabel: string,
 *   searchPlaceholder?: string,
 *   ownedSet?: Set<string>,
 *   disabled?: boolean,
 * }} props
 */
export function ComponentSearchSelect({
  label,
  items,
  value,
  onChange,
  emptyLabel,
  searchPlaceholder = "Tìm tên hoặc mã linh kiện...",
  ownedSet,
  disabled = false,
}) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = normalizeText(query);
    if (!q) return items;
    return items.filter((c) => {
      if (c.component_code === value) return true;
      const hay = normalizeText(`${c.name_vi} ${c.component_code} ${c.category ?? ""}`);
      return hay.includes(q);
    });
  }, [items, query, value]);

  return (
    <div className="field">
      <div className="search-select-head">
        <span>{label}</span>
        {query.trim() && (
          <small className="muted">
            {filtered.length}/{items.length} khớp
          </small>
        )}
      </div>
      <div className="search-select-pair">
        <input
          type="search"
          className="compact-search"
          value={query}
          disabled={disabled}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={searchPlaceholder}
          aria-label={`Tìm ${label}`}
        />
        <select
          disabled={disabled}
          value={value}
          aria-label={label}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">{emptyLabel}</option>
          {filtered.map((c) => (
            <option key={c.component_code} value={c.component_code}>
              {c.name_vi} ({c.component_code}) {ownedSet?.has(c.component_code) ? "· Sẵn có 0đ" : ""}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
