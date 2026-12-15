export const Loading = ({ rows = 4 }) => {
  const keys = Array.from({ length: rows }, (_, n) => `sk-${n + 1}`);
  return <div className="skeleton" role="status" aria-label="Đang tải">{keys.map((k) => <span key={k} />)}</div>;
};
export const Empty = ({ children, action = null }) => (
  <div className="empty"><p>{children}</p>{action}</div>
);
export const Failed = ({ error, retry, children }) => (
  <div className="failed" role="alert">
    <p>{children ?? error?.message}</p>
    {children && error?.message && <p className="muted">{error.message}</p>}
    {retry && <button type="button" className="btn" onClick={retry}>Thử lại</button>}
  </div>
);
