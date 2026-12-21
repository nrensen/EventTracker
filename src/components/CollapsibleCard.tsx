import type { ReactNode } from 'react';

interface CollapsibleCardProps {
  title: string;
  subtitle?: string;
  isExpanded: boolean;
  isDirty?: boolean;
  hasError?: boolean;
  errorLabel?: string;
  headerDraggable?: boolean;
  onHeaderDragStart?: () => void;
  onHeaderDragEnd?: () => void;
  onToggle: () => void;
  children: ReactNode;
}

export function CollapsibleCard({
  title,
  subtitle,
  isExpanded,
  isDirty,
  hasError,
  errorLabel = 'Incomplete',
  headerDraggable,
  onHeaderDragStart,
  onHeaderDragEnd,
  onToggle,
  children,
}: CollapsibleCardProps) {
  return (
    <div
      className={`item-card collapsible${hasError ? ' card-error' : isDirty ? ' card-dirty' : ''}`}
    >
      <button
        type="button"
        className="collapse-header"
        aria-expanded={isExpanded}
        draggable={headerDraggable}
        onDragStart={onHeaderDragStart}
        onDragEnd={onHeaderDragEnd}
        onClick={onToggle}
      >
        <span className="collapse-title">
          <strong>
            {title}
            {isDirty ? <span className="dirty-dot" title="Unsaved changes"> ●</span> : null}
          </strong>
          {subtitle && <span className="collapse-sub">{subtitle}</span>}
          {hasError && <span className="badge err">{errorLabel}</span>}
        </span>
        <span className="collapse-chevron">{isExpanded ? '▾' : '▸'}</span>
      </button>
      {isExpanded && children}
    </div>
  );
}
