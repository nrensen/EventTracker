import { useMemo, useRef, useState } from 'react';
import type {
  AgeGroup,
  ClubConfig,
  EventCategory,
  EventDefinition,
  KeyPosition,
  Programme,
  Site,
} from '../types/config';
import { validateClubConfig, validateClubConfigJson } from '../config/validateConfig';
import { SAMPLE_CONFIG } from '../config/sampleConfig';
import {
  supportsDirectoryPicker,
  type OpenedClubFolder,
} from '../config/folderAccess';
import { planCascadeDelete, type DeletableSection } from '../config/cascadeDelete';
import { CollapsibleCard } from './CollapsibleCard';

type ConfigTab =
  | 'club'
  | 'keyPositions'
  | 'ageGroups'
  | 'sites'
  | 'eventCategories'
  | 'events'
  | 'programmes'
  | 'rules'
  | 'json';

const TABS: { id: ConfigTab; label: string }[] = [
  { id: 'club', label: 'Club' },
  { id: 'keyPositions', label: 'Key Positions' },
  { id: 'ageGroups', label: 'Age Groups' },
  { id: 'sites', label: 'Sites' },
  { id: 'eventCategories', label: 'Categories' },
  { id: 'events', label: 'Events' },
  { id: 'programmes', label: 'Programmes' },
  { id: 'rules', label: 'Rules' },
  { id: 'json', label: 'JSON' },
];

