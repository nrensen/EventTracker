import type { ClubConfig } from '../types/config';

export const SAMPLE_CONFIG: ClubConfig = {
  schemaVersion: 2,
  club: {
    name: 'Sample Athletics Club',
    code: 'SAC',
    dedication: 'Built in honour of Gemma',
    theme: {
      primary: '#1d4ed8',
      secondary: '#f59e0b',
    },
  },
  people: [
    {
      id: 'alex_taylor',
      name: 'Alex Taylor',
      photoFile: 'president.jpg',
      notes: 'Usually near the announcer tent.',
    },
    {
      id: 'sam_jordan',
      name: 'Sam Jordan',
    },
  ],
  roles: [
    {
      id: 'president',
      title: 'President',
      personId: 'alex_taylor',
      responsibilities: ['general', 'complaints', 'policy'],
      notes: 'Usually near the announcer tent.',
    },
    {
      id: 'registrar',
      title: 'Registrar',
      personId: 'sam_jordan',
      responsibilities: ['registrations', 'age groups', 'transfers'],
    },
  ],
  ageGroups: [
    { id: 'u7m', label: 'U7M', priority: 1 },
    { id: 'u7f', label: 'U7F', priority: 1 },
    { id: 'u11m', label: 'U11M', priority: 2 },
    { id: 'u11f', label: 'U11F', priority: 2 },
  ],
  sites: [
    {
      id: 'short_track',
      name: 'Short Track',
      description: 'Straight track',
      keyOfficials: [{ role: 'Starter', notes: 'Check wind gauge if applicable.' }],
    },
    { id: 'lj_pit_1', name: 'Long Jump Pit 1', description: 'Sand pit' },
    {
      id: 'discus_cage',
      name: 'Discus Cage',
      description: 'Enclosed safety cage',
      keyOfficials: [{ role: 'Chief Throw Official', notes: 'Required for older groups.' }],
    },
    { id: 'discus_ring', name: 'Discus Ring (Open)', description: 'Open cageless ring' },
  ],
  eventCategories: [
    {
      id: '100m',
      name: '100m',
      abbreviation: '100',
      priority: 2,
      siteIds: ['short_track'],
    },
    {
      id: 'long_jump',
      name: 'Long Jump',
      abbreviation: 'LJ',
      priority: 1,
      siteIds: ['lj_pit_1'],
    },
    {
      id: 'discus',
      name: 'Discus',
      abbreviation: 'D',
      priority: 1,
      siteIds: ['discus_cage', 'discus_ring'],
    },
  ],
  events: [
    {
      id: 'u7m_100m',
      eventCategoryId: '100m',
      ageGroupId: 'u7m',
      estimatedMinutes: 8,
    },
    {
      id: 'u7f_100m',
      eventCategoryId: '100m',
      ageGroupId: 'u7f',
      estimatedMinutes: 8,
    },
    {
      id: 'u7m_lj',
      eventCategoryId: 'long_jump',
      ageGroupId: 'u7m',
      estimatedMinutes: 25,
      technicalNotes: 'Use 0.5m x 1m mat.',
    },
    {
      id: 'u11m_discus',
      eventCategoryId: 'discus',
      ageGroupId: 'u11m',
      estimatedMinutes: 25,
      technicalNotes: '500g discus.',
      siteIds: ['discus_cage'],
    },
  ],
  programmes: [
    {
      id: 'prog_1',
      name: 'Programme 1',
      eventIds: ['u7m_100m', 'u7f_100m', 'u7m_lj', 'u11m_discus'],
    },
  ],
  schedulingRules: {
    firstToSecondCallSeconds: 120,
    defaultEnduranceCooldownMinutes: 20,
    agePriorityWeight: 10,
    durationWeight: 5,
    maxHints: 3,
    sequencingHints: [],
  },
};
