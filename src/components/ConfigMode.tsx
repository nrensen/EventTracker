import { useMemo, useRef, useState } from 'react';
import type {
  AgeGroup,
  ClubConfig,
  ClubRole,
  EventType,
  AgeEvent,
  Person,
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
import { SitePriorityList } from './SitePriorityList';

type ConfigTab =
  | 'club'
  | 'people'
  | 'roles'
  | 'eventRoles'
  | 'ageGroups'
  | 'sites'
  | 'events'
  | 'ageEvents'
  | 'programmes'
  | 'rules'
  | 'json';

const TABS: { id: ConfigTab; label: string }[] = [
  { id: 'club', label: 'Club' },
  { id: 'people', label: 'People' },
  { id: 'roles', label: 'Club Roles' },
  { id: 'eventRoles', label: 'Venue Roles' },
  { id: 'sites', label: 'Sites' },
  { id: 'ageGroups', label: 'Age Groups' },
  { id: 'events', label: 'Events' },
  { id: 'ageEvents', label: 'Age Events' },
  { id: 'programmes', label: 'Programmes' },
  { id: 'rules', label: 'Scheduling' },
  { id: 'json', label: 'JSON' },
];

interface ConfigModeProps {
  config: ClubConfig;
  activeFolderName?: string;
  photoUrls?: Record<string, string>;
  onOpenFolder: () => Promise<OpenedClubFolder>;
  onDraftChange?: (draft: ClubConfig) => void;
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
  const [text, setText] = useState('');
  const items = value ?? [];

  function addItem() {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (!items.includes(trimmed)) {
      onChange([...items, trimmed]);
    }
    setText('');
  }

  function removeItem(idx: number) {
    const next = items.filter((_, i) => i !== idx);
    onChange(next.length ? next : undefined);
  }

  return (
    <div className="chip-input-wrap">
      {items.length > 0 && (
        <div className="chip-list">
          {items.map((item, idx) => (
            <span key={`${item}-${idx}`} className="chip">
              {item}
              <button
                type="button"
                className="chip-remove"
                aria-label={`Remove ${item}`}
                onClick={() => removeItem(idx)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="chip-add-row">
        <input
          type="text"
          placeholder={placeholder}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addItem();
            }
          }}
        />
        <button type="button" className="small" onClick={addItem} disabled={!text.trim()}>
          Add
        </button>
      </div>
    </div>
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
  photoUrls = {},
  onOpenFolder,
  onDraftChange,
  onSave,
  onReset,
}: ConfigModeProps) {
  const [tab, setTab] = useState<ConfigTab>('club');
  const [draft, setDraft] = useState<ClubConfig>(config);
  const [jsonText, setJsonText] = useState(() => JSON.stringify(config, null, 2));
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [expandedItemKey, setExpandedItemKey] = useState<string | null>(null);
  const [draggedAgeGroupIdx, setDraggedAgeGroupIdx] = useState<number | null>(null);
  const [dragOverAgeGroupId, setDragOverAgeGroupId] = useState<string | null>(null);
  const [draggedCategoryIdx, setDraggedCategoryIdx] = useState<number | null>(null);
  const [dragOverCategoryId, setDragOverCategoryId] = useState<string | null>(null);
  const [draggedItem, setDraggedItem] = useState<{ section: string; id: string } | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [duplicateSourceEvent, setDuplicateSourceEvent] = useState<AgeEvent | null>(null);
  const [duplicateTargetAgIds, setDuplicateTargetAgIds] = useState<string[]>([]);
  const [eventGroupBy, setEventGroupBy] = useState<'category' | 'ageGroup'>('category');
  const [expandedEventGroups, setExpandedEventGroups] = useState<Record<string, boolean>>({});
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
      onDraftChange?.(next);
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
    const filename = `${(draft.club.code || 'club').toLowerCase()}-config.json`;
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

  function moveById<T extends { id: string }>(list: T[], fromId: string, toId: string): T[] {
    if (fromId === toId) return list;
    const fromIdx = list.findIndex((item) => item.id === fromId);
    const toIdx = list.findIndex((item) => item.id === toId);
    if (fromIdx === -1 || toIdx === -1) return list;
    const next = list.slice();
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    return next;
  }

  function handleRevert() {
    setDraft(config);
    setJsonText(JSON.stringify(config, null, 2));
    onDraftChange?.(config);
    setStatusMessage('Reverted unsaved changes.');
  }

  function handleReset() {
    setShowResetConfirm(true);
  }

  function confirmReset() {
    onReset();
    setDraft(SAMPLE_CONFIG);
    setJsonText(JSON.stringify(SAMPLE_CONFIG, null, 2));
    setStatusMessage('Reset to sample config.');
    setShowResetConfirm(false);
  }

  function fieldError(path: string): string | undefined {
    return validation.issues.find((issue) => issue.path === path)?.message;
  }

  function isItemDirty<T extends { id: string }>(savedList: T[] | undefined, item: T): boolean {
    const saved = (savedList ?? []).find((s) => s.id === item.id);
    if (!saved) return true;
    return JSON.stringify(saved) !== JSON.stringify(item);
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
          <button
            type="button"
            disabled={!isDirty}
            onClick={handleRevert}
          >
            Revert
          </button>
          <button
            type="button"
            disabled={!validation.valid || !isDirty}
            onClick={handleSave}
          >
            Save Config
          </button>
        </div>
      </header>

      <div className="config-tabs" role="tablist" aria-label="Config sections">
        {TABS.map((t) => {
          const isTabDirty =
            t.id !== 'json' &&
            JSON.stringify(draft[t.id as keyof ClubConfig]) !==
              JSON.stringify(config[t.id as keyof ClubConfig]);
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={tab === t.id ? 'active' : ''}
              onClick={() => handleTabChange(t.id)}
              title={isTabDirty ? `${t.label} (unsaved changes)` : t.label}
            >
              {t.label}
              {isTabDirty ? ' ●' : ''}
            </button>
          );
        })}
      </div>

      {statusMessage && <div className="status-banner">{statusMessage}</div>}

      <div className="config-layout">
        <div className="editor-pane">
          {tab === 'club' && (
            <div className="form-section">
              <div className="section-bar">
                <p className="field-hint">Club details and app defaults.</p>
              </div>
              <div
                className={`form-card${
                  JSON.stringify(draft.club) !== JSON.stringify(config.club) ? ' card-dirty' : ''
                }`}
              >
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
                    value={draft.club.code}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        club: { ...p.club, code: e.target.value },
                      }))
                    }
                  />
                </label>
                <label className="span-2">
                  <span>Logo File (optional, in club folder)</span>
                  <input
                    type="text"
                    placeholder="e.g. logo.png"
                    value={draft.club.logoFile ?? ''}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        club: { ...p.club, logoFile: e.target.value || undefined },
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
                      <label className="checkbox-row span-2">
                        <input
                          type="checkbox"
                          checked={Boolean(draft.club.theme?.wrapCellLabels)}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              club: {
                                ...p.club,
                                theme: {
                                  ...p.club.theme,
                                  wrapCellLabels: e.target.checked || undefined,
                                },
                              },
                            }))
                          }
                        />
                        <span>Wrap grid cell labels at spaces (e.g. &quot;200 P&quot; on 2 lines)</span>
                      </label>
              </div>
              </div>
            </div>
          )}

          {tab === 'people' && (
            <div className="form-section" onDragOver={(e) => e.preventDefault()}>
              <div className="section-bar">
                <p className="field-hint">
                  Central directory of club volunteers &amp; officials. Drag rows (⋮⋮) to reorder.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const newId = generateId();
                    updateDraft((p) => ({
                      ...p,
                      people: [...(p.people ?? []), { id: newId, name: '' }],
                    }));
                    setExpandedItemKey(`people:${newId}`);
                  }}
                >
                  + Add Person
                </button>
              </div>
              {(draft.people ?? []).map((person, idx) => {
                const updatePerson = (patch: Partial<Person>) =>
                  updateDraft((p) => ({
                    ...p,
                    people: (p.people ?? []).map((item, i) =>
                      i === idx ? { ...item, ...patch } : item,
                    ),
                  }));
                const itemKey = `people:${person.id}`;
                const isExpanded = expandedItemKey === itemKey;
                const hasError = Boolean(fieldError(`people[${idx}].name`));
                return (
                  <div
                    key={person.id}
                    onDragOver={(e) => e.preventDefault()}
                    onDragEnter={() => {
                      if (draggedItem?.section === 'people' && draggedItem.id !== person.id) {
                        updateDraft((p) => ({
                          ...p,
                          people: moveById(p.people ?? [], draggedItem.id, person.id),
                        }));
                      }
                    }}
                    onDrop={() => setDraggedItem(null)}
                    className={
                      draggedItem?.section === 'people' && draggedItem.id === person.id
                        ? 'dragging'
                        : ''
                    }
                  >
                    <CollapsibleCard
                      title={`⋮⋮ ${person.name || '(Unnamed person)'}`}
                      isExpanded={isExpanded}
                      isDirty={isItemDirty(config.people, person)}
                      hasError={hasError}
                      headerDraggable
                      onHeaderDragStart={() => setDraggedItem({ section: 'people', id: person.id })}
                      onHeaderDragEnd={() => setDraggedItem(null)}
                      onToggle={() => setExpandedItemKey(isExpanded ? null : itemKey)}
                    >
                      <div className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
                        <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-end' }}>
                          {person.photoFile && photoUrls[person.photoFile] ? (
                            <img
                              src={photoUrls[person.photoFile]}
                              alt={person.name}
                              className="role-photo-preview"
                              style={{ marginTop: 0, width: '128px', height: '128px', flexShrink: 0 }}
                            />
                          ) : (
                            <div
                              className="role-dir-photo placeholder"
                              style={{ width: '128px', height: '128px', flexShrink: 0 }}
                            >
                              {(person.name || '?').slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                            <label className={fieldError(`people[${idx}].name`) ? 'has-error' : ''}>
                              <span>Name *</span>
                              <input
                                type="text"
                                placeholder="e.g. Alex Taylor"
                                value={person.name}
                                onChange={(e) => updatePerson({ name: e.target.value })}
                              />
                              {fieldError(`people[${idx}].name`) && (
                                <span className="field-error">Required</span>
                              )}
                            </label>
                            <label>
                              <span>Photo File (in photos/)</span>
                              <input
                                type="text"
                                placeholder="e.g. alex.jpg"
                                value={person.photoFile ?? ''}
                                onChange={(e) =>
                                  updatePerson({ photoFile: e.target.value || undefined })
                                }
                              />
                            </label>
                          </div>
                        </div>
                        <label>
                          <span>Notes (optional)</span>
                          <input
                            type="text"
                            placeholder="e.g. Usually near the announcer tent"
                            value={person.notes ?? ''}
                            onChange={(e) => updatePerson({ notes: e.target.value || undefined })}
                          />
                        </label>
                        {(() => {
                          const assignedClubRoles = draft.roles.filter(
                            (r) => r.personId === person.id,
                          );
                          const assignedSiteRoles = draft.sites.flatMap((s) =>
                            (s.keyOfficials ?? [])
                              .filter((ko) => ko.personIds?.includes(person.id))
                              .map((ko) => `${s.name} — ${ko.role}`),
                          );
                          if (assignedClubRoles.length === 0 && assignedSiteRoles.length === 0) {
                            return null;
                          }
                          return (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                              {assignedClubRoles.length > 0 && (
                                <div>
                                  <span className="field-hint" style={{ display: 'block', marginBottom: '0.2rem' }}>
                                    Club Roles
                                  </span>
                                  <div className="chip-list">
                                    {assignedClubRoles.map((r) => (
                                      <span key={r.id} className="chip">
                                        {r.title}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}
                              {assignedSiteRoles.length > 0 && (
                                <div>
                                  <span className="field-hint" style={{ display: 'block', marginBottom: '0.2rem' }}>
                                    Site KO Roles
                                  </span>
                                  <div className="chip-list">
                                    {assignedSiteRoles.map((label, i) => (
                                      <span key={i} className="chip">
                                        {label}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                      <div className="item-actions">
                        <span className="readonly-id" title={person.id}>
                          ID: {person.id}
                        </span>
                        <button
                          type="button"
                          className="danger small"
                          onClick={() => {
                            updateDraft((p) => ({
                              ...p,
                              people: (p.people ?? []).filter((_, i) => i !== idx),
                              roles: p.roles.map((r) =>
                                r.personId === person.id ? { ...r, personId: undefined } : r,
                              ),
                              sites: p.sites.map((s) => ({
                                ...s,
                                keyOfficials: s.keyOfficials?.map((ko) => ({
                                  ...ko,
                                  personIds: ko.personIds?.filter((pid) => pid !== person.id),
                                })),
                              })),
                            }));
                            if (expandedItemKey === itemKey) setExpandedItemKey(null);
                          }}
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

          {tab === 'eventRoles' && (
            <div className="form-section">
              <div className="section-bar">
                <p className="field-hint">
                  Non-site roles filled on event day (e.g. Arena Manager, First Aid Officer, BBQ Cook).
                </p>
              </div>
              <div className="form-card">
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <span className="pane-label">Venue Roles</span>
                <CommaListInput
                  placeholder="e.g. Arena Manager"
                  value={draft.eventRoles}
                  onChange={(list) =>
                    updateDraft((p) => ({
                      ...p,
                      eventRoles: list,
                    }))
                  }
                />
              </label>
              </div>
            </div>
          )}

          {tab === 'roles' && (
            <div className="form-section" onDragOver={(e) => e.preventDefault()}>
              <div className="section-bar">
                <p className="field-hint">Drag rows (⋮⋮) to reorder.</p>
                <button
                  type="button"
                  onClick={() => {
                    const newId = generateId();
                    updateDraft((p) => ({
                      ...p,
                      roles: [
                        ...p.roles,
                        {
                          id: newId,
                          title: '',
                        },
                      ],
                    }));
                    setExpandedItemKey(`roles:${newId}`);
                  }}
                >
                  + Add Role
                </button>
              </div>
              {draft.roles.map((pos, idx) => {
                const updatePos = (patch: Partial<ClubRole>) =>
                  updateDraft((p) => ({
                    ...p,
                    roles: p.roles.map((item, i) =>
                      i === idx ? { ...item, ...patch } : item,
                    ),
                  }));
                const itemKey = `roles:${pos.id}`;
                const isExpanded = expandedItemKey === itemKey;
                const assignedPerson = (draft.people ?? []).find((pe) => pe.id === pos.personId);
                const hasPosError = Boolean(fieldError(`roles[${idx}].title`));
                return (
                  <div
                    key={pos.id}
                    onDragOver={(e) => e.preventDefault()}
                    onDragEnter={() => {
                      if (
                        draggedItem?.section === 'roles' &&
                        draggedItem.id !== pos.id
                      ) {
                        updateDraft((p) => ({
                          ...p,
                          roles: moveById(p.roles, draggedItem.id, pos.id),
                        }));
                      }
                    }}
                    onDrop={() => setDraggedItem(null)}
                    className={`${
                      draggedItem?.section === 'roles' && draggedItem.id === pos.id
                        ? 'dragging'
                        : ''
                    }`}
                  >
                  <CollapsibleCard
                    title={`⋮⋮ ${pos.title || '(Untitled role)'}`}
                    subtitle={assignedPerson?.name || 'No person assigned'}
                    isExpanded={isExpanded}
                    isDirty={isItemDirty(config.roles, pos)}
                    hasError={hasPosError}
                    headerDraggable
                    onHeaderDragStart={() => setDraggedItem({ section: 'roles', id: pos.id })}
                    onHeaderDragEnd={() => setDraggedItem(null)}
                    onToggle={() => setExpandedItemKey(isExpanded ? null : itemKey)}
                  >
                        <div className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
                      <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-end' }}>
                        {assignedPerson?.photoFile && photoUrls[assignedPerson.photoFile] ? (
                          <img
                            src={photoUrls[assignedPerson.photoFile]}
                            alt={assignedPerson.name}
                            className="role-photo-preview"
                            style={{
                              marginTop: 0,
                              width: '128px',
                              height: '128px',
                              flexShrink: 0,
                            }}
                          />
                        ) : (
                          <div
                            className="role-dir-photo placeholder"
                            style={{ width: '128px', height: '128px', flexShrink: 0 }}
                          >
                            {(assignedPerson?.name || pos.title || '?').slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                          <label className={fieldError(`roles[${idx}].title`) ? 'has-error' : ''}>
                            <span>Title *</span>
                            <input
                              type="text"
                              placeholder="e.g. Club President"
                              value={pos.title}
                              onChange={(e) => updatePos({ title: e.target.value })}
                            />
                            {fieldError(`roles[${idx}].title`) && (
                              <span className="field-error">Required</span>
                            )}
                          </label>
                          <label>
                            <span>Person (from People)</span>
                            <select
                              value={pos.personId ?? ''}
                              onChange={(e) => updatePos({ personId: e.target.value || undefined })}
                            >
                              <option value="">(Unassigned)</option>
                              {(draft.people ?? []).map((pe) => (
                                <option key={pe.id} value={pe.id}>
                                  {pe.name || '(Unnamed person)'}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                      </div>
                      <label>
                        <span>Responsibilities</span>
                        <CommaListInput
                          placeholder="e.g. registrations"
                          value={pos.responsibilities}
                          onChange={(list) => updatePos({ responsibilities: list })}
                        />
                      </label>
                      <label>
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
                                roles: p.roles.filter((_, i) => i !== idx),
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
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'ageGroups' && (
            <div className="form-section" onDragOver={(e) => e.preventDefault()}>
              <div className="section-bar">
                <p className="field-hint">Drag rows (⋮⋮) to change display order.</p>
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
              {draft.ageGroups.map((ag, idx) => {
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
                  updateDraft((p) => ({
                    ...p,
                    ageGroups: moveById(p.ageGroups, fromId, toId),
                  }));
                };
                return (
                  <div
                    key={ag.id}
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
                    onDrop={() => {
                      setDragOverAgeGroupId(null);
                      setDraggedAgeGroupIdx(null);
                    }}
                    className={`${draggedAgeGroupIdx === idx ? 'dragging' : ''}${
                      dragOverAgeGroupId === ag.id && draggedAgeGroupIdx !== idx ? ' card-drop-target' : ''
                    }`}
                  >
                  <CollapsibleCard
                    title={`⋮⋮ ${ag.label || '(Untitled age group)'}`}
                    subtitle={`Priority ${ag.priority}`}
                    isExpanded={isExpanded}
                    isDirty={isItemDirty(config.ageGroups, ag)}
                    hasError={hasError}
                    headerDraggable
                    onHeaderDragStart={() => {
                      setDragOverAgeGroupId(null);
                      setDraggedAgeGroupIdx(idx);
                    }}
                    onHeaderDragEnd={() => {
                      setDragOverAgeGroupId(null);
                      setDraggedAgeGroupIdx(null);
                    }}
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
            <div className="form-section" onDragOver={(e) => e.preventDefault()}>
              <div className="section-bar">
                <p className="field-hint">Drag rows (⋮⋮) to set the default grid row order.</p>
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
                  <div
                    key={site.id}
                    onDragOver={(e) => e.preventDefault()}
                    onDragEnter={() => {
                      if (draggedItem?.section === 'sites' && draggedItem.id !== site.id) {
                        updateDraft((p) => ({
                          ...p,
                          sites: moveById(p.sites, draggedItem.id, site.id),
                        }));
                      }
                    }}
                    onDrop={() => setDraggedItem(null)}
                    className={`${
                      draggedItem?.section === 'sites' && draggedItem.id === site.id
                        ? 'dragging'
                        : ''
                    }`}
                  >
                  <CollapsibleCard
                    title={`⋮⋮ ${site.name || '(Untitled site)'}`}
                    subtitle={site.description || undefined}
                    isExpanded={isExpanded}
                    isDirty={isItemDirty(config.sites, site)}
                    hasError={hasError}
                    headerDraggable
                    onHeaderDragStart={() => setDraggedItem({ section: 'sites', id: site.id })}
                    onHeaderDragEnd={() => setDraggedItem(null)}
                    errorLabel={
                      fieldError(`sites[${idx}].name`)?.toLowerCase().includes('duplicate')
                        ? 'Duplicate'
                        : 'Incomplete'
                    }
                    onToggle={() => setExpandedItemKey(isExpanded ? null : itemKey)}
                  >
                    <div className="form-grid">
                      <label className={`span-2${fieldError(`sites[${idx}].name`) ? ' has-error' : ''}`}>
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
                      <label className="span-2">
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
                      <div className="checklist span-2">
                        <div className="section-bar">
                          <span className="pane-label">Roles</span>
                          <button
                            type="button"
                            className="small"
                            onClick={() =>
                              updateSite({
                                keyOfficials: [
                                  ...(site.keyOfficials ?? []),
                                  { role: '', personName: '', notes: '' },
                                ],
                              })
                            }
                          >
                            + Add Role
                          </button>
                        </div>
                        {(site.keyOfficials ?? []).map((official, offIdx) => (
                          <div key={offIdx} className="sub-card">
                            <div className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
                              <label>
                                <span>Role</span>
                                <input
                                  type="text"
                                  placeholder="e.g. Chief Throw Official"
                                  value={official.role}
                                  onChange={(e) => {
                                    const next = (site.keyOfficials ?? []).map((o, i) =>
                                      i === offIdx ? { ...o, role: e.target.value } : o,
                                    );
                                    updateSite({ keyOfficials: next });
                                  }}
                                />
                              </label>
                              <label>
                                <span>Official Pool</span>
                                {(draft.people ?? []).length === 0 ? (
                                  <span className="field-hint">
                                    Add people in the People tab to build this pool.
                                  </span>
                                ) : (
                                  <div className="checklist-grid">
                                    {(draft.people ?? []).map((pe) => {
                                      const selected = official.personIds ?? [];
                                      const checked = selected.includes(pe.id);
                                      return (
                                        <label key={pe.id} className="checkbox-row">
                                          <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={(e) => {
                                              const nextIds = e.target.checked
                                                ? [...selected, pe.id]
                                                : selected.filter((id) => id !== pe.id);
                                              const next = (site.keyOfficials ?? []).map((o, i) =>
                                                i === offIdx
                                                  ? {
                                                      ...o,
                                                      personIds: nextIds.length
                                                        ? nextIds
                                                        : undefined,
                                                    }
                                                  : o,
                                              );
                                              updateSite({ keyOfficials: next });
                                            }}
                                          />
                                          <span>{pe.name || '(Unnamed person)'}</span>
                                        </label>
                                      );
                                    })}
                                  </div>
                                )}
                              </label>
                              <label>
                                <span>Notes</span>
                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                  <input
                                    type="text"
                                    style={{ flex: 1 }}
                                    placeholder="e.g. Unavailable before 11:00"
                                    value={official.notes ?? ''}
                                    onChange={(e) => {
                                      const next = (site.keyOfficials ?? []).map((o, i) =>
                                        i === offIdx
                                          ? { ...o, notes: e.target.value || undefined }
                                          : o,
                                      );
                                      updateSite({ keyOfficials: next });
                                    }}
                                  />
                                  <button
                                    type="button"
                                    className="danger small"
                                    onClick={() => {
                                      const next = (site.keyOfficials ?? []).filter(
                                        (_, i) => i !== offIdx,
                                      );
                                      updateSite({ keyOfficials: next.length ? next : undefined });
                                    }}
                                  >
                                    Remove
                                  </button>
                                </div>
                              </label>
                            </div>
                          </div>
                        ))}
                      </div>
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
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'events' && (
            <div className="form-section" onDragOver={(e) => e.preventDefault()}>
              <div className="section-bar">
                <p className="field-hint">Drag rows (⋮⋮) to reorder.</p>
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
                          name: '',
                          abbreviation: '',
                          priority: 1,
                          siteIds: [],
                        },
                      ],
                    }));
                    setExpandedItemKey(`events:${newId}`);
                  }}
                >
                  + Add Event
                </button>
              </div>
              {draft.events.map((cat, idx) => {
                const updateCat = (patch: Partial<EventType>) =>
                  updateDraft((p) => ({
                    ...p,
                    events: p.events.map((item, i) =>
                      i === idx ? { ...item, ...patch } : item,
                    ),
                  }));
                const itemKey = `events:${cat.id}`;
                const isExpanded = expandedItemKey === itemKey;
                const hasError = Boolean(
                  fieldError(`events[${idx}].name`) ||
                    fieldError(`events[${idx}].abbreviation`),
                );
                const moveCategory = (fromId: string, toId: string) => {
                  if (fromId === toId) return;
                  updateDraft((p) => ({
                    ...p,
                    events: moveById(p.events, fromId, toId),
                  }));
                };
                return (
                  <div
                    key={cat.id}
                    onDragOver={(e) => e.preventDefault()}
                    onDragEnter={() => {
                      if (draggedCategoryIdx !== null && draggedCategoryIdx !== idx) {
                        const fromItem = draft.events[draggedCategoryIdx];
                        if (fromItem && fromItem.id !== cat.id) {
                          moveCategory(fromItem.id, cat.id);
                          setDraggedCategoryIdx(idx);
                        }
                      }
                    }}
                    onDrop={() => {
                      setDragOverCategoryId(null);
                      setDraggedCategoryIdx(null);
                    }}
                    className={`${draggedCategoryIdx === idx ? 'dragging' : ''}${
                      dragOverCategoryId === cat.id && draggedCategoryIdx !== idx ? ' card-drop-target' : ''
                    }`}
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
                    isDirty={isItemDirty(config.events, cat)}
                    hasError={hasError}
                    headerDraggable
                    onHeaderDragStart={() => {
                      setDragOverCategoryId(null);
                      setDraggedCategoryIdx(idx);
                    }}
                    onHeaderDragEnd={() => {
                      setDragOverCategoryId(null);
                      setDraggedCategoryIdx(null);
                    }}
                    errorLabel={
                      fieldError(`events[${idx}].name`)?.toLowerCase().includes('duplicate')
                        ? 'Duplicate'
                        : 'Incomplete'
                    }
                    onToggle={() => setExpandedItemKey(isExpanded ? null : itemKey)}
                  >
                    <div className="form-grid">
                      <label className={fieldError(`events[${idx}].name`) ? 'has-error' : ''}>
                        <span>Name *</span>
                        <input
                          type="text"
                          placeholder="e.g. Discus"
                          value={cat.name}
                          onChange={(e) => updateCat({ name: e.target.value })}
                        />
                        {fieldError(`events[${idx}].name`) && (
                          <span className="field-error">
                            {fieldError(`events[${idx}].name`)?.toLowerCase().includes('duplicate')
                              ? 'Duplicate name'
                              : 'Required'}
                          </span>
                        )}
                      </label>
                      <label className={fieldError(`events[${idx}].abbreviation`) ? 'has-error' : ''}>
                        <span>Abbreviation *</span>
                        <input
                          type="text"
                          placeholder="e.g. D"
                          value={cat.abbreviation}
                          onChange={(e) => updateCat({ abbreviation: e.target.value })}
                        />
                        {fieldError(`events[${idx}].abbreviation`) && (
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
                      <label className="checkbox-row span-2">
                        <input
                          type="checkbox"
                          checked={Boolean(cat.isEndurance)}
                          onChange={(e) =>
                            updateCat({ isEndurance: e.target.checked || undefined })
                          }
                        />
                        <span>Endurance category (applies cooldown)</span>
                      </label>
                      <SitePriorityList
                        label="Potential Sites"
                        availableSites={draft.sites}
                        selectedIds={cat.siteIds}
                        allowReorder={false}
                        onChange={(nextIds) => updateCat({ siteIds: nextIds })}
                      />
                    </div>
                    <div className="item-actions">
                      <span className="readonly-id" title={cat.id}>
                        ID: {cat.id}
                      </span>
                      <button
                        type="button"
                        className="danger small"
                        onClick={() => handleCascadeRemove('events', cat.id)}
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

          {tab === 'ageEvents' && (
            <div className="form-section">
              <div className="section-bar">
                <p className="field-hint">
                  Grouped and ordered automatically using your Events and Age Groups order.
                </p>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <button
                    type="button"
                    className={`small${eventGroupBy === 'category' ? ' toolbar-active' : ''}`}
                    onClick={() => setEventGroupBy('category')}
                  >
                    Group by Event
                  </button>
                  <button
                    type="button"
                    className={`small${eventGroupBy === 'ageGroup' ? ' toolbar-active' : ''}`}
                    onClick={() => setEventGroupBy('ageGroup')}
                  >
                    Group by Age Group
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const newId = generateId();
                      const defaultCat = draft.events[0];
                      const defaultSiteIds =
                        defaultCat && defaultCat.siteIds.length > 0
                          ? [defaultCat.siteIds[0]]
                          : undefined;
                      updateDraft((p) => ({
                        ...p,
                        ageEvents: [
                          ...p.ageEvents,
                          {
                            id: newId,
                            eventId: p.events[0]?.id ?? '',
                            ageGroupId: p.ageGroups[0]?.id ?? '',
                            estimatedMinutes: 15,
                            siteIds: defaultSiteIds,
                          },
                        ],
                      }));
                      setExpandedItemKey(`ageEvents:${newId}`);
                      const gKey =
                        eventGroupBy === 'category'
                          ? (draft.events[0]?.id ?? '')
                          : (draft.ageGroups[0]?.id ?? '');
                      if (gKey) {
                        setExpandedEventGroups((prev) => ({ ...prev, [gKey]: true }));
                      }
                    }}
                  >
                    + Add Age Event
                  </button>
                </div>
              </div>
              {(() => {
                const groups =
                  eventGroupBy === 'category'
                    ? draft.events.map((cat) => ({
                        key: cat.id,
                        title: cat.name || '(Untitled category)',
                        items: draft.ageEvents
                          .filter((ev) => ev.eventId === cat.id)
                          .sort(
                            (a, b) =>
                              draft.ageGroups.findIndex((g) => g.id === a.ageGroupId) -
                              draft.ageGroups.findIndex((g) => g.id === b.ageGroupId),
                          ),
                      }))
                    : draft.ageGroups.map((ag) => ({
                        key: ag.id,
                        title: ag.label || '(Untitled age group)',
                        items: draft.ageEvents
                          .filter((ev) => ev.ageGroupId === ag.id)
                          .sort(
                            (a, b) =>
                              draft.events.findIndex((c) => c.id === a.eventId) -
                              draft.events.findIndex((c) => c.id === b.eventId),
                          ),
                      }));

                return groups
                  .filter((g) => g.items.length > 0)
                  .map((group) => {
                    const groupOpen = Boolean(expandedEventGroups[group.key]);
                    return (
                      <div key={group.key} className="item-card collapsible">
                        <button
                          type="button"
                          className="collapse-header"
                          aria-expanded={groupOpen}
                          onClick={() =>
                            setExpandedEventGroups((prev) => ({
                              ...prev,
                              [group.key]: !prev[group.key],
                            }))
                          }
                        >
                          <span className="collapse-title">
                            <strong>{group.title}</strong>
                            <span className="collapse-sub">{group.items.length} event(s)</span>
                          </span>
                          <span className="collapse-chevron">{groupOpen ? '▾' : '▸'}</span>
                        </button>
                        {groupOpen && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', padding: '0.75rem' }}>
                            {group.items.map((ev) => {
                              const idx = draft.ageEvents.findIndex((e) => e.id === ev.id);
                              const updateEv = (patch: Partial<AgeEvent>) =>
                                updateDraft((p) => ({
                                  ...p,
                                  ageEvents: p.ageEvents.map((item, i) =>
                                    i === idx ? { ...item, ...patch } : item,
                                  ),
                                }));
                              const agLabel =
                                draft.ageGroups.find((a) => a.id === ev.ageGroupId)?.label ??
                                ev.ageGroupId;
                              const catName =
                                draft.events.find((c) => c.id === ev.eventId)
                                  ?.name ?? ev.eventId;
                              const itemKey = `ageEvents:${ev.id}`;
                              const isExpanded = expandedItemKey === itemKey;
                              return (
                                <CollapsibleCard
                                  key={ev.id}
                                  title={`${agLabel || '?'} — ${catName || '?'}`}
                                  subtitle={`${ev.estimatedMinutes} min`}
                                  isExpanded={isExpanded}
                                  isDirty={isItemDirty(config.ageEvents, ev)}
                                  onToggle={() => setExpandedItemKey(isExpanded ? null : itemKey)}
                                >
                    <div className="form-grid">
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
                        <span>Event Category</span>
                        <select
                          value={ev.eventId}
                          onChange={(e) => {
                            const nextCatId = e.target.value;
                            const nextCat = draft.events.find((c) => c.id === nextCatId);
                            const nextSiteIds =
                              nextCat && nextCat.siteIds.length > 0
                                ? [nextCat.siteIds[0]]
                                : undefined;
                            updateEv({ eventId: nextCatId, siteIds: nextSiteIds });
                          }}
                        >
                          {draft.events.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name} ({cat.abbreviation})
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
                      {(() => {
                        const cat = draft.events.find((c) => c.id === ev.eventId);
                        const candidateSites = draft.sites.filter((s) =>
                          cat ? cat.siteIds.includes(s.id) : true,
                        );
                        const currentSiteIds =
                          ev.siteIds && ev.siteIds.length > 0
                            ? ev.siteIds
                            : candidateSites[0]
                              ? [candidateSites[0].id]
                              : [''];
                        const hasUnusedSite = currentSiteIds.length < candidateSites.length;
                        return (
                          <div className="checklist span-2">
                            <div className="section-bar">
                              <span className="pane-label">Sites (in priority order) *</span>
                              {hasUnusedSite && (
                                <button
                                  type="button"
                                  className="small"
                                  onClick={() => {
                                    const nextUnused = candidateSites.find(
                                      (s) => !currentSiteIds.includes(s.id),
                                    );
                                    if (!nextUnused) return;
                                    updateEv({ siteIds: [...currentSiteIds, nextUnused.id] });
                                  }}
                                >
                                  + Add Alternate Site
                                </button>
                              )}
                            </div>
                            {candidateSites.length === 0 ? (
                              <span className="field-hint">
                                No potential sites assigned to this category yet.
                              </span>
                            ) : (
                              <div className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
                                {currentSiteIds.map((selectedId, siteIdx) => {
                                  const isInvalidForCategory =
                                    selectedId !== '' &&
                                    !candidateSites.some((s) => s.id === selectedId);
                                  const invalidSiteName = isInvalidForCategory
                                    ? (draft.sites.find((s) => s.id === selectedId)?.name ??
                                      selectedId)
                                    : undefined;
                                  const options = candidateSites.filter(
                                    (s) => s.id === selectedId || !currentSiteIds.includes(s.id),
                                  );
                                  return (
                                    <label
                                      key={siteIdx}
                                      className={isInvalidForCategory ? 'has-error' : ''}
                                    >
                                      <span>
                                        {siteIdx === 0
                                          ? 'Primary Site *'
                                          : `Alternate Site #${siteIdx + 1}`}
                                      </span>
                                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                                        <select
                                          style={{ flex: 1 }}
                                          value={selectedId}
                                          onChange={(e) => {
                                            const next = currentSiteIds.slice();
                                            next[siteIdx] = e.target.value;
                                            updateEv({ siteIds: next });
                                          }}
                                        >
                                          {isInvalidForCategory && (
                                            <option value={selectedId}>
                                              {invalidSiteName} (not allowed for category)
                                            </option>
                                          )}
                                          {options.map((site) => (
                                            <option key={site.id} value={site.id}>
                                              {site.name || '(Untitled site)'}
                                            </option>
                                          ))}
                                        </select>
                                        {siteIdx > 0 && (
                                          <button
                                            type="button"
                                            className="danger small"
                                            onClick={() => {
                                              const next = currentSiteIds.filter(
                                                (_, i) => i !== siteIdx,
                                              );
                                              updateEv({ siteIds: next });
                                            }}
                                          >
                                            Remove
                                          </button>
                                        )}
                                      </div>
                                      {isInvalidForCategory && (
                                        <span className="field-error">
                                          Pick a potential site from this category.
                                        </span>
                                      )}
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })()}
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
                      <div style={{ display: 'flex', gap: '0.45rem' }}>
                        <button
                          type="button"
                          className="small"
                          onClick={() => {
                            setDuplicateSourceEvent(ev);
                            setDuplicateTargetAgIds([]);
                          }}
                        >
                          Duplicate to Age Groups
                        </button>
                        <button
                          type="button"
                          className="danger small"
                          onClick={() => handleCascadeRemove('ageEvents', ev.id)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                                </CollapsibleCard>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  });
              })()}
            </div>
          )}

          {tab === 'programmes' && (
            <div className="form-section" onDragOver={(e) => e.preventDefault()}>
              <div className="section-bar">
                <p className="field-hint">Drag rows (⋮⋮) to reorder.</p>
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
                          ageEventIds: [],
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
                  <div
                    key={prog.id}
                    onDragOver={(e) => e.preventDefault()}
                    onDragEnter={() => {
                      if (draggedItem?.section === 'programmes' && draggedItem.id !== prog.id) {
                        updateDraft((p) => ({
                          ...p,
                          programmes: moveById(p.programmes, draggedItem.id, prog.id),
                        }));
                      }
                    }}
                    onDrop={() => setDraggedItem(null)}
                    className={`${
                      draggedItem?.section === 'programmes' && draggedItem.id === prog.id
                        ? 'dragging'
                        : ''
                    }`}
                  >
                  <CollapsibleCard
                    title={`⋮⋮ ${prog.name || '(Untitled programme)'}`}
                    subtitle={`${prog.ageEventIds.length} event(s)`}
                    isExpanded={isExpanded}
                    isDirty={isItemDirty(config.programmes, prog)}
                    hasError={hasError}
                    headerDraggable
                    onHeaderDragStart={() => setDraggedItem({ section: 'programmes', id: prog.id })}
                    onHeaderDragEnd={() => setDraggedItem(null)}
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
                      <label>
                        <span>Header Colour (optional)</span>
                        <div className="color-field">
                          <input
                            type="color"
                            value={prog.headerColor ?? '#f1f5f9'}
                            onChange={(e) => updateProg({ headerColor: e.target.value })}
                          />
                          <input
                            type="text"
                            placeholder="#f1f5f9"
                            value={prog.headerColor ?? ''}
                            onChange={(e) =>
                              updateProg({ headerColor: e.target.value || undefined })
                            }
                          />
                        </div>
                      </label>
                    </div>
                    <div className="checklist">
                      <span className="pane-label">Included Events</span>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        {draft.events.map((cat) => {
                          const catEvents = draft.ageEvents
                            .filter((ev) => ev.eventId === cat.id)
                            .sort(
                              (a, b) =>
                                draft.ageGroups.findIndex((g) => g.id === a.ageGroupId) -
                                draft.ageGroups.findIndex((g) => g.id === b.ageGroupId),
                            );
                          if (catEvents.length === 0) return null;
                          const catEventIds = catEvents.map((ev) => ev.id);
                          const selectedCount = catEventIds.filter((id) =>
                            prog.ageEventIds.includes(id),
                          ).length;
                          return (
                            <div key={cat.id} className="sub-card" style={{ marginTop: 0 }}>
                              <div className="section-bar" style={{ marginBottom: '0.45rem' }}>
                                <span className="pane-label">
                                  {cat.name} ({selectedCount}/{catEvents.length})
                                </span>
                                <div style={{ display: 'flex', gap: '0.35rem' }}>
                                  <button
                                    type="button"
                                    className="small"
                                    onClick={() => {
                                      const merged = Array.from(
                                        new Set([...prog.ageEventIds, ...catEventIds]),
                                      );
                                      updateProg({ ageEventIds: merged });
                                    }}
                                  >
                                    All
                                  </button>
                                  <button
                                    type="button"
                                    className="small"
                                    onClick={() => {
                                      const nextIds = prog.ageEventIds.filter(
                                        (id) => !catEventIds.includes(id),
                                      );
                                      updateProg({ ageEventIds: nextIds });
                                    }}
                                  >
                                    None
                                  </button>
                                </div>
                              </div>
                              <div className="checklist-grid">
                                {catEvents.map((ev) => {
                                  const ag = draft.ageGroups.find((a) => a.id === ev.ageGroupId);
                                  const checked = prog.ageEventIds.includes(ev.id);
                                  return (
                                    <label key={ev.id} className="checkbox-row">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={(e) => {
                                          const nextIds = e.target.checked
                                            ? [...prog.ageEventIds, ev.id]
                                            : prog.ageEventIds.filter((id) => id !== ev.id);
                                          updateProg({ ageEventIds: nextIds });
                                        }}
                                      />
                                      <span>{ag?.label ?? ev.ageGroupId}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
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
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'rules' && (
            <div className="form-section">
              <div className="section-bar">
                <p className="field-hint">
                  Timers and scheduling rules that drive the hint system.
                </p>
              </div>
              <div
                className={`form-card${
                  JSON.stringify(draft.schedulingRules) !== JSON.stringify(config.schedulingRules)
                    ? ' card-dirty'
                    : ''
                }`}
              >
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
                <label>
                  <span>Number of Grid Hints</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    placeholder="3"
                    value={draft.schedulingRules.maxHints ?? 3}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        schedulingRules: {
                          ...p.schedulingRules,
                          maxHints: e.target.value === '' ? undefined : Number(e.target.value),
                        },
                      }))
                    }
                  />
                </label>
              </div>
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
              roles: 'Roles',
              ageGroups: 'Age Groups',
              sites: 'Sites',
              events: 'Events',
              ageEvents: 'Age Events',
              programmes: 'Programmes',
              schedulingRules: 'Scheduling',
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
                  <dd>{config.club.code}</dd>
                </div>
                <div>
                  <dt>Roles</dt>
                  <dd>{config.roles.length}</dd>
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
                  <dd>{config.events.length}</dd>
                </div>
                <div>
                  <dt>Events</dt>
                  <dd>{config.ageEvents.length}</dd>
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

      {duplicateSourceEvent && (() => {
        const cat = draft.events.find(
          (c) => c.id === duplicateSourceEvent.eventId,
        );
        const srcAg = draft.ageGroups.find((a) => a.id === duplicateSourceEvent.ageGroupId);
        const existingAgIds = new Set(
          draft.ageEvents
            .filter((e) => e.eventId === duplicateSourceEvent.eventId)
            .map((e) => e.ageGroupId),
        );
        const availableAgeGroups = draft.ageGroups.filter((ag) => !existingAgIds.has(ag.id));

        const handleCreateDuplicates = () => {
          const newEvents: AgeEvent[] = duplicateTargetAgIds.map((agId) => ({
            id: generateId(),
            eventId: duplicateSourceEvent.eventId,
            ageGroupId: agId,
            estimatedMinutes: duplicateSourceEvent.estimatedMinutes,
            cooldownMinutes: duplicateSourceEvent.cooldownMinutes,
            siteIds: duplicateSourceEvent.siteIds
              ? [...duplicateSourceEvent.siteIds]
              : undefined,
            technicalNotes: duplicateSourceEvent.technicalNotes,
          }));
          updateDraft((p) => ({
            ...p,
            ageEvents: [...p.ageEvents, ...newEvents],
          }));
          setStatusMessage(
            `Created ${newEvents.length} duplicate ${cat?.name ?? 'event'}(s).`,
          );
          setDuplicateSourceEvent(null);
          setDuplicateTargetAgIds([]);
        };

        return (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="duplicate-event-title"
            onClick={() => setDuplicateSourceEvent(null)}
          >
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
              <h2 id="duplicate-event-title">
                Duplicate {srcAg?.label} — {cat?.name}
              </h2>
              <p className="muted">
                Copies duration, endurance flag, sites, and technical notes (records stay blank).
              </p>
              {availableAgeGroups.length === 0 ? (
                <p className="field-hint">
                  Every age group already has an event for {cat?.name}.
                </p>
              ) : (
                <>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button
                      type="button"
                      className="small"
                      onClick={() =>
                        setDuplicateTargetAgIds(availableAgeGroups.map((a) => a.id))
                      }
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      className="small"
                      onClick={() => setDuplicateTargetAgIds([])}
                    >
                      Select None
                    </button>
                  </div>
                  <div className="checklist-grid">
                    {availableAgeGroups.map((ag) => {
                      const checked = duplicateTargetAgIds.includes(ag.id);
                      return (
                        <label key={ag.id} className="checkbox-row">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setDuplicateTargetAgIds((prev) =>
                                e.target.checked
                                  ? [...prev, ag.id]
                                  : prev.filter((id) => id !== ag.id),
                              );
                            }}
                          />
                          <span>{ag.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </>
              )}
              <div className="modal-actions">
                <button type="button" onClick={() => setDuplicateSourceEvent(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={duplicateTargetAgIds.length === 0}
                  onClick={handleCreateDuplicates}
                >
                  Create {duplicateTargetAgIds.length} Event(s)
                </button>
              </div>
            </div>
          </div>
        );
      })()}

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
