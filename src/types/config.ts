export interface ClubTheme {
  primary?: string;
  secondary?: string;
  firstCallColor?: string;
  firstCallOverdueColor?: string;
  activeColor?: string;
  completeColor?: string;
}

export interface ClubDetails {
  name: string;
  shortCode: string;
  dedication?: string;
  theme?: ClubTheme;
}

export interface KeyPosition {
  id: string;
  title: string;
  name: string;
  photoFile?: string;
  responsibilities?: string[];
  notes?: string;
}

export interface AgeGroup {
  id: string;
  label: string;
  sortOrder: number;
  priority: number;
}

export interface Site {
  id: string;
  name: string;
  description?: string;
}

export interface KeyOfficial {
  role: string;
  personName?: string;
  notes?: string;
}

export type AgePriorityDirection = 'normal' | 'reverse';

export interface EventCategory {
  id: string;
  name: string;
  abbreviation: string;
  sortOrder: number;
  priority: number;
  agePriorityDirection?: AgePriorityDirection;
  siteIds: string[];
  keyOfficials?: KeyOfficial[];
}

export interface ClubRecord {
  holder: string;
  mark: string;
  year?: number | string;
}

export interface EventDefinition {
  id: string;
  eventCategoryId: string;
  ageGroupId: string;
  estimatedMinutes: number;
  isEndurance: boolean;
  cooldownMinutes?: number;
  siteIds?: string[];
  record?: ClubRecord;
  technicalNotes?: string;
}

export interface Programme {
  id: string;
  name: string;
  eventIds: string[];
}

export interface SequencingHint {
  eventCategoryId?: string;
  siteId?: string;
  order: 'youngest_to_oldest' | 'oldest_to_youngest';
}

export interface SchedulingRules {
  firstToSecondCallSeconds: number;
  secondCallEscalationSeconds?: number;
  defaultEnduranceCooldownMinutes: number;
  agePriorityWeight: number;
  durationWeight: number;
  sequencingHints?: SequencingHint[];
}

export interface ClubConfig {
  schemaVersion: 2;
  club: ClubDetails;
  keyPositions: KeyPosition[];
  ageGroups: AgeGroup[];
  sites: Site[];
  eventCategories: EventCategory[];
  events: EventDefinition[];
  programmes: Programme[];
  schedulingRules: SchedulingRules;
}

export type AppMode = 'grid' | 'list' | 'config';

export interface ValidationIssue {
  path: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  config?: ClubConfig;
  issues: ValidationIssue[];
}
