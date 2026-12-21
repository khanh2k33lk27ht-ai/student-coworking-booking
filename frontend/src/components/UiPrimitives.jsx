import { useEffect } from 'react';

export function PageHeader({ owner, title, description, actions }) {
  return (
    <header className="ss-page-header">
      <div>
        {owner && <p className="ss-eyebrow">Phụ trách: {owner}</p>}
        <h1>{title}</h1>
        {description && <p className="ss-page-desc">{description}</p>}
      </div>
      {actions && <div className="ss-page-actions">{actions}</div>}
    </header>
  );
}

export function Alert({ tone = 'info', title, children, role }) {
  const effectiveRole = role || (tone === 'error' ? 'alert' : 'status');
  return (
    <div className={`ss-alert ss-alert-${tone}`} role={effectiveRole}>
      {title && <strong className="ss-alert-title">{title}</strong>}
      <div>{children}</div>
    </div>
  );
}

export function Badge({ tone = 'neutral', children }) {
  return <span className={`ss-badge ss-badge-${tone}`}>{children}</span>;
}

export function LoadingState({ label = 'Đang tải dữ liệu…' }) {
  return (
    <div className="ss-state ss-loading" role="status" aria-live="polite">
      <span className="ss-spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({ title = 'Chưa có dữ liệu', description, action }) {
  return (
    <div className="ss-state ss-empty">
      <h3>{title}</h3>
      {description && <p className="ss-muted">{description}</p>}
      {action && <div className="ss-actions">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = 'Đã xảy ra lỗi', message, code, onRetry }) {
  return (
    <div className="ss-state ss-error" role="alert">
      <h3>{title}</h3>
      {message && <p>{message}</p>}
      {code && <p className="ss-muted">Mã lỗi: <code>{code}</code></p>}
      {onRetry && (
        <div className="ss-actions">
          <button type="button" className="ss-btn ss-btn-secondary" onClick={onRetry}>
            Thử lại
          </button>
        </div>
      )}
    </div>
  );
}

export function Field({ label, htmlFor, hint, error, required = false, children }) {
  return (
    <div className={`ss-field${error ? ' has-error' : ''}`}>
      {label && (
        <label htmlFor={htmlFor}>
          {label}
          {required && <span className="ss-required" aria-hidden="true"> *</span>}
        </label>
      )}
      {children}
      {error ? <p className="ss-field-error" role="alert">{error}</p> : hint ? <p className="ss-field-hint">{hint}</p> : null}
    </div>
  );
}

export function Pagination({ page, limit, total, onChange }) {
  const totalPages = Math.max(1, Math.ceil((total || 0) / (limit || 1)));
  if (total <= 0) return null;
  const from = (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);
  return (
    <nav className="ss-pager" aria-label="Phân trang">
      <span className="ss-muted">
        Hiển thị {from}–{to} / {total}
      </span>
      <div className="ss-pager-btns">
        <button
          type="button"
          className="ss-btn ss-btn-secondary ss-btn-sm"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        >
          ← Trước
        </button>
        <span className="ss-pager-current">
          Trang {page} / {totalPages}
        </span>
        <button
          type="button"
          className="ss-btn ss-btn-secondary ss-btn-sm"
          disabled={page >= totalPages}
          onClick={() => onChange(page + 1)}
        >
          Sau →
        </button>
      </div>
    </nav>
  );
}

export function Tabs({ items, activeKey, onChange, ariaLabel = 'Chuyển mục' }) {
  return (
    <div className="ss-tabs" role="tablist" aria-label={ariaLabel}>
      {items.map((item) => {
        const active = item.key === activeKey;
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={active}
            className={`ss-tab${active ? ' active' : ''}`}
            onClick={() => onChange(item.key)}
          >
            {item.label}
            {item.count !== undefined && <span className="ss-tab-count">{item.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function Modal({ open, title, onClose, children, footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="ss-modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="ss-modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="ss-modal-header">
          <h2>{title}</h2>
          <button type="button" className="ss-modal-close" aria-label="Đóng hộp thoại" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="ss-modal-body">{children}</div>
        {footer && <div className="ss-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}
