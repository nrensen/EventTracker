import type { ClubConfig } from '../types/config';
import { validateClubConfigJson } from './validateConfig';

export interface OpenedClubFolder {
  folderName: string;
  handle: FileSystemDirectoryHandle;
  rawConfigJson: string;
  config?: ClubConfig;
  validationErrorCount: number;
  logoUrl?: string;
  photoUrls: Record<string, string>;
  isNewFolder: boolean;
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
  for (const candidate of LOGO_CANDIDATES) {
    logoUrl = await tryReadFileAsObjectUrl(handle, candidate);
    if (logoUrl) break;
  }

  const photoUrls: Record<string, string> = {};
  if (validation.valid && validation.config) {
    try {
      const photosDir = await handle.getDirectoryHandle('photos');
      for (const pos of validation.config.keyPositions) {
        if (!pos.photoFile) continue;
        const url = await tryReadFileAsObjectUrl(photosDir, pos.photoFile);
        if (url) {
          photoUrls[pos.photoFile] = url;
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

export function revokeFolderAssetUrls(folder: OpenedClubFolder | null): void {
  if (!folder) return;
  if (folder.logoUrl) {
    URL.revokeObjectURL(folder.logoUrl);
  }
  for (const url of Object.values(folder.photoUrls)) {
    URL.revokeObjectURL(url);
  }
}
