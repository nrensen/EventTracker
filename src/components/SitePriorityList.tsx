import { useState } from 'react';
import type { Site } from '../types/config';

interface SitePriorityListProps {
  label: string;
  availableSites: Site[];
  selectedIds: string[];
  emptyMessage?: string;
  allowReorder?: boolean;
  onChange: (nextIds: string[]) => void;
}

export function SitePriorityList({
  label,
  availableSites,
  selectedIds,
  emptyMessage = 'No sites available.',
  allowReorder = true,
  onChange,
}: SitePriorityListProps) {
  const [draggedId, setDraggedId] = useState<string | null>(null);

  if (availableSites.length === 0) {
    return (
      <div className="checklist span-2">
        <span className="pane-label">{label}</span>
        <span className="field-hint">{emptyMessage}</span>
      </div>
    );
  }

  const orderedSelected = selectedIds
    .map((id) => availableSites.find((s) => s.id === id))
    .filter((s): s is Site => Boolean(s));

  const moveSite = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    const fromIdx = selectedIds.indexOf(fromId);
    const toIdx = selectedIds.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = selectedIds.slice();
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onChange(next);
  };

  return (
    <div className="checklist span-2">
      <span className="pane-label">{label}</span>
      <div className="checklist-grid">
        {availableSites.map((site) => {
          const checked = selectedIds.includes(site.id);
          return (
            <label key={site.id} className="checkbox-row">
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => {
                  const nextIds = e.target.checked
                    ? [...selectedIds, site.id]
                    : selectedIds.filter((id) => id !== site.id);
                  onChange(nextIds);
                }}
              />
              <span>{site.name || '(Untitled site)'}</span>
            </label>
          );
        })}
      </div>

      {allowReorder && orderedSelected.length > 1 && (
        <div
          className="site-priority-list"
          onDragOver={(e) => e.preventDefault()}
        >
          <span className="field-hint">
            Drag (⋮⋮) to set preference order (first = preferred, last = fallback):
          </span>
          {orderedSelected.map((site, idx) => (
            <div
              key={site.id}
              draggable
              onDragStart={() => setDraggedId(site.id)}
              onDragOver={(e) => e.preventDefault()}
              onDragEnter={() => {
                if (draggedId && draggedId !== site.id) {
                  moveSite(draggedId, site.id);
                }
              }}
              onDrop={() => setDraggedId(null)}
              onDragEnd={() => setDraggedId(null)}
              className={`site-priority-item draggable-row${draggedId === site.id ? ' dragging' : ''}`}
            >
              <span style={{ opacity: 0.45 }}>⋮⋮</span>
              <span className="site-priority-rank">{idx + 1}.</span>
              <span>{site.name || '(Untitled site)'}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
