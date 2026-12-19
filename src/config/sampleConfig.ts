import type { ClubConfig } from '../types/config';

export const SAMPLE_CONFIG: ClubConfig = {
  schemaVersion: 2,
  club: {
    name: 'Sample Athletics Club',
    shortCode: 'SAC',
    dedication: 'Built in honour of Gemma',
    theme: {
      primary: '#1d4ed8',
      secondary: '#f59e0b',
    },
  },
  keyPositions: [
    {
      id: 'president',
      title: 'President',
      name: 'Alex Taylor',
      photoFile: 'president.jpg',
      responsibilities: ['general', 'complaints', 'policy'],
      notes: 'Usually near the announcer tent.',
    },
    {
      id: 'registrar',
      title: 'Registrar',
      name: 'Sam Jordan',
      responsibilities: ['registrations', 'age groups', 'transfers'],
    },
  ],
  ageGroups: [
    { id: 'u7m', label: 'U7M', sortOrder: 1, priority: 1 },
    { id: 'u7f', label: 'U7F', sortOrder: 2, priority: 1 },
    { id: 'u11m', label: 'U11M', sortOrder: 3, priority: 2 },
    { id: 'u11f', label: 'U11F', sortOrder: 4, priority: 2 },
  ],
  sites: [
    { id: 'short_track', name: 'Short Track', description: 'Straight track' },
    { id: 'lj_pit_1', name: 'Long Jump Pit 1', description: 'Sand pit' },
    { id: 'discus_cage', name: 'Discus Cage', description: 'Enclosed safety cage' },
    { id: 'discus_ring', name: 'Discus Ring (Open)', description: 'Open cageless ring' },
  ],
  eventCategories: [
    {
      id: '100m',
      name: '100m',
      abbreviation: '100',
      sortOrder: 1,
      priority: 2,
      siteIds: ['short_track'],
      keyOfficials: [{ role: 'Starter', notes: 'Check wind gauge if applicable.' }],
    },
    {
      id: 'long_jump',
      name: 'Long Jump',
      abbreviation: 'LJ',
      sortOrder: 2,
      priority: 1,
      siteIds: ['lj_pit_1'],
    },
    {
      id: 'discus',
      name: 'Discus',
      abbreviation: 'D',
      sortOrder: 3,
      priority: 1,
      siteIds: ['discus_cage', 'discus_ring'],
      keyOfficials: [{ role: 'Chief Throw Official', notes: 'Cage required for older groups.' }],
    },
  ],
  events: [
    {
      id: 'u7m_100m',
      eventCategoryId: '100m',
      ageGroupId: 'u7m',
      estimatedMinutes: 8,
      isEndurance: false,
      record: { holder: 'Sample Athlete', mark: '18.2s', year: 2024 },
    },
    {
      id: 'u7f_100m',
      eventCategoryId: '100m',
      ageGroupId: 'u7f',
      estimatedMinutes: 8,
      isEndurance: false,
    },
    {
      id: 'u7m_lj',
      eventCategoryId: 'long_jump',
      ageGroupId: 'u7m',
      estimatedMinutes: 25,
      isEndurance: false,
      technicalNotes: 'Use 0.5m x 1m mat.',
    },
    {
      id: 'u11m_discus',
      eventCategoryId: 'discus',
      ageGroupId: 'u11m',
      estimatedMinutes: 25,
      isEndurance: false,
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
    secondCallEscalationSeconds: 90,
    defaultEnduranceCooldownMinutes: 20,
    agePriorityWeight: 10,
    durationWeight: 5,
    sequencingHints: [],
  },
};