interface ConfigModeProps {
  config: ClubConfig;
  activeFolderName?: string;
  onOpenFolder: () => Promise<OpenedClubFolder>;
  onSave: (config: ClubConfig) => Promise<'folder' | 'localStorage'>;
  onReset: () => void;
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function splitList(text: string): string[] {
  return text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function joinList(items?: string[]): string {
  return (items ?? []).join(', ');
}

interface CommaListInputProps {
  value?: string[];
  placeholder?: string;
  onChange: (items: string[] | undefined) => void;
}

function CommaListInput({ value, placeholder, onChange }: CommaListInputProps) {
  const [raw, setRaw] = useState(() => joinList(value));

  return (
    <input
      type="text"
      placeholder={placeholder}
      value={raw}
      onChange={(e) => {
        const text = e.target.value;
        setRaw(text);
        const list = splitList(text);
        onChange(list.length ? list : undefined);
      }}
      onBlur={() => {
        const list = splitList(raw);
        setRaw(joinList(list));
      }}
    />
  );
}

function siteAttributesToString(attrs?: Site['attributes']): string {
  if (!attrs) return '';
  if (Array.isArray(attrs)) return attrs.join(', ');
  return Object.entries(attrs)
    .filter(([, v]) => Boolean(v))
    .map(([k, v]) => (v === true ? k : `${k}=${String(v)}`))
    .join(', ');
}

export function ConfigMode({
  config,
  activeFolderName,
  onOpenFolder,
  onSave,
  onReset,
}: ConfigModeProps) {
  const [tab, setTab] = useState<ConfigTab>('club');
  const [draft, setDraft] = useState<ClubConfig>(config);
  const [jsonText, setJsonText] = useState(() => JSON.stringify(config, null, 2));
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [expandedItemKey, setExpandedItemKey] = useState<string | null>(null);
  const [draggedAgeGroupIdx, setDraggedAgeGroupIdx] = useState<number | null>(null);
  const [draggedCategoryIdx, setDraggedCategoryIdx] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    section: DeletableSection;
    id: string;
    targetLabel: string;
    dependentDescriptions: string[];
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const validation = useMemo(
    () => (tab === 'json' ? validateClubConfigJson(jsonText) : validateClubConfig(draft)),
    [tab, jsonText, draft],
  );
  const savedValidation = useMemo(() => validateClubConfig(config), [config]);

  const isDirty = useMemo(() => {
    const saved = JSON.stringify(config, null, 2);
    return (tab === 'json' ? jsonText : JSON.stringify(draft, null, 2)) !== saved;
  }, [tab, jsonText, draft, config]);

  function updateDraft(updater: (prev: ClubConfig) => ClubConfig) {
    setDraft((prev) => {
      const next = updater(prev);
      setJsonText(JSON.stringify(next, null, 2));
      return next;
    });
    setStatusMessage(null);
  }

  function handleTabChange(nextTab: ConfigTab) {
    if (tab === 'json' && nextTab !== 'json') {
      const parsed = validateClubConfigJson(jsonText);
      if (parsed.valid && parsed.config) {
        setDraft(parsed.config);
      } else {
        setStatusMessage('Fix JSON errors before switching to form tabs.');
        return;
      }
    }
    if (nextTab === 'json') {
      setJsonText(JSON.stringify(draft, null, 2));
    }
    setTab(nextTab);
    setStatusMessage(null);
  }

  async function handleSave() {
    if (!validation.valid || !validation.config) {
      setStatusMessage('Fix validation errors before saving.');
      return;
    }
    try {
      const target = await onSave(validation.config);
      setDraft(validation.config);
      setJsonText(JSON.stringify(validation.config, null, 2));
      setStatusMessage(
        target === 'folder' && activeFolderName
          ? `Saved config.json to folder "${activeFolderName}" (and localStorage).`
          : 'Config saved to localStorage.',
      );
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? `Failed to save: ${err.message}` : 'Failed to save config.',
      );
    }
  }

  async function handleOpenFolder() {
    try {
      const opened = await onOpenFolder();
      setJsonText(opened.rawConfigJson);
      if (opened.config) {
        setDraft(opened.config);
        setStatusMessage(
          opened.isNewFolder
            ? `Initialised new club folder "${opened.folderName}" with config.json — future saves write back to disk.`
            : `Opened club folder "${opened.folderName}" — Save writes back to config.json.`,
        );
      } else {
        setTab('json');
        setStatusMessage(
          `Opened "${opened.folderName}", but config.json has ${opened.validationErrorCount} validation issue(s).`,
        );
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setStatusMessage(
        err instanceof Error ? err.message : 'Could not open club folder.',
      );
    }
  }

  function handleFormatJson() {
    try {
      const parsed: unknown = JSON.parse(jsonText);
      setJsonText(JSON.stringify(parsed, null, 2));
      setStatusMessage('Formatted JSON.');
    } catch {
      setStatusMessage('Cannot format invalid JSON.');
    }
  }

  function handleExport() {
    const text = tab === 'json' ? jsonText : JSON.stringify(draft, null, 2);
    const filename = `${(draft.club.shortCode || 'club').toLowerCase()}-config.json`;
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    setStatusMessage(`Exported ${filename}.`);
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const result = validateClubConfigJson(reader.result);
      setJsonText(reader.result);
      if (result.valid && result.config) {
        setDraft(result.config);
        setStatusMessage(`Loaded ${file.name} — review and click Save.`);
      } else {
        setTab('json');
        setStatusMessage(`Loaded ${file.name} with validation issues.`);
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  }

  function handleReset() {
    if (!window.confirm('Reset configuration back to the built-in sample config?')) {
      return;
    }
    onReset();
    setDraft(SAMPLE_CONFIG);
    setJsonText(JSON.stringify(SAMPLE_CONFIG, null, 2));
    setStatusMessage('Reset to sample config.');
  }

  function fieldError(path: string): string | undefined {
    return validation.issues.find((issue) => issue.path === path)?.message;
  }

  function handleCascadeRemove(section: DeletableSection, id: string) {
    const plan = planCascadeDelete(draft, section, id);
    if (plan.dependentDescriptions.length > 0) {
      setPendingDelete({
        section,
        id,
        targetLabel: plan.targetLabel,
        dependentDescriptions: plan.dependentDescriptions,
      });
      return;
    }
    updateDraft((prev) => plan.apply(prev));
    setStatusMessage(`Removed ${plan.targetLabel}.`);
  }

  function confirmPendingDelete() {
    if (!pendingDelete) return;
    const plan = planCascadeDelete(draft, pendingDelete.section, pendingDelete.id);
    updateDraft((prev) => plan.apply(prev));
    setStatusMessage(
      `Removed ${plan.targetLabel} and ${plan.dependentDescriptions.length} dependent item(s).`,
    );
    setPendingDelete(null);
  }


  return (
    <section className="config-mode">
      <header className="config-header">
        <div>
          <h1>Config Mode</h1>
          <p className="muted">
            Edit club settings with forms below, or switch to the JSON tab for direct editing.
          </p>
        </div>
        <div className="config-actions">
          {supportsDirectoryPicker() && (
            <button type="button" onClick={handleOpenFolder}>
              {activeFolderName ? `Folder: ${activeFolderName}` : 'Open Club Folder'}
            </button>
          )}
          <button type="button" onClick={() => fileInputRef.current?.click()}>
            Import JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={handleFileChange}
          />
          <button type="button" onClick={handleExport}>
            Export JSON
          </button>
          {tab === 'json' && (
            <button type="button" onClick={handleFormatJson}>
              Format
            </button>
          )}
          <button type="button" className="danger" onClick={handleReset}>
            Reset
          </button>
          <button
            type="button"
            className="primary"
            disabled={!validation.valid || !isDirty}
            onClick={handleSave}
          >
            Save Config
          </button>
        </div>
      </header>

      <div className="config-tabs" role="tablist" aria-label="Config sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'active' : ''}
            onClick={() => handleTabChange(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {statusMessage && <div className="status-banner">{statusMessage}</div>}

      <div className="config-layout">
        <div className="editor-pane">
          {tab === 'club' && (
            <div className="form-card">
              <h2>Club Details</h2>
              <div className="form-grid">
                <label>
                  <span>Club Name</span>
                  <input
                    type="text"
                    value={draft.club.name}
                    onChange={(e) =>
                      updateDraft((p) => ({ ...p, club: { ...p.club, name: e.target.value } }))
                    }
                  />
                </label>
                <label>
                  <span>Short Code</span>
                  <input
                    type="text"
                    value={draft.club.shortCode}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        club: { ...p.club, shortCode: e.target.value },
                      }))
                    }
                  />
                </label>
                <label className="span-2">
                  <span>Dedication (optional)</span>
                  <input
                    type="text"
                    value={draft.club.dedication ?? ''}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        club: { ...p.club, dedication: e.target.value || undefined },
                      }))
                    }
                  />
                </label>
                <label>
                  <span>Primary Theme Colour</span>
                  <div className="color-field">
                    <input
                      type="color"
                      value={draft.club.theme?.primary ?? '#1d4ed8'}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          club: {
                            ...p.club,
                            theme: { ...p.club.theme, primary: e.target.value },
                          },
                        }))
                      }
                    />
                    <input
                      type="text"
                      value={draft.club.theme?.primary ?? '#1d4ed8'}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          club: {
                            ...p.club,
                            theme: { ...p.club.theme, primary: e.target.value },
                          },
                        }))
                      }
                    />
                  </div>
                </label>
                <label>
                  <span>Secondary Theme Colour</span>
                  <div className="color-field">
                    <input
                      type="color"
                      value={draft.club.theme?.secondary ?? '#f59e0b'}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          club: {
                            ...p.club,
                            theme: { ...p.club.theme, secondary: e.target.value },
                          },
                        }))
                      }
                    />
                    <input
                      type="text"
                      value={draft.club.theme?.secondary ?? '#f59e0b'}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          club: {
                            ...p.club,
                            theme: { ...p.club.theme, secondary: e.target.value },
                          },
                        }))
                      }
                    />
                  </div>
                </label>
                <label>
                  <span>1st Call Cell Colour</span>
                  <div className="color-field">
                    <input
                      type="color"
                      value={draft.club.theme?.firstCallColor ?? '#fef3c7'}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          club: {
                            ...p.club,
                            theme: { ...p.club.theme, firstCallColor: e.target.value },
                          },
                        }))
                      }
                    />
                    <input
                      type="text"
                      value={draft.club.theme?.firstCallColor ?? '#fef3c7'}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          club: {
                            ...p.club,
                            theme: { ...p.club.theme, firstCallColor: e.target.value },
                          },
                        }))
                      }
                    />
                  </div>
                </label>
                <label>
                  <span>1st Call Overdue Cell Colour</span>
                  <div className="color-field">
                    <input
                      type="color"
                      value={draft.club.theme?.firstCallOverdueColor ?? '#fecaca'}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          club: {
                            ...p.club,
                            theme: { ...p.club.theme, firstCallOverdueColor: e.target.value },
                          },
                        }))
                      }
                    />
                    <input
                      type="text"
                      value={draft.club.theme?.firstCallOverdueColor ?? '#fecaca'}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          club: {
                            ...p.club,
                            theme: { ...p.club.theme, firstCallOverdueColor: e.target.value },
                          },
                        }))
                      }
                    />
                  </div>
                </label>
                <label>
                  <span>Active Cell Colour</span>
                  <div className="color-field">
                    <input
                      type="color"
                      value={draft.club.theme?.activeColor ?? '#bae6fd'}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          club: {
                            ...p.club,
                            theme: { ...p.club.theme, activeColor: e.target.value },
                          },
                        }))
                      }
                    />
                    <input
                      type="text"
                      value={draft.club.theme?.activeColor ?? '#bae6fd'}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          club: {
                            ...p.club,
                            theme: { ...p.club.theme, activeColor: e.target.value },
                          },
                        }))
                      }
                    />
                  </div>
                </label>
                <label>
                  <span>Complete Cell Colour</span>
                  <div className="color-field">
                    <input
                      type="color"
                      value={draft.club.theme?.completeColor ?? '#f8fafc'}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          club: {
                            ...p.club,
                            theme: { ...p.club.theme, completeColor: e.target.value },
                          },
                        }))
                      }
                    />
                    <input
                      type="text"
                      value={draft.club.theme?.completeColor ?? '#f8fafc'}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          club: {
                            ...p.club,
                            theme: { ...p.club.theme, completeColor: e.target.value },
                          },
                        }))
                      }
                    />
                  </div>
                </label>
              </div>
              <p className="field-hint">
                Club logo is loaded from the club&apos;s config directory (e.g. <code>logo.png</code>).
              </p>
            </div>
          )}

          {tab === 'keyPositions' && (
            <div className="form-section">
              <div className="section-bar">
                <h2>Key Positions</h2>
                <button
                  type="button"
                  onClick={() => {
                    const newId = generateId();
                    updateDraft((p) => ({
                      ...p,
                      keyPositions: [
                        ...p.keyPositions,
                        {
                          id: newId,
                          title: '',
                          name: '',
                        },
                      ],
                    }));
                    setExpandedItemKey(`keyPositions:${newId}`);
                  }}
                >
                  + Add Position
                </button>
              </div>
              {draft.keyPositions.map((pos, idx) => {
                const updatePos = (patch: Partial<KeyPosition>) =>
                  updateDraft((p) => ({
                    ...p,
                    keyPositions: p.keyPositions.map((item, i) =>
                      i === idx ? { ...item, ...patch } : item,
                    ),
                  }));
                const itemKey = `keyPositions:${pos.id}`;
                const isExpanded = expandedItemKey === itemKey;
                const hasPosError = Boolean(
                  fieldError(`keyPositions[${idx}].title`) ||
                    fieldError(`keyPositions[${idx}].name`),
                );
                return (
                  <CollapsibleCard
                    key={idx}
                    title={pos.title || '(Untitled position)'}
                    subtitle={pos.name || 'No person assigned'}
                    isExpanded={isExpanded}
                    hasError={hasPosError}
                    onToggle={() => setExpandedItemKey(isExpanded ? null : itemKey)}
                  >
                        <div className="form-grid">
                      <label className={fieldError(`keyPositions[${idx}].title`) ? 'has-error' : ''}>
                        <span>Title *</span>
                        <input
                          type="text"
                          placeholder="e.g. Club President"
                          value={pos.title}
                          onChange={(e) => updatePos({ title: e.target.value })}
                        />
                        {fieldError(`keyPositions[${idx}].title`) && (
                          <span className="field-error">Required</span>
                        )}
                      </label>
                      <label className={fieldError(`keyPositions[${idx}].name`) ? 'has-error' : ''}>
                        <span>Name *</span>
                        <input
                          type="text"
                          placeholder="e.g. Alex Taylor"
                          value={pos.name}
                          onChange={(e) => updatePos({ name: e.target.value })}
                        />
                        {fieldError(`keyPositions[${idx}].name`) && (
                          <span className="field-error">Required</span>
                        )}
                      </label>
                      <label>
                        <span>Photo File (in photos/)</span>
                        <input
                          type="text"
                          placeholder="president.jpg"
                          value={pos.photoFile ?? ''}
                          onChange={(e) => updatePos({ photoFile: e.target.value || undefined })}
                        />
                      </label>
                      <label className="span-2">
                        <span>Responsibilities (comma-separated)</span>
                        <CommaListInput
                          placeholder="registrations, uniforms"
                          value={pos.responsibilities}
                          onChange={(list) => updatePos({ responsibilities: list })}
                        />
                      </label>
                      <label className="span-2">
                        <span>Notes</span>
                        <input
                          type="text"
                          value={pos.notes ?? ''}
                          onChange={(e) => updatePos({ notes: e.target.value || undefined })}
                        />
                      </label>
                    </div>
                        <div className="item-actions">
                          <span className="readonly-id" title={pos.id}>
                            ID: {pos.id}
                          </span>
                          <button
                            type="button"
                            className="danger small"
                            onClick={() => {
                              updateDraft((p) => ({
                                ...p,
                                keyPositions: p.keyPositions.filter((_, i) => i !== idx),
                              }));
                              if (expandedItemKey === itemKey) {
                                setExpandedItemKey(null);
                              }
                            }}
                          >
                            Remove
                          </button>
                        </div>
                  </CollapsibleCard>
                );
              })}
            </div>
          )}

          {tab === 'ageGroups' && (
            <div className="form-section" onDragOver={(e) => e.preventDefault()}>
              <div className="section-bar">
                <div>
                  <h2>Age Groups</h2>
                  <p className="field-hint">Drag rows (⋮⋮) to change display order.</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const newId = generateId();
                    updateDraft((p) => ({
                      ...p,
                      ageGroups: [
                        ...p.ageGroups,
                        {
                          id: newId,
                          label: '',
                          sortOrder: p.ageGroups.length + 1,
                          priority: p.ageGroups.length + 1,
                        },
                      ],
                    }));
                    setExpandedItemKey(`ageGroups:${newId}`);
                  }}
                >
                  + Add Age Group
                </button>
              </div>
              {draft.ageGroups
                .slice()
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map((ag) => {
                const idx = draft.ageGroups.findIndex((item) => item.id === ag.id);
                const updateAg = (patch: Partial<AgeGroup>) =>
                  updateDraft((p) => ({
                    ...p,
                    ageGroups: p.ageGroups.map((item, i) =>
                      i === idx ? { ...item, ...patch } : item,
                    ),
                  }));
                const itemKey = `ageGroups:${ag.id}`;
                const isExpanded = expandedItemKey === itemKey;
                const hasError = Boolean(fieldError(`ageGroups[${idx}].label`));
                const moveAgeGroup = (fromId: string, toId: string) => {
                  if (fromId === toId) return;
                  updateDraft((p) => {
                    const ordered = p.ageGroups
                      .slice()
                      .sort((a, b) => a.sortOrder - b.sortOrder);
                    const fromPos = ordered.findIndex((a) => a.id === fromId);
                    const toPos = ordered.findIndex((a) => a.id === toId);
                    if (fromPos === -1 || toPos === -1) return p;
                    const [moved] = ordered.splice(fromPos, 1);
                    ordered.splice(toPos, 0, moved);
                    const renumbered = ordered.map((item, i) => ({
                      ...item,
                      sortOrder: i + 1,
                    }));
                    return { ...p, ageGroups: renumbered };
                  });
                };
                return (
                  <div
                    key={ag.id}
                    draggable
                    onDragStart={() => setDraggedAgeGroupIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDragEnter={() => {
                      if (draggedAgeGroupIdx !== null && draggedAgeGroupIdx !== idx) {
                        const fromItem = draft.ageGroups[draggedAgeGroupIdx];
                        if (fromItem && fromItem.id !== ag.id) {
                          moveAgeGroup(fromItem.id, ag.id);
                          setDraggedAgeGroupIdx(idx);
                        }
                      }
                    }}
                    onDrop={() => setDraggedAgeGroupIdx(null)}
                    onDragEnd={() => setDraggedAgeGroupIdx(null)}
                    className={`draggable-row${draggedAgeGroupIdx === idx ? ' dragging' : ''}`}
                  >
                  <CollapsibleCard
                    title={`⋮⋮ ${ag.label || '(Untitled age group)'}`}
                    subtitle={`Priority ${ag.priority}`}
                    isExpanded={isExpanded}
                    hasError={hasError}
                    errorLabel={
                      fieldError(`ageGroups[${idx}].label`)?.toLowerCase().includes('duplicate')
                        ? 'Duplicate'
                        : 'Incomplete'
                    }
                    onToggle={() => setExpandedItemKey(isExpanded ? null : itemKey)}
                  >
                    <div className="form-grid">
                      <label className={fieldError(`ageGroups[${idx}].label`) ? 'has-error' : ''}>
                        <span>Label *</span>
                        <input
                          type="text"
                          placeholder="e.g. U9F"
                          value={ag.label}
                          onChange={(e) => updateAg({ label: e.target.value })}
                        />
                        {fieldError(`ageGroups[${idx}].label`) && (
                          <span className="field-error">
                            {fieldError(`ageGroups[${idx}].label`)?.toLowerCase().includes('duplicate')
                              ? 'Duplicate label'
                              : 'Required'}
                          </span>
                        )}
                      </label>
                      <label>
                        <span>Priority</span>
                        <input
                          type="number"
                          value={ag.priority}
                          onChange={(e) => updateAg({ priority: Number(e.target.value) })}
                        />
                      </label>
                    </div>
                    <div className="item-actions">
                      <span className="readonly-id" title={ag.id}>
                        ID: {ag.id}
                      </span>
                      <button
                        type="button"
                        className="danger small"
                        onClick={() => handleCascadeRemove('ageGroups', ag.id)}
                      >
                        Remove
                      </button>
                    </div>
                  </CollapsibleCard>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'sites' && (
            <div className="form-section">
              <div className="section-bar">
                <h2>Sites / Resources</h2>
                <button
                  type="button"
                  onClick={() => {
                    const newId = generateId();
                    updateDraft((p) => ({
                      ...p,
                      sites: [
                        ...p.sites,
                        {
                          id: newId,
                          name: '',
                        },
                      ],
                    }));
                    setExpandedItemKey(`sites:${newId}`);
                  }}
                >
                  + Add Site
                </button>
              </div>
              {draft.sites.map((site, idx) => {
                const updateSite = (patch: Partial<Site>) =>
                  updateDraft((p) => ({
                    ...p,
                    sites: p.sites.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
                  }));
                const itemKey = `sites:${site.id}`;
                const isExpanded = expandedItemKey === itemKey;
                const hasError = Boolean(fieldError(`sites[${idx}].name`));
                return (
                  <CollapsibleCard
                    key={idx}
                    title={site.name || '(Untitled site)'}
                    subtitle={site.description || undefined}
                    isExpanded={isExpanded}
                    hasError={hasError}
                    errorLabel={
                      fieldError(`sites[${idx}].name`)?.toLowerCase().includes('duplicate')
                        ? 'Duplicate'
                        : 'Incomplete'
                    }
                    onToggle={() => setExpandedItemKey(isExpanded ? null : itemKey)}
                  >
                    <div className="form-grid">
                      <label className={fieldError(`sites[${idx}].name`) ? 'has-error' : ''}>
                        <span>Name *</span>
                        <input
                          type="text"
                          placeholder="e.g. Long Jump Pit 1"
                          value={site.name}
                          onChange={(e) => updateSite({ name: e.target.value })}
                        />
                        {fieldError(`sites[${idx}].name`) && (
                          <span className="field-error">
                            {fieldError(`sites[${idx}].name`)?.toLowerCase().includes('duplicate')
                              ? 'Duplicate name'
                              : 'Required'}
                          </span>
                        )}
                      </label>
                      <label>
                        <span>Description (optional)</span>
                        <input
                          type="text"
                          placeholder="e.g. Near canteen, safety cage"
                          value={site.description ?? ''}
                          onChange={(e) =>
                            updateSite({ description: e.target.value || undefined })
                          }
                        />
                      </label>
                    </div>
                    <div className="item-actions">
                      <span className="readonly-id" title={site.id}>
                        ID: {site.id}
                      </span>
                      <button
                        type="button"
                        className="danger small"
                        onClick={() => handleCascadeRemove('sites', site.id)}
                      >
                        Remove
                      </button>
                    </div>
                  </CollapsibleCard>
                );
              })}
            </div>
          )}

          {tab === 'eventCategories' && (
            <div className="form-section" onDragOver={(e) => e.preventDefault()}>
              <div className="section-bar">
                <div>
                  <h2>Event Categories</h2>
                  <p className="field-hint">Drag rows (⋮⋮) to change display order.</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const newId = generateId();
                    updateDraft((p) => ({
                      ...p,
                      eventCategories: [
                        ...p.eventCategories,
                        {
                          id: newId,
                          name: '',
                          abbreviation: '',
                          sortOrder: p.eventCategories.length + 1,
                          priority: 1,
                          siteIds: [],
                        },
                      ],
                    }));
                    setExpandedItemKey(`eventCategories:${newId}`);
                  }}
                >
                  + Add Category
                </button>
              </div>
              {draft.eventCategories
                .slice()
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map((cat) => {
                const idx = draft.eventCategories.findIndex((item) => item.id === cat.id);
                const updateCat = (patch: Partial<EventCategory>) =>
                  updateDraft((p) => ({
                    ...p,
                    eventCategories: p.eventCategories.map((item, i) =>
                      i === idx ? { ...item, ...patch } : item,
                    ),
                  }));
                const itemKey = `eventCategories:${cat.id}`;
                const isExpanded = expandedItemKey === itemKey;
                const hasError = Boolean(
                  fieldError(`eventCategories[${idx}].name`) ||
                    fieldError(`eventCategories[${idx}].abbreviation`),
                );
                const moveCategory = (fromId: string, toId: string) => {
                  if (fromId === toId) return;
                  updateDraft((p) => {
                    const ordered = p.eventCategories
                      .slice()
                      .sort((a, b) => a.sortOrder - b.sortOrder);
                    const fromPos = ordered.findIndex((c) => c.id === fromId);
                    const toPos = ordered.findIndex((c) => c.id === toId);
                    if (fromPos === -1 || toPos === -1) return p;
                    const [moved] = ordered.splice(fromPos, 1);
                    ordered.splice(toPos, 0, moved);
                    const renumbered = ordered.map((item, i) => ({
                      ...item,
                      sortOrder: i + 1,
                    }));
                    return { ...p, eventCategories: renumbered };
                  });
                };
                return (
                  <div
                    key={cat.id}
                    draggable
                    onDragStart={() => setDraggedCategoryIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDragEnter={() => {
                      if (draggedCategoryIdx !== null && draggedCategoryIdx !== idx) {
                        const fromItem = draft.eventCategories[draggedCategoryIdx];
                        if (fromItem && fromItem.id !== cat.id) {
                          moveCategory(fromItem.id, cat.id);
                          setDraggedCategoryIdx(idx);
                        }
                      }
                    }}
                    onDrop={() => setDraggedCategoryIdx(null)}
                    onDragEnd={() => setDraggedCategoryIdx(null)}
                    className={`draggable-row${draggedCategoryIdx === idx ? ' dragging' : ''}`}
                  >
                  <CollapsibleCard
                    title={`⋮⋮ ${
                      cat.name
                        ? cat.abbreviation
                          ? `${cat.name} (${cat.abbreviation})`
                          : cat.name
                        : '(Untitled category)'
                    }`}
                    subtitle={`Priority ${cat.priority}${cat.agePriorityDirection === 'reverse' ? ' (reverse age)' : ''} · ${cat.siteIds.length} site(s)`}
                    isExpanded={isExpanded}
                    hasError={hasError}
                    errorLabel={
                      fieldError(`eventCategories[${idx}].name`)?.toLowerCase().includes('duplicate')
                        ? 'Duplicate'
                        : 'Incomplete'
                    }
                    onToggle={() => setExpandedItemKey(isExpanded ? null : itemKey)}
                  >
                    <div className="form-grid">
                      <label className={fieldError(`eventCategories[${idx}].name`) ? 'has-error' : ''}>
                        <span>Name *</span>
                        <input
                          type="text"
                          placeholder="e.g. Discus"
                          value={cat.name}
                          onChange={(e) => updateCat({ name: e.target.value })}
                        />
                        {fieldError(`eventCategories[${idx}].name`) && (
                          <span className="field-error">
                            {fieldError(`eventCategories[${idx}].name`)?.toLowerCase().includes('duplicate')
                              ? 'Duplicate name'
                              : 'Required'}
                          </span>
                        )}
                      </label>
                      <label className={fieldError(`eventCategories[${idx}].abbreviation`) ? 'has-error' : ''}>
                        <span>Abbreviation *</span>
                        <input
                          type="text"
                          placeholder="e.g. D"
                          value={cat.abbreviation}
                          onChange={(e) => updateCat({ abbreviation: e.target.value })}
                        />
                        {fieldError(`eventCategories[${idx}].abbreviation`) && (
                          <span className="field-error">Required</span>
                        )}
                      </label>
                      <label>
                        <span>Priority</span>
                        <input
                          type="number"
                          value={cat.priority}
                          onChange={(e) => updateCat({ priority: Number(e.target.value) })}
                        />
                      </label>
                      <label>
                        <span>Age Order</span>
                        <select
                          value={cat.agePriorityDirection ?? 'normal'}
                          onChange={(e) =>
                            updateCat({
                              agePriorityDirection:
                                e.target.value === 'reverse' ? 'reverse' : undefined,
                            })
                          }
                        >
                          <option value="normal">Normal (youngest first)</option>
                          <option value="reverse">Reverse (oldest first)</option>
                        </select>
                      </label>
                      <div className="checklist span-2">
                        <span className="pane-label">Allowed Sites</span>
                        <div className="checklist-grid">
                          {draft.sites.map((site) => {
                            const checked = cat.siteIds.includes(site.id);
                            return (
                              <label key={site.id} className="checkbox-row">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    const nextIds = e.target.checked
                                      ? [...cat.siteIds, site.id]
                                      : cat.siteIds.filter((id) => id !== site.id);
                                    updateCat({ siteIds: nextIds });
                                  }}
                                />
                                <span>{site.name || '(Untitled site)'}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                    <div className="item-actions">
                      <span className="readonly-id" title={cat.id}>
                        ID: {cat.id}
                      </span>
                      <button
                        type="button"
                        className="danger small"
                        onClick={() => handleCascadeRemove('eventCategories', cat.id)}
                      >
                        Remove
                      </button>
                    </div>
                  </CollapsibleCard>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'events' && (
            <div className="form-section">
              <div className="section-bar">
                <h2>Events (Age-Specific)</h2>
                <button
                  type="button"
                  onClick={() => {
                    const newId = generateId();
                    updateDraft((p) => ({
                      ...p,
                      events: [
                        ...p.events,
                        {
                          id: newId,
                          eventCategoryId: p.eventCategories[0]?.id ?? '',
                          ageGroupId: p.ageGroups[0]?.id ?? '',
                          estimatedMinutes: 15,
                          isEndurance: false,
                        },
                      ],
                    }));
                    setExpandedItemKey(`events:${newId}`);
                  }}
                >
                  + Add Event
                </button>
              </div>
              {draft.events.map((ev, idx) => {
                const updateEv = (patch: Partial<EventDefinition>) =>
                  updateDraft((p) => ({
                    ...p,
                    events: p.events.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
                  }));
                const agLabel =
                  draft.ageGroups.find((a) => a.id === ev.ageGroupId)?.label ?? ev.ageGroupId;
                const catName =
                  draft.eventCategories.find((c) => c.id === ev.eventCategoryId)?.name ??
                  ev.eventCategoryId;
                const itemKey = `events:${ev.id}`;
                const isExpanded = expandedItemKey === itemKey;
                return (
                  <CollapsibleCard
                    key={idx}
                    title={`${agLabel || '?'} — ${catName || '?'}`}
                    subtitle={`${ev.estimatedMinutes} min${ev.isEndurance ? ' · endurance' : ''}`}
                    isExpanded={isExpanded}
                    onToggle={() => setExpandedItemKey(isExpanded ? null : itemKey)}
                  >
                    <div className="form-grid">
                      <label>
                        <span>Event Category</span>
                        <select
                          value={ev.eventCategoryId}
                          onChange={(e) => updateEv({ eventCategoryId: e.target.value })}
                        >
                          {draft.eventCategories.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name} ({cat.abbreviation})
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>Age Group</span>
                        <select
                          value={ev.ageGroupId}
                          onChange={(e) => updateEv({ ageGroupId: e.target.value })}
                        >
                          {draft.ageGroups.map((ag) => (
                            <option key={ag.id} value={ag.id}>
                              {ag.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>Est. Minutes</span>
                        <input
                          type="number"
                          min={1}
                          value={ev.estimatedMinutes}
                          onChange={(e) => updateEv({ estimatedMinutes: Number(e.target.value) })}
                        />
                      </label>
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={ev.isEndurance}
                          onChange={(e) => updateEv({ isEndurance: e.target.checked })}
                        />
                        <span>Endurance event (applies cooldown)</span>
                      </label>
                      <div className="checklist span-2">
                        <span className="pane-label">
                          Allowed Sites Override (optional — defaults to category sites)
                        </span>
                        <div className="checklist-grid">
                          {(() => {
                            const cat = draft.eventCategories.find(
                              (c) => c.id === ev.eventCategoryId,
                            );
                            const candidateSites = draft.sites.filter((s) =>
                              cat ? cat.siteIds.includes(s.id) : true,
                            );
                            if (candidateSites.length === 0) {
                              return (
                                <span className="field-hint">
                                  No sites assigned to this category yet.
                                </span>
                              );
                            }
                            return candidateSites.map((site) => {
                              const current = ev.siteIds ?? [];
                              const checked = current.includes(site.id);
                              return (
                                <label key={site.id} className="checkbox-row">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) => {
                                      const nextIds = e.target.checked
                                        ? [...current, site.id]
                                        : current.filter((id) => id !== site.id);
                                      updateEv({
                                        siteIds: nextIds.length > 0 ? nextIds : undefined,
                                      });
                                    }}
                                  />
                                  <span>{site.name || '(Untitled site)'}</span>
                                </label>
                              );
                            });
                          })()}
                        </div>
                      </div>
                      <label className="span-2">
                        <span>Technical Notes (optional)</span>
                        <input
                          type="text"
                          placeholder="e.g. 500g discus, 0.5m x 1m mat"
                          value={ev.technicalNotes ?? ''}
                          onChange={(e) =>
                            updateEv({ technicalNotes: e.target.value || undefined })
                          }
                        />
                      </label>
                    </div>
                    <div className="item-actions">
                      <span className="readonly-id" title={ev.id}>
                        ID: {ev.id}
                      </span>
                      <button
                        type="button"
                        className="danger small"
                        onClick={() => handleCascadeRemove('events', ev.id)}
                      >
                        Remove
                      </button>
                    </div>
                  </CollapsibleCard>
                );
              })}
            </div>
          )}

          {tab === 'programmes' && (
            <div className="form-section">
              <div className="section-bar">
                <h2>Programmes</h2>
                <button
                  type="button"
                  onClick={() => {
                    const newId = generateId();
                    updateDraft((p) => ({
                      ...p,
                      programmes: [
                        ...p.programmes,
                        {
                          id: newId,
                          name: '',
                          eventIds: [],
                        },
                      ],
                    }));
                    setExpandedItemKey(`programmes:${newId}`);
                  }}
                >
                  + Add Programme
                </button>
              </div>
              {draft.programmes.map((prog, idx) => {
                const updateProg = (patch: Partial<Programme>) =>
                  updateDraft((p) => ({
                    ...p,
                    programmes: p.programmes.map((item, i) =>
                      i === idx ? { ...item, ...patch } : item,
                    ),
                  }));
                const itemKey = `programmes:${prog.id}`;
                const isExpanded = expandedItemKey === itemKey;
                const hasError = Boolean(fieldError(`programmes[${idx}].name`));
                return (
                  <CollapsibleCard
                    key={idx}
                    title={prog.name || '(Untitled programme)'}
                    subtitle={`${prog.eventIds.length} event(s)`}
                    isExpanded={isExpanded}
                    hasError={hasError}
                    errorLabel={
                      fieldError(`programmes[${idx}].name`)?.toLowerCase().includes('duplicate')
                        ? 'Duplicate'
                        : 'Incomplete'
                    }
                    onToggle={() => setExpandedItemKey(isExpanded ? null : itemKey)}
                  >
                    <div className="form-grid">
                      <label className={fieldError(`programmes[${idx}].name`) ? 'has-error' : ''}>
                        <span>Name *</span>
                        <input
                          type="text"
                          placeholder="e.g. Programme 1"
                          value={prog.name}
                          onChange={(e) => updateProg({ name: e.target.value })}
                        />
                        {fieldError(`programmes[${idx}].name`) && (
                          <span className="field-error">
                            {fieldError(`programmes[${idx}].name`)?.toLowerCase().includes('duplicate')
                              ? 'Duplicate name'
                              : 'Required'}
                          </span>
                        )}
                      </label>
                    </div>
                    <div className="checklist">
                      <span className="pane-label">Included Events</span>
                      <div className="checklist-grid">
                        {draft.events.map((ev) => {
                          const cat = draft.eventCategories.find((c) => c.id === ev.eventCategoryId);
                          const ag = draft.ageGroups.find((a) => a.id === ev.ageGroupId);
                          const checked = prog.eventIds.includes(ev.id);
                          return (
                            <label key={ev.id} className="checkbox-row">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const nextIds = e.target.checked
                                    ? [...prog.eventIds, ev.id]
                                    : prog.eventIds.filter((id) => id !== ev.id);
                                  updateProg({ eventIds: nextIds });
                                }}
                              />
                              <span>
                                {ag?.label ?? ev.ageGroupId} — {cat?.name ?? ev.eventCategoryId}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                    <div className="item-actions">
                      <span className="readonly-id" title={prog.id}>
                        ID: {prog.id}
                      </span>
                      <button
                        type="button"
                        className="danger small"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            programmes: p.programmes.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        Remove
                      </button>
                    </div>
                  </CollapsibleCard>
                );
              })}
            </div>
          )}

          {tab === 'rules' && (
            <div className="form-card">
              <h2>Scheduling Rules</h2>
              <div className="form-grid">
                <label>
                  <span>1st → 2nd Call Timer (seconds)</span>
                  <input
                    type="number"
                    min={1}
                    value={draft.schedulingRules.firstToSecondCallSeconds}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        schedulingRules: {
                          ...p.schedulingRules,
                          firstToSecondCallSeconds: Number(e.target.value),
                        },
                      }))
                    }
                  />
                </label>
                <label>
                  <span>Escalation Threshold (seconds)</span>
                  <input
                    type="number"
                    min={0}
                    value={draft.schedulingRules.secondCallEscalationSeconds ?? ''}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        schedulingRules: {
                          ...p.schedulingRules,
                          secondCallEscalationSeconds:
                            e.target.value === '' ? undefined : Number(e.target.value),
                        },
                      }))
                    }
                  />
                </label>
                <label>
                  <span>Default Endurance Cooldown (minutes)</span>
                  <input
                    type="number"
                    min={0}
                    value={draft.schedulingRules.defaultEnduranceCooldownMinutes}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        schedulingRules: {
                          ...p.schedulingRules,
                          defaultEnduranceCooldownMinutes: Number(e.target.value),
                        },
                      }))
                    }
                  />
                </label>
                <label>
                  <span>Age Priority Weight</span>
                  <input
                    type="number"
                    value={draft.schedulingRules.agePriorityWeight}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        schedulingRules: {
                          ...p.schedulingRules,
                          agePriorityWeight: Number(e.target.value),
                        },
                      }))
                    }
                  />
                </label>
                <label>
                  <span>Duration Weight</span>
                  <input
                    type="number"
                    value={draft.schedulingRules.durationWeight}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        schedulingRules: {
                          ...p.schedulingRules,
                          durationWeight: Number(e.target.value),
                        },
                      }))
                    }
                  />
                </label>
              </div>
            </div>
          )}

          {tab === 'json' && (
            <>
              <label htmlFor="config-json-editor" className="pane-label">
                config.json {isDirty ? '(unsaved changes)' : '(saved)'}
              </label>
              <textarea
                id="config-json-editor"
                className="json-editor"
                value={jsonText}
                onChange={(e) => {
                  setJsonText(e.target.value);
                  setStatusMessage(null);
                }}
                spellCheck={false}
              />
            </>
          )}
        </div>

        <aside className="validation-pane">
          <div className="pane-label">
            Saved Config{' '}
            <span className={savedValidation.valid ? 'badge ok' : 'badge err'}>
              {savedValidation.valid ? 'Valid' : `${savedValidation.issues.length} issue(s)`}
            </span>
          </div>

          {!validation.valid && isDirty && (() => {
            const firstPath = validation.issues[0]?.path ?? '';
            const sectionLabels: Record<string, string> = {
              club: 'Club',
              keyPositions: 'Key Positions',
              ageGroups: 'Age Groups',
              sites: 'Sites',
              eventCategories: 'Categories',
              events: 'Events',
              programmes: 'Programmes',
              schedulingRules: 'Rules',
            };
            const sectionKey = firstPath.split(/[.[]/)[0] ?? '';
            const sectionName = sectionLabels[sectionKey] ?? 'changes';
            return (
              <div className="field-hint">
                Unsaved {sectionName} have missing or invalid fields (highlighted in red). Fix them to enable Save.
              </div>
            );
          })()}

          {savedValidation.valid ? (
            <div className="summary-card">
              <h2>{config.club.name}</h2>
              <dl>
                <div>
                  <dt>Short code</dt>
                  <dd>{config.club.shortCode}</dd>
                </div>
                <div>
                  <dt>Key positions</dt>
                  <dd>{config.keyPositions.length}</dd>
                </div>
                <div>
                  <dt>Age groups</dt>
                  <dd>{config.ageGroups.length}</dd>
                </div>
                <div>
                  <dt>Sites</dt>
                  <dd>{config.sites.length}</dd>
                </div>
                <div>
                  <dt>Event categories</dt>
                  <dd>{config.eventCategories.length}</dd>
                </div>
                <div>
                  <dt>Events</dt>
                  <dd>{config.events.length}</dd>
                </div>
                <div>
                  <dt>Programmes</dt>
                  <dd>{config.programmes.length}</dd>
                </div>
              </dl>
            </div>
          ) : (
            <ul className="issue-list">
              {savedValidation.issues.map((issue, idx) => (
                <li key={`${issue.path}-${idx}`}>
                  <code>{issue.path}</code>: {issue.message}
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>

      {pendingDelete && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cascade-delete-title"
        >
          <div className="modal-card">
            <h2 id="cascade-delete-title">Remove {pendingDelete.targetLabel}?</h2>
            <p className="muted">
              This item is used by the following items:
            </p>
            <ul className="modal-list">
              {pendingDelete.dependentDescriptions.map((desc, i) => (
                <li key={i}>{desc}</li>
              ))}
            </ul>
            <p>Do you want to remove all of these items?</p>
            <div className="modal-actions">
              <button type="button" onClick={() => setPendingDelete(null)}>
                Cancel
              </button>
              <button type="button" className="danger-solid" onClick={confirmPendingDelete}>
                Remove All
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
