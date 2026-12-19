export type EventStatus = 'pending' | 'first_call' | 'active' | 'complete';

export interface ScheduledState {
  status: EventStatus;
  firstCallAt?: number;
  activatedAt?: number;
  completedAt?: number;
  siteId?: string;
  officialName?: string;
}

export type MeetStateMap = Record<string, ScheduledState>;

export function meetStorageKey(clubShortCode: string, programmeId: string): string {
  return `eventtracker:meet:${clubShortCode.toLowerCase()}:${programmeId}`;
}

export function loadMeetState(clubShortCode: string, programmeId: string): MeetStateMap {
  try {
    const raw = localStorage.getItem(meetStorageKey(clubShortCode, programmeId));
    return raw ? (JSON.parse(raw) as MeetStateMap) : {};
  } catch {
    return {};
  }
}

export function saveMeetState(
  clubShortCode: string,
  programmeId: string,
  state: MeetStateMap,
): void {
  try {
    localStorage.setItem(meetStorageKey(clubShortCode, programmeId), JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatCountdown(remainingMs: number): string {
  const isOverdue = remainingMs < 0;
  const totalSeconds = Math.floor(Math.abs(remainingMs) / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${isOverdue ? '-' : ''}${mins}:${secs.toString().padStart(2, '0')}`;
}

export function pendingOrderStorageKey(clubShortCode: string, programmeId: string): string {
  return `eventtracker:pendingOrder:${clubShortCode.toLowerCase()}:${programmeId}`;
}

export function loadPendingOrder(clubShortCode: string, programmeId: string): string[] {
  try {
    const raw = localStorage.getItem(pendingOrderStorageKey(clubShortCode, programmeId));
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function savePendingOrder(
  clubShortCode: string,
  programmeId: string,
  order: string[],
): void {
  try {
    localStorage.setItem(pendingOrderStorageKey(clubShortCode, programmeId), JSON.stringify(order));
  } catch {
    // ignore storage errors
  }
}

export function clearPendingOrder(clubShortCode: string, programmeId: string): void {
  try {
    localStorage.removeItem(pendingOrderStorageKey(clubShortCode, programmeId));
  } catch {
    // ignore storage errors
  }
}

export function assignedOfficialsStorageKey(clubShortCode: string, programmeId: string): string {
  return `eventtracker:officials:${clubShortCode.toLowerCase()}:${programmeId}`;
}

export function loadAssignedOfficials(
  clubShortCode: string,
  programmeId: string,
): Record<string, string> {
  try {
    const raw = localStorage.getItem(assignedOfficialsStorageKey(clubShortCode, programmeId));
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveAssignedOfficials(
  clubShortCode: string,
  programmeId: string,
  map: Record<string, string>,
): void {
  try {
    localStorage.setItem(assignedOfficialsStorageKey(clubShortCode, programmeId), JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function sortPendingEvents<
  TEv extends { id: string; ageGroupId: string; eventCategoryId: string },
  TAg extends { id: string; priority: number },
  TCat extends { id: string; priority: number; agePriorityDirection?: 'normal' | 'reverse' },
>(
  events: TEv[],
  ageGroups: TAg[],
  categories: TCat[],
  manualOrder: string[],
  unavailableCategoryIds?: Set<string>,
): TEv[] {
  const rankMap = new Map<string, number>();
  manualOrder.forEach((id, idx) => rankMap.set(id, idx));

  return events.slice().sort((a, b) => {
    const rankA = rankMap.get(a.id);
    const rankB = rankMap.get(b.id);
    if (rankA !== undefined && rankB !== undefined) return rankA - rankB;
    if (rankA !== undefined) return -1;
    if (rankB !== undefined) return 1;

    const unavailA = unavailableCategoryIds?.has(a.eventCategoryId) ? 1 : 0;
    const unavailB = unavailableCategoryIds?.has(b.eventCategoryId) ? 1 : 0;
    if (unavailA !== unavailB) return unavailA - unavailB;

    const catA = categories.find((c) => c.id === a.eventCategoryId);
    const catB = categories.find((c) => c.id === b.eventCategoryId);
    const catDiff = (catA?.priority ?? 999) - (catB?.priority ?? 999);
    if (catDiff !== 0) return catDiff;

    const agA = ageGroups.find((g) => g.id === a.ageGroupId);
    const agB = ageGroups.find((g) => g.id === b.ageGroupId);
    const dir = catA?.agePriorityDirection === 'reverse' ? -1 : 1;
    return ((agA?.priority ?? 999) - (agB?.priority ?? 999)) * dir;
  });
}

export function deferEventPastTopN(orderedIds: string[], eventId: string, topN = 3): string[] {
  const next = orderedIds.filter((id) => id !== eventId);
  const insertAt = Math.min(topN, next.length);
  next.splice(insertAt, 0, eventId);
  return next;
}
