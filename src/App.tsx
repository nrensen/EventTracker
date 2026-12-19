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
import { GridMode } from './components/GridMode';
import { ListMode } from './components/ListMode';

export function App() {
  const [config, setConfig] = useState<ClubConfig>(() => loadSavedConfig());
  const [mode, setMode] = useState<AppMode>('grid');
  const [clubFolder, setClubFolder] = useState<OpenedClubFolder | null>(null);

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
            onOpenFolder={handleOpenClubFolder}
            onSave={handleSaveConfig}
            onReset={handleResetConfig}
          />
        )}
        {mode === 'grid' && <GridMode config={config} onSaveConfig={handleSaveConfig} />}
        {mode === 'list' && <ListMode config={config} />}
      </main>
    </div>
  );
}
