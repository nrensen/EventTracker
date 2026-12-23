import { useEffect, useState } from 'react';
import type { AppMode, ClubConfig } from './types/config';
import { EMPTY_CONFIG, clearSavedConfig, loadSavedConfig, saveConfig } from './config/storage';
import {
  clearPersistedFolderHandle,
  isLocalFileProtocol,
  listHostedClubs,
  loadHostedClubConfig,
  openClubFolder,
  persistFolderHandle,
  restorePersistedClubFolder,
  revokeFolderAssetUrls,
  saveConfigToFolder,
  type OpenedClubFolder,
} from './config/folderAccess';
import { ConfigMode } from './components/ConfigMode';
import { GridMode } from './components/GridMode';
import { ListMode } from './components/ListMode';

export function App() {
  const [config, setConfig] = useState<ClubConfig>(() => loadSavedConfig());
  const [draftConfig, setDraftConfig] = useState<ClubConfig>(() => config);
  const [mode, setMode] = useState<AppMode>('grid');
  const [clubFolder, setClubFolder] = useState<OpenedClubFolder | null>(null);
  const [hostedClubs, setHostedClubs] = useState<string[]>([]);
  const [showClubPicker, setShowClubPicker] = useState(false);
  const [showRolesModal, setShowRolesModal] = useState(false);
  const [showEventRolesModal, setShowEventRolesModal] = useState(false);
  const [focusedEventRole, setFocusedEventRole] = useState<string | null>(null);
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

  async function handleSaveConfig(next: ClubConfig): Promise<'folder' | 'localStorage'> {
    saveConfig(next);
    setConfig(next);
    setDraftConfig(next);
    if (clubFolder?.handle) {
      await saveConfigToFolder(clubFolder.handle, next);
      return 'folder';
    }
    return 'localStorage';
  }

  useEffect(() => {
    let cancelled = false;
    async function initClubFolder() {
      if (!isLocalFileProtocol()) {
        const hosted = await loadHostedClubConfig();
        if (cancelled) return;
        if (hosted) {
          setClubFolder(hosted);
          if (hosted.config) {
            saveConfig(hosted.config);
            setConfig(hosted.config);
            setDraftConfig(hosted.config);
          }
          return;
        }
      }
      const restored = await restorePersistedClubFolder();
      if (cancelled) return;
      if (restored) {
        setClubFolder(restored);
        if (restored.config) {
          saveConfig(restored.config);
          setConfig(restored.config);
          setDraftConfig(restored.config);
        }
        return;
      }
      if (!isLocalFileProtocol()) {
        const clubs = await listHostedClubs();
        if (cancelled) return;
        if (clubs.length > 0) {
          setHostedClubs(clubs);
          setShowClubPicker(true);
        }
      }
    }
    void initClubFolder();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSelectHostedClub(slug: string): Promise<void> {
    const loaded = await loadHostedClubConfig(slug);
    if (!loaded) return;
    revokeFolderAssetUrls(clubFolder);
    setClubFolder(loaded);
    if (loaded.config) {
      saveConfig(loaded.config);
      setConfig(loaded.config);
      setDraftConfig(loaded.config);
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('club', slug);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
    setShowClubPicker(false);
  }

  async function handleOpenClubFolder(): Promise<OpenedClubFolder> {
    const nextFolder = await openClubFolder(config);
    if (nextFolder.handle) {
      await persistFolderHandle(nextFolder.handle);
    }
    revokeFolderAssetUrls(clubFolder);
    setClubFolder(nextFolder);
    if (nextFolder.config) {
      saveConfig(nextFolder.config);
      setConfig(nextFolder.config);
      setDraftConfig(nextFolder.config);
    }
    return nextFolder;
  }

  function handleResetConfig() {
    clearSavedConfig();
    void clearPersistedFolderHandle();
    revokeFolderAssetUrls(clubFolder);
    setClubFolder(null);
    setConfig(EMPTY_CONFIG);
    setDraftConfig(EMPTY_CONFIG);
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
            title={
              draftConfig !== config ? 'Config (unsaved changes)' : 'Config'
            }
          >
            Config{draftConfig !== config ? ' ●' : ''}
          </button>
        </div>
      </nav>

      <main className="main-content">
        <div style={{ display: mode === 'config' ? 'flex' : 'none', flexDirection: 'column', flex: 1 }}>
          <ConfigMode
            key={
              clubFolder
                ? `${clubFolder.isHosted ? 'hosted' : 'local'}:${clubFolder.folderName}`
                : 'none'
            }
            config={config}
            activeFolderName={clubFolder?.folderName}
            photoUrls={clubFolder?.photoUrls ?? {}}
            onOpenFolder={handleOpenClubFolder}
            onDraftChange={setDraftConfig}
            onSave={handleSaveConfig}
            onReset={handleResetConfig}
          />
        </div>
        {mode === 'grid' && (
          <GridMode
            key={`grid-${meetResetEpoch}`}
            config={draftConfig}
            photoUrls={clubFolder?.photoUrls ?? {}}
            onSaveConfig={handleSaveConfig}
            onResetMeet={handleResetEventRoles}
          />
        )}
        {mode === 'list' && (
          <ListMode
            key={`list-${meetResetEpoch}`}
            config={draftConfig}
            onResetMeet={handleResetEventRoles}
          />
        )}
      </main>

      {showClubPicker && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="club-picker-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowClubPicker(false);
          }}
        >
          <div
            className="modal-card"
            style={{ maxWidth: '420px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 id="club-picker-title">Select a Club</h2>
              <button
                type="button"
                className="modal-close-btn"
                aria-label="Close"
                onClick={() => setShowClubPicker(false)}
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <p className="muted" style={{ marginTop: 0 }}>
                Choose a hosted club configuration or open a local club folder.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {hostedClubs.map((slug) => (
                  <button
                    key={slug}
                    type="button"
                    className="primary"
                    onClick={() => void handleSelectHostedClub(slug)}
                  >
                    {slug}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setShowClubPicker(false);
                    void handleOpenClubFolder();
                  }}
                >
                  Open Local Folder…
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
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
            <div className="modal-header">
              <h2 id="new-day-confirm-title">Start a New Day?</h2>
              <button
                type="button"
                className="modal-close-btn"
                aria-label="Close"
                onClick={() => setShowNewDayConfirm(false)}
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <p className="muted">
                This clears all meet-day event statuses, timers, queue overrides, assigned KOs,
                ephemeral added/removed events, and Venue Role assignments for{' '}
                <strong>{config.club.name}</strong>. Your saved club configuration and programmes are
                not affected.
              </p>
            </div>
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
          <div className="modal-card" style={{ maxWidth: '720px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="event-roles-dir-title">Venue Roles (Today)</h2>
              <button
                type="button"
                className="modal-close-btn"
                aria-label="Close"
                onClick={() => setShowEventRolesModal(false)}
              >
                ×
              </button>
            </div>
            <div className="modal-body">
            <p className="muted">
              Pick from your People directory or type any ad-hoc volunteer name for today.
            </p>
            {(config.eventRoles ?? []).length === 0 ? (
              <p className="field-hint">
                No venue roles configured yet. Add them in Config → Venue Roles.
              </p>
            ) : (
              (() => {
                const roles = config.eventRoles ?? [];
                const activeRole =
                  focusedEventRole && roles.includes(focusedEventRole)
                    ? focusedEventRole
                    : roles[0];
                const activeName = eventRoleAssignments[activeRole] ?? '';
                const activePerson = (config.people ?? []).find(
                  (pe) => pe.name.trim().toLowerCase() === activeName.trim().toLowerCase(),
                );
                const activePhotoUrl = activePerson?.photoFile
                  ? clubFolder?.photoUrls[activePerson.photoFile]
                  : undefined;
                return (
                  <div style={{ display: 'flex', gap: '1.25rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                    <div
                      style={{
                        width: '220px',
                        flexShrink: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.4rem',
                        alignItems: 'center',
                        textAlign: 'center',
                      }}
                    >
                      <strong>{activeRole}</strong>
                      {activePhotoUrl ? (
                        <img
                          src={activePhotoUrl}
                          alt={activePerson?.name || activeRole}
                          className="role-dir-photo"
                        />
                      ) : (
                        <div className="role-dir-photo placeholder">
                          {(activeName || activeRole || '?').slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <strong style={{ fontSize: '0.95rem' }}>
                        {activeName || 'Unassigned'}
                      </strong>
                    </div>
                    <div className="form-grid" style={{ flex: 1, minWidth: '240px', gridTemplateColumns: '1fr' }}>
                      {roles.map((roleName) => {
                        const listId = `event-role-people-${roleName.replace(/\s+/g, '-')}`;
                        const value = eventRoleAssignments[roleName] ?? '';
                        return (
                          <label
                            key={roleName}
                            onClick={() => setFocusedEventRole(roleName)}
                            style={{ cursor: 'pointer' }}
                          >
                            <span
                              style={
                                activeRole === roleName
                                  ? { fontWeight: 700 }
                                  : undefined
                              }
                            >
                              {roleName}
                            </span>
                            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                              <input
                                type="text"
                                style={{ flex: 1 }}
                                list={listId}
                                placeholder="Pick or type volunteer name"
                                value={value}
                                onFocus={() => setFocusedEventRole(roleName)}
                                onChange={(e) => updateEventRoleAssignment(roleName, e.target.value)}
                              />
                              <button
                                type="button"
                                className="small"
                                disabled={!value}
                                title="Clear to see full list"
                                aria-label={`Clear ${roleName}`}
                                onClick={() => updateEventRoleAssignment(roleName, '')}
                              >
                                ×
                              </button>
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
                  </div>
                );
              })()
            )}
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
            style={{
              width: 'fit-content',
              minWidth: '480px',
              maxWidth: '90vw',
              height: '70vh',
              maxHeight: '70vh',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 id="roles-dir-title">Club Roles</h2>
              <button
                type="button"
                className="modal-close-btn"
                aria-label="Close"
                onClick={() => setShowRolesModal(false)}
              >
                ×
              </button>
            </div>
            <div className="modal-body">
            {config.roles.length === 0 ? (
              <p className="muted">No roles configured yet. Add them in Config → Club Roles.</p>
            ) : (
              (() => {
                const activeRole =
                  config.roles.find((r) => r.id === expandedRoleId) ?? config.roles[0];
                const person = (config.people ?? []).find((pe) => pe.id === activeRole.personId);
                const photoUrl = person?.photoFile
                  ? clubFolder?.photoUrls[person.photoFile]
                  : undefined;
                const personName = person?.name ?? 'Unassigned';
                return (
                  <div style={{ display: 'flex', gap: '1.25rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                    <div
                      style={{
                        width: '220px',
                        flexShrink: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.45rem',
                        alignItems: 'center',
                        textAlign: 'center',
                      }}
                    >
                      <strong>{activeRole.title}</strong>
                      {photoUrl ? (
                        <img
                          src={photoUrl}
                          alt={personName}
                          className="role-dir-photo"
                          style={{ width: '220px', height: '220px' }}
                        />
                      ) : (
                        <div
                          className="role-dir-photo placeholder"
                          style={{ width: '220px', height: '220px' }}
                        >
                          {(personName || activeRole.title || '?').slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <strong style={{ fontSize: '0.95rem' }}>
                        {personName}
                      </strong>
                      {activeRole.responsibilities && activeRole.responsibilities.length > 0 && (
                        <div className="chip-list" style={{ justifyContent: 'center' }}>
                          {activeRole.responsibilities.map((r, i) => (
                            <span key={i} className="chip">
                              {r}
                            </span>
                          ))}
                        </div>
                      )}
                      {activeRole.notes && <div className="field-hint">{activeRole.notes}</div>}
                    </div>
                    <div
                      style={{
                        flex: 1,
                        minWidth: '240px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.4rem',
                      }}
                    >
                      {config.roles.map((role) => {
                        const rPerson = (config.people ?? []).find(
                          (pe) => pe.id === role.personId,
                        );
                        const isSelected = role.id === activeRole.id;
                        return (
                          <button
                            key={role.id}
                            type="button"
                            className={isSelected ? 'primary' : ''}
                            onClick={() => setExpandedRoleId(role.id)}
                            style={{
                              display: 'flex',
                              justifyContent: 'flex-start',
                              alignItems: 'center',
                              gap: '0.6rem',
                              textAlign: 'left',
                              padding: '0.6rem 0.85rem',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            <strong>{role.title}</strong>
                            <span style={{ opacity: isSelected ? 0.9 : 0.7, fontSize: '0.88rem' }}>
                              {rPerson?.name ?? 'Unassigned'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()
            )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
