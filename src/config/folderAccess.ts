import type { ClubConfig } from '../types/config';
import { validateClubConfigJson } from './validateConfig';

export interface OpenedClubFolder {
  folderName: string;
  handle?: FileSystemDirectoryHandle;
  rawConfigJson: string;
  config?: ClubConfig;
  validationErrorCount: number;
  logoUrl?: string;
  photoUrls: Record<string, string>;
  isNewFolder: boolean;
  isHosted?: boolean;
}

const LOGO_CANDIDATES = ['logo.png', 'logo.svg', 'logo.jpg', 'logo.jpeg', 'logo.webp'];

type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
};

export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function';
}

export function isLocalFileProtocol(): boolean {
  return typeof window !== 'undefined' && window.location.protocol === 'file:';
}

async function tryReadFileAsObjectUrl(
  dir: FileSystemDirectoryHandle,
  fileName: string,
): Promise<string | undefined> {
  try {
    const fileHandle = await dir.getFileHandle(fileName);
    const file = await fileHandle.getFile();
    return URL.createObjectURL(file);
  } catch {
    return undefined;
  }
}

export async function openClubFolder(fallbackConfig: ClubConfig): Promise<OpenedClubFolder> {
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker;
  if (!picker) {
    throw new Error('This browser does not support opening local folders directly. Use Import / Export JSON instead.');
  }

  const handle = await picker({ mode: 'readwrite' });

  let rawConfigJson = '';
  let isNewFolder = false;
  try {
    const configHandle = await handle.getFileHandle('config.json');
    const configFile = await configHandle.getFile();
    rawConfigJson = await configFile.text();
  } catch {
    rawConfigJson = JSON.stringify(fallbackConfig, null, 2);
    await saveConfigToFolder(handle, fallbackConfig);
    isNewFolder = true;
  }

  const validation = validateClubConfigJson(rawConfigJson);

  let logoUrl: string | undefined;
  const configuredLogo = validation.config?.club.logoFile?.trim();
  const logoCandidates = configuredLogo
    ? [configuredLogo, ...LOGO_CANDIDATES.filter((c) => c !== configuredLogo)]
    : LOGO_CANDIDATES;
  for (const candidate of logoCandidates) {
    logoUrl = await tryReadFileAsObjectUrl(handle, candidate);
    if (logoUrl) break;
  }

  const photoUrls: Record<string, string> = {};
  if (validation.valid && validation.config) {
    try {
      const photosDir = await handle.getDirectoryHandle('photos');
      for (const person of validation.config.people ?? []) {
        if (!person.photoFile) continue;
        const url = await tryReadFileAsObjectUrl(photosDir, person.photoFile);
        if (url) {
          photoUrls[person.photoFile] = url;
        }
      }
    } catch {
      // photos/ folder is optional
    }
  }

  return {
    folderName: handle.name,
    handle,
    rawConfigJson,
    config: validation.config,
    validationErrorCount: validation.issues.length,
    logoUrl,
    photoUrls,
    isNewFolder,
  };
}

export async function saveConfigToFolder(
  handle: FileSystemDirectoryHandle,
  config: ClubConfig,
): Promise<void> {
  const json = JSON.stringify(config, null, 2);
  if (!json) {
    throw new Error('Failed to serialize config to JSON.');
  }
  const fileHandle = await handle.getFileHandle('config.json', { create: true });
  const writable = await fileHandle.createWritable();
  try {
    await writable.write(new Blob([json], { type: 'application/json' }));
    await writable.close();
  } catch (err) {
    await writable.abort();
    throw err;
  }
}

export async function listHostedClubs(): Promise<string[]> {
  if (typeof window === 'undefined' || isLocalFileProtocol()) return [];
  try {
    const res = await fetch('clubs/index.json', { cache: 'no-cache' });
    if (!res.ok) return [];
    const data = (await res.json()) as unknown;
    return Array.isArray(data) ? data.filter((s): s is string => typeof s === 'string' && s.trim().length > 0) : [];
  } catch {
    return [];
  }
}

