import { useEffect, useState } from 'react';
import type { AppMode, ClubConfig } from './types/config';
import { clearSavedConfig, loadSavedConfig, saveConfig } from './config/storage';
import { SAMPLE_CONFIG } from './config/sampleConfig';
import {
  clearPersistedFolderHandle,
  openClubFolder,
  persistFolderHandle,
  restorePersistedClubFolder,
  revokeFolderAssetUrls,
  saveConfigToFolder,
  type OpenedClubFolder,
} from './config/folderAccess';
import { ConfigMode } from './components/ConfigMode';
import { CollapsibleCard } from './components/CollapsibleCard';
import { GridMode } from './components/GridMode';
import { ListMode } from './components/ListMode';

export function App() {
  const [config, setConfig] = useState<ClubConfig>(() => loadSavedConfig());
  const [mode, setMode] = useState<AppMode>('grid');
  const [clubFolder, setClubFolder] = useState<OpenedClubFolder | null>(null);
  const [showRolesModal, setShowRolesModal] = useState(false);
  const [showEventRolesModal, setShowEventRolesModal] = useState(false);
  const [showNewDayConfirm, setShowNewDayConfirm] = useState(false);
  const [meetResetEpoch, setMeetResetEpoch] = useState(0);
  const [expandedRoleId, setExpandedRoleId] = useState<string | null>(null);
  const [eventRoleAssignments, setEventRoleAssignments] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem('eventtracker:eventRoles');
      return raw ? (JSON.parse(raw) as Record<string, string>) : {};
    } catch {
      return {};
    }
  });

  function handleResetEventRoles() {
    setEventRoleAssignments({});
    try {
      localStorage.removeItem('eventtracker:eventRoles');
    } catch {
      // ignore storage errors
    }
  }

  function confirmNewDayReset() {
    handleResetEventRoles();
    try {
      const codePrefix = `:${config.club.code.toLowerCase()}:`;
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key) continue;
        if (
          (key.startsWith('eventtracker:meet:') ||
            key.startsWith('eventtracker:pendingOrder:') ||
            key.startsWith('eventtracker:officials:') ||
            key.startsWith('eventtracker:addedEvents:') ||
            key.startsWith('eventtracker:removedEvents:')) &&
          key.includes(codePrefix)
        ) {
          keysToRemove.push(key);
        }
      }
      for (const k of keysToRemove) {
        localStorage.removeItem(k);
      }
    } catch {
      // ignore storage errors
    }
    setMeetResetEpoch((n) => n + 1);
    setShowNewDayConfirm(false);
  }

  function updateEventRoleAssignment(roleName: string, personName: string) {
    setEventRoleAssignments((prev) => {
      const next = { ...prev, [roleName]: personName };
      try {
        localStorage.setItem('eventtracker:eventRoles', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  useEffect(() => {
    const root = document.documentElement;
    if (config.club.theme?.primary) {
      root.style.setProperty('--club-primary', config.club.theme.primary);
    }
    if (config.club.theme?.secondary) {
      root.style.setProperty('--club-secondary', config.club.theme.secondary);
    }
    root.style.setProperty('--first-call-bg', config.club.theme?.firstCallColor ?? '#fef3c7');
    root.style.setProperty(
      '--first-call-overdue-bg',
      config.club.theme?.firstCallOverdueColor ?? '#fecaca',
    );
    root.style.setProperty('--active-bg', config.club.theme?.activeColor ?? '#bae6fd');
    root.style.setProperty('--complete-bg', config.club.theme?.completeColor ?? '#f8fafc');
  }, [config.club.theme]);

  useEffect(() => {
    return () => {
      revokeFolderAssetUrls(clubFolder);
    };
  }, [clubFolder]);

  async function handleSaveConfig(next: ClubConfig): Promise<'folder' | 'localStorage'> {
    saveConfig(next);
    setConfig(next);
    if (clubFolder) {
      await saveConfigToFolder(clubFolder.handle, next);
      return 'folder';
    }
    return 'localStorage';
  }

  useEffect(() => {
    let cancelled = false;
    void restorePersistedClubFolder().then((restored) => {
      if (cancelled || !restored) return;
      setClubFolder(restored);
      if (restored.config) {
        saveConfig(restored.config);
        setConfig(restored.config);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleOpenClubFolder(): Promise<OpenedClubFolder> {
    const nextFolder = await openClubFolder(config);
    await persistFolderHandle(nextFolder.handle);
    revokeFolderAssetUrls(clubFolder);
    setClubFolder(nextFolder);
    if (nextFolder.config) {
      saveConfig(nextFolder.config);
      setConfig(nextFolder.config);
    }
    return nextFolder;
  }

  function handleResetConfig() {
    clearSavedConfig();
    void clearPersistedFolderHandle();
    revokeFolderAssetUrls(clubFolder);
    setClubFolder(null);
    setConfig(SAMPLE_CONFIG);
  }

  return (
    <div className="app-shell">
      <nav className="top-bar" aria-label="EventTracker modes">
        <div className="brand">
          {clubFolder?.logoUrl && (
            <img src={clubFolder.logoUrl} alt={`${config.club.name} logo`} className="brand-logo" />
          )}
          <span className="brand-title">{config.club.name} Event Tracker</span>
        </div>
        <div className="mode-tabs">
          <button
            type="button"
            className={mode === 'grid' ? 'active' : ''}
            onClick={() => setMode('grid')}
          >
            Grid
          </button>
          <button
            type="button"
            className={mode === 'list' ? 'active' : ''}
            onClick={() => setMode('list')}
          >
            List
          </button>
          <button type="button" onClick={() => setShowRolesModal(true)}>
            Club Roles
          </button>
          <button type="button" onClick={() => setShowEventRolesModal(true)}>
            Venue Roles
          </button>
          <button
            type="button"
            onClick={() => setShowNewDayConfirm(true)}
            title="Clear all meet-day data, KOs, and venue roles for a new day"
          >
            New Day
          </button>
          <button
            type="button"
            className={mode === 'config' ? 'active' : ''}
            onClick={() => setMode('config')}
          >
            Config
          </button>
        </div>
      </nav>

      <main className="main-content">
        {mode === 'config' && (
          <ConfigMode
            config={config}
            activeFolderName={clubFolder?.folderName}
            photoUrls={clubFolder?.photoUrls ?? {}}
            onOpenFolder={handleOpenClubFolder}
            onSave={handleSaveConfig}
            onReset={handleResetConfig}
          />
        )}
        {mode === 'grid' && (
          <GridMode
            key={`grid-${meetResetEpoch}`}
            config={config}
            photoUrls={clubFolder?.photoUrls ?? {}}
            onSaveConfig={handleSaveConfig}
            onResetMeet={handleResetEventRoles}
          />
        )}
        {mode === 'list' && (
          <ListMode
            key={`list-${meetResetEpoch}`}
            config={config}
            onResetMeet={handleResetEventRoles}
          />
        )}
      </main>

      {showNewDayConfirm && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-day-confirm-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowNewDayConfirm(false);
          }}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 id="new-day-confirm-title">Start a New Day?</h2>
            <p className="muted">
              This clears all meet-day event statuses, timers, queue overrides, assigned KOs,
              ephemeral added/removed events, and Venue Role assignments for{' '}
              <strong>{config.club.name}</strong>. Your saved club configuration and programmes are
              not affected.
            </p>
            <div className="modal-actions">
              <button type="button" onClick={() => setShowNewDayConfirm(false)}>
                Cancel
              </button>
              <button type="button" className="danger-solid" onClick={confirmNewDayReset}>
                Reset for New Day
              </button>
            </div>
          </div>
        </div>
      )}

      {showEventRolesModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="event-roles-dir-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowEventRolesModal(false);
          }}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 id="event-roles-dir-title">Venue Roles (Today)</h2>
            <p className="muted">
              Pick from your People directory or type any ad-hoc volunteer name for today.
            </p>
            {(config.eventRoles ?? []).length === 0 ? (
              <p className="field-hint">
                No venue roles configured yet. Add them in Config → Venue Roles.
              </p>
            ) : (
              <div className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
                {(config.eventRoles ?? []).map((roleName) => {
                  const listId = `event-role-people-${roleName.replace(/\s+/g, '-')}`;
                  const value = eventRoleAssignments[roleName] ?? '';
                  const matchedPerson = (config.people ?? []).find(
                    (pe) => pe.name.trim().toLowerCase() === value.trim().toLowerCase(),
                  );
                  const matchedPhotoUrl = matchedPerson?.photoFile
                    ? clubFolder?.photoUrls[matchedPerson.photoFile]
                    : undefined;
                  return (
                    <label key={roleName}>
                      <span>{roleName}</span>
                      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                        {matchedPhotoUrl && (
                          <img
                            src={matchedPhotoUrl}
                            alt={matchedPerson?.name}
                            className="role-photo-preview"
                            style={{ marginTop: 0, width: '40px', height: '40px', flexShrink: 0 }}
                          />
                        )}
                        <input
                          type="text"
                          style={{ flex: 1 }}
                          list={listId}
                          placeholder="Pick or type volunteer name"
                          value={value}
                          onChange={(e) => updateEventRoleAssignment(roleName, e.target.value)}
                        />
                        {value && (
                          <button
                            type="button"
                            className="small"
                            title="Clear to see full list"
                            aria-label={`Clear ${roleName}`}
                            onClick={() => updateEventRoleAssignment(roleName, '')}
                          >
                            ×
                          </button>
                        )}
                      </div>
                      <datalist id={listId}>
                        {(config.people ?? []).map((pe) => (
                          <option key={pe.id} value={pe.name} />
                        ))}
                      </datalist>
                    </label>
                  );
                })}
              </div>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="primary"
                onClick={() => setShowEventRolesModal(false)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {showRolesModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="roles-dir-title"
          onClick={() => setShowRolesModal(false)}
        >
          <div
            className="modal-card"
            style={{ maxWidth: '720px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="roles-dir-title">Club Roles</h2>
            {config.roles.length === 0 ? (
              <p className="muted">No roles configured yet. Add them in Config → Roles.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '65vh', overflowY: 'auto' }}>
                {config.roles.map((role) => {
                  const person = (config.people ?? []).find((pe) => pe.id === role.personId);
                  const photoUrl = person?.photoFile
                    ? clubFolder?.photoUrls[person.photoFile]
                    : undefined;
                  const personName = person?.name ?? 'Unassigned';
                  const isExpanded = expandedRoleId === role.id;
                  return (
                    <CollapsibleCard
                      key={role.id}
                      title={role.title}
                      subtitle={personName}
                      isExpanded={isExpanded}
                      onToggle={() => setExpandedRoleId(isExpanded ? null : role.id)}
                    >
                      <div className="role-dir-card" style={{ border: 'none', borderTop: '1px solid #e2e8f0', borderRadius: 0 }}>
                        {photoUrl ? (
                          <img
                            src={photoUrl}
                            alt={personName}
                            className="role-dir-photo"
                            style={{ maxWidth: '320px', alignSelf: 'center' }}
                          />
                        ) : (
                          <div
                            className="role-dir-photo placeholder"
                            style={{ maxWidth: '240px', alignSelf: 'center' }}
                          >
                            {(personName || role.title || '?').slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div className="role-dir-body">
                          {role.responsibilities && role.responsibilities.length > 0 && (
                            <div className="chip-list" style={{ marginTop: '0.25rem' }}>
                              {role.responsibilities.map((r, i) => (
                                <span key={i} className="chip">
                                  {r}
                                </span>
                              ))}
                            </div>
                          )}
                          {role.notes && <div className="field-hint">{role.notes}</div>}
                        </div>
                      </div>
                    </CollapsibleCard>
                  );
                })}
              </div>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="primary"
                onClick={() => setShowRolesModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
