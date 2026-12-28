const STORAGE_KEY = "iot102_active_project_id";
const CONTEXT_EVENT = "iot102:project-context";

/**
 * Read the last active project ID remembered for this browser tab.
 * @returns {number | null}
 */
export function getLastProjectId() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const num = Number(raw);
    return Number.isInteger(num) && num > 0 ? num : null;
  } catch {
    return null;
  }
}

/**
 * Persist (or clear) the active project ID in sessionStorage and notify listeners.
 * @param {number | string | null | undefined} id
 */
export function setLastProjectId(id) {
  const parsed = id == null || id === "" ? null : Number(id);
  const num = parsed !== null && Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  try {
    if (num) sessionStorage.setItem(STORAGE_KEY, String(num));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CONTEXT_EVENT, { detail: { id: num } }));
  }
}

/**
 * Extract project :id from student project-scoped routes.
 * @param {string} pathname
 * @returns {number | null}
 */
export function extractProjectIdFromPath(pathname) {
  const m = String(pathname ?? "").match(/^\/(?:khai-bao-do-an|chat-ai-spec-card|ho-so-mach-noi-day)\/(\d+)/);
  if (!m) return null;
  const num = Number(m[1]);
  return Number.isInteger(num) && num > 0 ? num : null;
}

/**
 * Resolve student topnav link target so switching between Khai bao / Chat AI / Ho so keeps the active project.
 * @param {{ id: string, path: string }} navItem
 * @param {string} pathname
 * @param {number | null} lastId
 * @returns {string}
 */
export function resolveStudentNavPath(navItem, pathname, lastId) {
  const activeId = extractProjectIdFromPath(pathname) ?? lastId;
  if (!activeId) return navItem.path;
  if (navItem.id === "S-03" || navItem.path === "/khai-bao-do-an") {
    return `/khai-bao-do-an/${activeId}`;
  }
  if (navItem.id === "S-04" || navItem.path === "/chat-ai-spec-card") {
    return `/chat-ai-spec-card/${activeId}`;
  }
  if (navItem.id === "S-05" || navItem.path === "/ho-so-mach-noi-day") {
    return `/ho-so-mach-noi-day/${activeId}`;
  }
  return navItem.path;
}