export async function loadHostedClubConfig(clubSlug?: string): Promise<OpenedClubFolder | null> {
  if (typeof window === 'undefined' || isLocalFileProtocol()) return null;
  const params = new URLSearchParams(window.location.search);
  const slug = (clubSlug ?? params.get('club') ?? '').trim();
  if (!slug) return null;

  const base = `clubs/${encodeURIComponent(slug)}`;
  try {
    const res = await fetch(`${base}/config.json`, { cache: 'no-cache' });
    if (!res.ok) return null;
    const rawConfigJson = await res.text();
    const validation = validateClubConfigJson(rawConfigJson);
    const configuredLogo = validation.config?.club.logoFile?.trim();
    const logoUrl = configuredLogo ? `${base}/${encodeURIComponent(configuredLogo)}` : undefined;
    const photoUrls: Record<string, string> = {};
    if (validation.config) {
      for (const person of validation.config.people ?? []) {
        if (!person.photoFile) continue;
        photoUrls[person.photoFile] = `${base}/photos/${encodeURIComponent(person.photoFile)}`;
      }
    }
    return {
      folderName: slug,
      rawConfigJson,
      config: validation.config,
      validationErrorCount: validation.issues.length,
      logoUrl,
      photoUrls,
      isNewFolder: false,
      isHosted: true,
    };
  } catch {
    return null;
  }
}

export function revokeFolderAssetUrls(folder: OpenedClubFolder | null): void {
  if (!folder) return;
  if (folder.logoUrl) {
    URL.revokeObjectURL(folder.logoUrl);
  }
  for (const url of Object.values(folder.photoUrls)) {
    URL.revokeObjectURL(url);
  }
}

const HANDLE_DB_NAME = 'eventtracker:handles';
const HANDLE_STORE_NAME = 'folders';
const LAST_FOLDER_KEY = 'lastClubFolder';

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(HANDLE_DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(HANDLE_STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function persistFolderHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE_NAME, 'readwrite');
      tx.objectStore(HANDLE_STORE_NAME).put(handle, LAST_FOLDER_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore IndexedDB errors
  }
}

export async function clearPersistedFolderHandle(): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE_NAME, 'readwrite');
      tx.objectStore(HANDLE_STORE_NAME).delete(LAST_FOLDER_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore IndexedDB errors
  }
}

export async function restorePersistedClubFolder(): Promise<OpenedClubFolder | null> {
  if (!supportsDirectoryPicker()) return null;
  try {
    const db = await openHandleDb();
    const handle = await new Promise<FileSystemDirectoryHandle | undefined>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE_NAME, 'readonly');
      const req = tx.objectStore(HANDLE_STORE_NAME).get(LAST_FOLDER_KEY);
      req.onsuccess = () => resolve(req.result as FileSystemDirectoryHandle | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!handle) return null;

    const permHandle = handle as FileSystemDirectoryHandle & {
      queryPermission?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
    };
    if (typeof permHandle.queryPermission === 'function') {
      const perm = await permHandle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') return null;
    }

    const configHandle = await handle.getFileHandle('config.json');
    const configFile = await configHandle.getFile();
    const rawConfigJson = await configFile.text();
    const validation = validateClubConfigJson(rawConfigJson);

    let logoUrl: string | undefined;
    const configuredLogo = validation.config?.club.logoFile?.trim();
    const logoCandidates = configuredLogo
      ? [configuredLogo, ...LOGO_CANDIDATES.filter((c) => c !== configuredLogo)]
      : LOGO_CANDIDATES;
    for (const candidate of logoCandidates) {
      logoUrl = await tryReadFileAsObjectUrl(handle, candidate);
      if (logoUrl) break;
    }

    const photoUrls: Record<string, string> = {};
    if (validation.valid && validation.config) {
      try {
        const photosDir = await handle.getDirectoryHandle('photos');
        for (const person of validation.config.people ?? []) {
          if (!person.photoFile) continue;
          const url = await tryReadFileAsObjectUrl(photosDir, person.photoFile);
          if (url) photoUrls[person.photoFile] = url;
        }
      } catch {
        // optional
      }
    }

    return {
      folderName: handle.name,
      handle,
      rawConfigJson,
      config: validation.config,
      validationErrorCount: validation.issues.length,
      logoUrl,
      photoUrls,
      isNewFolder: false,
    };
  } catch {
    return null;
  }
}
