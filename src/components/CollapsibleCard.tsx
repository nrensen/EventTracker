import type { ReactNode } from 'react';

interface CollapsibleCardProps {
  title: string;
  subtitle?: string;
  isExpanded: boolean;
  hasError?: boolean;
  errorLabel?: string;
  onToggle: () => void;
  children: ReactNode;
}

export function CollapsibleCard({
  title,
  subtitle,
  isExpanded,
  hasError,
  errorLabel = 'Incomplete',
  onToggle,
  children,
}: CollapsibleCardProps) {
  return (
    <div className={`item-card collapsible${hasError ? ' card-error' : ''}`}>
      <button
        type="button"
        className="collapse-header"
        aria-expanded={isExpanded}
        onClick={onToggle}
      >
        <span className="collapse-title">
          <strong>{title}</strong>
          {subtitle && <span className="collapse-sub">{subtitle}</span>}
          {hasError && <span className="badge err">{errorLabel}</span>}
        </span>
        <span className="collapse-chevron">{isExpanded ? '▾' : '▸'}</span>
      </button>
      {isExpanded && children}
    </div>
  );
}
