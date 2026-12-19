import type { ClubConfig } from '../types/config';
import { SAMPLE_CONFIG } from './sampleConfig';
import { validateClubConfigJson } from './validateConfig';

const STORAGE_KEY = 'eventtracker:config:v2';
const SELECTED_CLUB_KEY = 'eventtracker:selectedClubId';

export function loadSavedConfig(): ClubConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return SAMPLE_CONFIG;
    const result = validateClubConfigJson(raw);
    return result.valid && result.config ? result.config : SAMPLE_CONFIG;
  } catch {
    return SAMPLE_CONFIG;
  }
}

export function saveConfig(config: ClubConfig): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config, null, 2));
  saveSelectedClubId(config.club.shortCode);
}

export function clearSavedConfig(): void {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(SELECTED_CLUB_KEY);
}

export function loadSelectedClubId(): string | null {
  try {
    return localStorage.getItem(SELECTED_CLUB_KEY);
  } catch {
    return null;
  }
}

export function saveSelectedClubId(clubId: string): void {
  try {
    localStorage.setItem(SELECTED_CLUB_KEY, clubId);
  } catch {
    // ignore storage errors
  }
}
