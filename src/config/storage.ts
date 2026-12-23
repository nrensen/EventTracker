import type { ClubConfig } from '../types/config';
import { validateClubConfigJson } from './validateConfig';

export const EMPTY_CONFIG: ClubConfig = {
  schemaVersion: 2,
  club: {
    name: '',
    code: '',
  },
  people: [],
  roles: [],
  eventRoles: [],
  ageGroups: [],
  sites: [],
  events: [],
  ageEvents: [],
  programmes: [],
  schedulingRules: {
    firstToSecondCallSeconds: 300,
    defaultEnduranceCooldownMinutes: 15,
    agePriorityWeight: 1,
    durationWeight: 1,
    maxHints: 3,
  },
};

const STORAGE_KEY = 'eventtracker:config:v2';
const SELECTED_CLUB_KEY = 'eventtracker:selectedClubId';

export function loadSavedConfig(): ClubConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_CONFIG;
    const result = validateClubConfigJson(raw);
    if (result.valid && result.config) return result.config;
    const parsed = JSON.parse(raw) as ClubConfig;
    if (parsed && typeof parsed === 'object' && parsed.club && Array.isArray(parsed.ageEvents)) {
      return parsed;
    }
    return EMPTY_CONFIG;
  } catch {
    return EMPTY_CONFIG;
  }
}

export function saveConfig(config: ClubConfig): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config, null, 2));
  saveSelectedClubId(config.club.code);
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

const SELECTED_PROGRAMME_KEY = 'eventtracker:selectedProgrammeId';

export function loadSelectedProgrammeId(): string | null {
  try {
    return localStorage.getItem(SELECTED_PROGRAMME_KEY);
  } catch {
    return null;
  }
}

export function saveSelectedProgrammeId(programmeId: string): void {
  try {
    localStorage.setItem(SELECTED_PROGRAMME_KEY, programmeId);
  } catch {
    // ignore storage errors
  }
}
