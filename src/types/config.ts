export interface ClubTheme {
  primary?: string;
  secondary?: string;
  firstCallColor?: string;
  firstCallOverdueColor?: string;
  activeColor?: string;
  completeColor?: string;
  wrapCellLabels?: boolean;
}

export interface ClubDetails {
  name: string;
  code: string;
  dedication?: string;
  theme?: ClubTheme;
}

export interface ClubRole {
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
  priority: number;
}

export interface KeyOfficial {
  role: string;
  personName?: string;
  candidates?: string[];
  notes?: string;
}

export interface Site {
  id: string;
  name: string;
  description?: string;
  keyOfficials?: KeyOfficial[];
}

export type AgePriorityDirection = 'normal' | 'reverse';

export interface EventCategory {
  id: string;
  name: string;
  abbreviation: string;
  priority: number;
  agePriorityDirection?: AgePriorityDirection;
  isEndurance?: boolean;
  siteIds: string[];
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
  cooldownMinutes?: number;
  siteIds?: string[];
  record?: ClubRecord;
  technicalNotes?: string;
}

export interface ProgrammeLayoutEntry {
  siteId: string;
  row: number;
}

export interface Programme {
  id: string;
  name: string;
  headerColor?: string;
  eventIds: string[];
  defaultLayout?: Record<string, ProgrammeLayoutEntry>;
  defaultRowOrder?: string[];
}

export interface SequencingHint {
  eventCategoryId?: string;
  siteId?: string;
  order: 'youngest_to_oldest' | 'oldest_to_youngest';
}

export interface SchedulingRules {
  firstToSecondCallSeconds: number;
  defaultEnduranceCooldownMinutes: number;
  agePriorityWeight: number;
  durationWeight: number;
  maxHints?: number;
  sequencingHints?: SequencingHint[];
}

export interface ClubConfig {
  schemaVersion: 2;
  club: ClubDetails;
  roles: ClubRole[];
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
