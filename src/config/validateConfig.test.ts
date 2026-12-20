import { describe, expect, it } from 'vitest';
import { SAMPLE_CONFIG } from './sampleConfig';
import { validateClubConfig, validateClubConfigJson } from './validateConfig';

describe('validateClubConfig', () => {
  it('accepts the built-in SAMPLE_CONFIG', () => {
    const result = validateClubConfig(SAMPLE_CONFIG);
    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
    expect(result.config?.club.code).toBe('SAC');
  });

  it('rejects invalid JSON syntax', () => {
    const result = validateClubConfigJson('{ bad json');
    expect(result.valid).toBe(false);
    expect(result.issues[0]?.message).toContain('Invalid JSON');
  });

  it('flags unknown foreign keys in ageEvents and programmes', () => {
    const bad = {
      ...SAMPLE_CONFIG,
      ageEvents: [
        {
          id: 'bad_ev',
          eventId: 'missing_cat',
          ageGroupId: 'missing_ag',
          estimatedMinutes: 10,
          isEndurance: false,
        },
      ],
      programmes: [{ id: 'p1', name: 'P1', ageEventIds: ['missing_ev'] }],
    };

    const result = validateClubConfig(bad);
    expect(result.valid).toBe(false);
    const paths = result.issues.map((i) => i.path);
    expect(paths).toContain('ageEvents[0].eventId');
    expect(paths).toContain('ageEvents[0].ageGroupId');
    expect(paths).toContain('programmes[0].ageEventIds[0]');
  });

  it('rejects duplicate IDs within a section', () => {
    const bad = {
      ...SAMPLE_CONFIG,
      ageGroups: [
        { id: 'u7m', label: 'U7M', priority: 1 },
        { id: 'u7m', label: 'U7M dup', priority: 1 },
      ],
    };

    const result = validateClubConfig(bad);
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.message.includes('Duplicate id "u7m"'))).toBe(true);
  });

  it('rejects duplicate ageGroup + eventCategory pairs in ageEvents', () => {
    const bad = {
      ...SAMPLE_CONFIG,
      ageEvents: [
        ...SAMPLE_CONFIG.ageEvents,
        {
          id: 'dup_u7m_100m',
          eventId: '100m',
          ageGroupId: 'u7m',
          estimatedMinutes: 8,
          isEndurance: false,
        },
      ],
    };

    const result = validateClubConfig(bad);
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.message.includes('Duplicate event'))).toBe(true);
  });

  it('rejects duplicate age group labels and category names (case-insensitive)', () => {
    const bad = {
      ...SAMPLE_CONFIG,
      ageGroups: [
        ...SAMPLE_CONFIG.ageGroups,
        { id: 'u7m_dup_label', label: 'u7m', priority: 1 },
      ],
      events: [
        ...SAMPLE_CONFIG.events,
        { id: 'discus_dup', name: 'discus', abbreviation: 'D2', priority: 1, siteIds: [] },
      ],
    };

    const result = validateClubConfig(bad);
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.message.includes('duplicate age group label'))).toBe(true);
    expect(result.issues.some((i) => i.message.includes('duplicate category name'))).toBe(true);
  });
});
