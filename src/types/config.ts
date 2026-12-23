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
  logoFile?: string;
  dedication?: string;
  theme?: ClubTheme;
}

export interface Person {
  id: string;
  name: string;
  photoFile?: string;
  notes?: string;
}

export interface ClubRole {
  id: string;
  title: string;
  personId?: string;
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
  personIds?: string[];
  notes?: string;
}

export interface SiteNotePage {
  id: string;
  title: string;
  content: string;
}

export interface Site {
  id: string;
  name: string;
  description?: string;
  notes?: string;
  notePages?: SiteNotePage[];
  keyOfficials?: KeyOfficial[];
}

export type AgePriorityDirection = 'normal' | 'reverse';

export interface EventType {
  id: string;
  name: string;
  abbreviation: string;
  priority: number;
  agePriorityDirection?: AgePriorityDirection;
  isEndurance?: boolean;
  siteIds: string[];
}

export interface AgeEvent {
  id: string;
  eventId: string;
  ageGroupId: string;
  estimatedMinutes: number;
  cooldownMinutes?: number;
  siteIds?: string[];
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
  ageEventIds: string[];
  defaultLayout?: Record<string, ProgrammeLayoutEntry>;
  defaultRowOrder?: string[];
}

export interface SequencingHint {
  eventId?: string;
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
  people: Person[];
  roles: ClubRole[];
  eventRoles?: string[];
  ageGroups: AgeGroup[];
  sites: Site[];
  events: EventType[];
  ageEvents: AgeEvent[];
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
