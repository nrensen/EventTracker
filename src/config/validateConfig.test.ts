import { describe, expect, it } from 'vitest';
import { SAMPLE_CONFIG } from './sampleConfig';
import { validateClubConfig, validateClubConfigJson } from './validateConfig';

describe('validateClubConfig', () => {
  it('accepts the built-in SAMPLE_CONFIG', () => {
    const result = validateClubConfig(SAMPLE_CONFIG);
    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
    expect(result.config?.club.shortCode).toBe('SAC');
  });

  it('rejects invalid JSON syntax', () => {
    const result = validateClubConfigJson('{ bad json');
    expect(result.valid).toBe(false);
    expect(result.issues[0]?.message).toContain('Invalid JSON');
  });

  it('flags unknown foreign keys in events and programmes', () => {
    const bad = {
      ...SAMPLE_CONFIG,
      events: [
        {
          id: 'bad_ev',
          eventCategoryId: 'missing_cat',
          ageGroupId: 'missing_ag',
          estimatedMinutes: 10,
          isEndurance: false,
        },
      ],
      programmes: [{ id: 'p1', name: 'P1', eventIds: ['missing_ev'] }],
    };

    const result = validateClubConfig(bad);
    expect(result.valid).toBe(false);
    const paths = result.issues.map((i) => i.path);
    expect(paths).toContain('events[0].eventCategoryId');
    expect(paths).toContain('events[0].ageGroupId');
    expect(paths).toContain('programmes[0].eventIds[0]');
  });

  it('rejects duplicate IDs within a section', () => {
    const bad = {
      ...SAMPLE_CONFIG,
      ageGroups: [
        { id: 'u7m', label: 'U7M', sortOrder: 1, priority: 1 },
        { id: 'u7m', label: 'U7M dup', sortOrder: 2, priority: 1 },
      ],
    };

    const result = validateClubConfig(bad);
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.message.includes('Duplicate id "u7m"'))).toBe(true);
  });

  it('rejects duplicate ageGroup + eventCategory pairs in events', () => {
    const bad = {
      ...SAMPLE_CONFIG,
      events: [
        ...SAMPLE_CONFIG.events,
        {
          id: 'dup_u7m_100m',
          eventCategoryId: '100m',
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
        { id: 'u7m_dup_label', label: 'u7m', sortOrder: 99, priority: 1 },
      ],
      eventCategories: [
        ...SAMPLE_CONFIG.eventCategories,
        { id: 'discus_dup', name: 'discus', abbreviation: 'D2', priority: 1, siteIds: [] },
      ],
    };

    const result = validateClubConfig(bad);
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.message.includes('duplicate age group label'))).toBe(true);
    expect(result.issues.some((i) => i.message.includes('duplicate category name'))).toBe(true);
  });
});
