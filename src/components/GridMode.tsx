import { useEffect, useMemo, useRef, useState } from 'react';
import type { ClubConfig, AgeEvent, ProgrammeLayoutEntry } from '../types/config';
import {
  clearPendingOrder,
  loadAssignedOfficials,
  loadPendingOrder,
  saveAssignedOfficials,
  savePendingOrder,
  sortPendingEvents,
} from '../config/meetState';
import { loadSelectedProgrammeId, saveSelectedProgrammeId } from '../config/storage';
import { MarkdownNotes, getSiteNotePages } from './MarkdownNotes';

type EventStatus = 'pending' | 'first_call' | 'active' | 'complete';
type GridFilter = 'all' | 'remaining' | 'pending' | 'first_call' | 'active';

interface ScheduledState {
  status: EventStatus;
  firstCallAt?: number;
  activatedAt?: number;
  completedAt?: number;
  siteId?: string;
  row?: number;
  officialName?: string;
}

type MeetStateMap = Record<string, ScheduledState>;

interface GridModeProps {
  config: ClubConfig;
  photoUrls?: Record<string, string>;
  onSaveConfig: (next: ClubConfig) => Promise<'folder' | 'localStorage'>;
  onResetMeet?: () => void;
}

const STATUS_LABELS: Record<EventStatus, string> = {
  pending: 'Pending',
  first_call: '1st Call',
  active: 'Active',
  complete: 'Complete',
};

function meetStorageKey(clubShortCode: string, programmeId: string): string {
  return `eventtracker:meet:${clubShortCode.toLowerCase()}:${programmeId}`;
}

function loadMeetState(clubShortCode: string, programmeId: string): MeetStateMap {
  try {
    const raw = localStorage.getItem(meetStorageKey(clubShortCode, programmeId));
    return raw ? (JSON.parse(raw) as MeetStateMap) : {};
  } catch {
    return {};
  }
}

function saveMeetState(clubShortCode: string, programmeId: string, state: MeetStateMap): void {
  try {
    localStorage.setItem(meetStorageKey(clubShortCode, programmeId), JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatClock(timestamp?: number): string {
  if (!timestamp) return '—';
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function GridMode({ config, photoUrls = {}, onSaveConfig, onResetMeet }: GridModeProps) {
  const [selectedProgrammeId, setSelectedProgrammeId] = useState<string>(() => {
    const saved = loadSelectedProgrammeId();
    if (saved && config.programmes.some((p) => p.id === saved)) return saved;
    return config.programmes[0]?.id ?? '';
  });
  const [layoutSavedMessage, setLayoutSavedMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState<GridFilter>('all');
  const [showHints, setShowHints] = useState(false);
  const [meetState, setMeetState] = useState<MeetStateMap>(() =>
    selectedProgrammeId ? loadMeetState(config.club.code, selectedProgrammeId) : {},
  );
  const [pendingOrder, setPendingOrder] = useState<string[]>(() =>
    selectedProgrammeId ? loadPendingOrder(config.club.code, selectedProgrammeId) : [],
  );
  const [assignedOfficials, setAssignedOfficials] = useState<Record<string, string>>(() =>
    selectedProgrammeId ? loadAssignedOfficials(config.club.code, selectedProgrammeId) : {},
  );
  const [showResetMeetConfirm, setShowResetMeetConfirm] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [isGridLocked, setIsGridLocked] = useState<boolean>(() => {
    try {
      return localStorage.getItem('eventtracker:gridLocked') === 'true';
    } catch {
      return false;
    }
  });

  function toggleGridLock() {
    setIsGridLocked((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('eventtracker:gridLocked', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }
  const [saveMode, setSaveMode] = useState<'layout' | 'replace' | 'new'>('layout');
  const [newProgrammeName, setNewProgrammeName] = useState('');
  const [ephemeralAddedIds, setEphemeralAddedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(
        `eventtracker:addedEvents:${config.club.code.toLowerCase()}:${selectedProgrammeId}`,
      );
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [ephemeralRemovedIds, setEphemeralRemovedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(
        `eventtracker:removedEvents:${config.club.code.toLowerCase()}:${selectedProgrammeId}`,
      );
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [showAddRowModal, setShowAddRowModal] = useState(false);
  const [editingOfficialSiteId, setEditingOfficialSiteId] = useState<string | null>(null);
  const [siteModalTab, setSiteModalTab] = useState<string>('officials');
  const [focusedOfficialIdx, setFocusedOfficialIdx] = useState<number>(0);
  const [addEventSlot, setAddEventSlot] = useState<{
    siteId: string;
    row: number;
    ageGroupId: string;
  } | null>(null);
  const [draggedEventId, setDraggedEventId] = useState<string | null>(null);
  const [draggedRowKey, setDraggedRowKey] = useState<string | null>(null);
  const [dragOverRowKey, setDragOverRowKey] = useState<string | null>(null);
  const [hoveredCell, setHoveredCell] = useState<{ rowKey: string; ageGroupId: string } | null>(
    null,
  );
  const longPressTimerRef = useRef<number | null>(null);
  const didLongPressRef = useRef(false);

  function startLongPress(eventId: string) {
    didLongPressRef.current = false;
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
    }
    longPressTimerRef.current = window.setTimeout(() => {
      didLongPressRef.current = true;
      setInspectedEventId(eventId);
    }, 450);
  }

  function cancelLongPress() {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }
  const [rowOrder, setRowOrder] = useState<string[]>(
    () =>
      config.programmes.find((p) => p.id === selectedProgrammeId)?.defaultRowOrder ??
      config.programmes[0]?.defaultRowOrder ??
      [],
  );
  const [extraSiteRows, setExtraSiteRows] = useState<Record<string, number>>({});
  const [now, setNow] = useState(() => Date.now());
  const [inspectedEventId, setInspectedEventId] = useState<string | null>(null);

  const activeProgramme =
    config.programmes.find((p) => p.id === selectedProgrammeId) ?? config.programmes[0];

  useEffect(() => {
    if (activeProgramme && activeProgramme.id !== selectedProgrammeId) {
      setSelectedProgrammeId(activeProgramme.id);
    }
  }, [activeProgramme, selectedProgrammeId]);

  useEffect(() => {
    if (!activeProgramme) return;
    setMeetState(loadMeetState(config.club.code, activeProgramme.id));
    setPendingOrder(loadPendingOrder(config.club.code, activeProgramme.id));
    setAssignedOfficials(loadAssignedOfficials(config.club.code, activeProgramme.id));
    setRowOrder(activeProgramme.defaultRowOrder ?? []);
    try {
      const addedRaw = localStorage.getItem(
        `eventtracker:addedEvents:${config.club.code.toLowerCase()}:${activeProgramme.id}`,
      );
      setEphemeralAddedIds(addedRaw ? (JSON.parse(addedRaw) as string[]) : []);
      const removedRaw = localStorage.getItem(
        `eventtracker:removedEvents:${config.club.code.toLowerCase()}:${activeProgramme.id}`,
      );
      setEphemeralRemovedIds(removedRaw ? (JSON.parse(removedRaw) as string[]) : []);
    } catch {
      setEphemeralAddedIds([]);
      setEphemeralRemovedIds([]);
    }
  }, [config.club.code, activeProgramme]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const programmeEventMap = useMemo(() => {
    const map = new Map<string, AgeEvent>();
    if (!activeProgramme) return map;
    const removedSet = new Set(ephemeralRemovedIds);
    const allowedIds = new Set([...activeProgramme.ageEventIds, ...ephemeralAddedIds]);
    for (const ev of config.ageEvents) {
      if (allowedIds.has(ev.id) && !removedSet.has(ev.id)) {
        map.set(`${ev.ageGroupId}::${ev.eventId}`, ev);
      }
    }
    return map;
  }, [activeProgramme, config.ageEvents, ephemeralAddedIds, ephemeralRemovedIds]);

  const sortedAgeGroups = config.ageGroups;

  const getStatus = (eventId: string): EventStatus => meetState[eventId]?.status ?? 'pending';

  const matchesFilter = (ev: AgeEvent): boolean => {
    const status = getStatus(ev.id);
    if (filter === 'all') return true;
    if (filter === 'remaining') return status !== 'complete';
    return status === filter;
  };

  const getAllowedSiteIds = (ev: AgeEvent): string[] => {
    const cat = config.events.find((c) => c.id === ev.eventId);
    const catSiteIds = cat?.siteIds ?? [];
    if (ev.siteIds && ev.siteIds.length > 0) {
      const restricted = ev.siteIds.filter((sid) => catSiteIds.includes(sid));
      if (restricted.length > 0) return restricted;
    }
    return catSiteIds;
  };

  const getEventSiteId = (ev: AgeEvent): string | undefined => {
    const allowed = getAllowedSiteIds(ev);
    const saved = meetState[ev.id]?.siteId;
    if (saved && config.sites.some((s) => s.id === saved) && allowed.includes(saved)) {
      return saved;
    }
    const layoutSite = activeProgramme?.defaultLayout?.[ev.id]?.siteId;
    if (
      layoutSite &&
      config.sites.some((s) => s.id === layoutSite) &&
      allowed.includes(layoutSite)
    ) {
      return layoutSite;
    }
    return allowed[0];
  };

  const siteSubRows = useMemo(() => {
    // Pack ageEvents per site into uniform single-event sub-rows (row 0, 1, 2, ...)
    const rows: { key: string; siteId: string; row: number; cells: Map<string, AgeEvent> }[] =
      [];
    const perSite = new Map<string, { row: number; cells: Map<string, AgeEvent> }[]>();

    for (const site of config.sites) {
      const hasAnyEvent = Array.from(programmeEventMap.values()).some(
        (ev) => getEventSiteId(ev) === site.id,
      );
      const extraCount = extraSiteRows[site.id] ?? 0;
      const initialCount = hasAnyEvent ? Math.max(1, extraCount) : extraCount;
      const list: { row: number; cells: Map<string, AgeEvent> }[] = [];
      for (let i = 0; i < initialCount; i++) {
        list.push({ row: i, cells: new Map() });
      }
      perSite.set(site.id, list);
    }

    const ensureRow = (siteId: string, rowIdx: number) => {
      const list = perSite.get(siteId);
      if (!list) return undefined;
      while (list.length <= rowIdx) {
        list.push({ row: list.length, cells: new Map() });
      }
      return list[rowIdx];
    };

    const eventsList = Array.from(programmeEventMap.values());
    // Place ageEvents with explicit row preferences first
    for (const ev of eventsList) {
      const siteId = getEventSiteId(ev);
      if (!siteId) continue;
      const desiredRow =
        meetState[ev.id]?.row ?? activeProgramme?.defaultLayout?.[ev.id]?.row;
      if (desiredRow !== undefined) {
        const target = ensureRow(siteId, desiredRow);
        if (target && !target.cells.has(ev.ageGroupId)) {
          target.cells.set(ev.ageGroupId, ev);
          continue;
        }
      }
      // Auto-pack into first free sub-row for this site & age group
      const list = perSite.get(siteId);
      if (!list) continue;
      let placed = false;
      for (const r of list) {
        if (!r.cells.has(ev.ageGroupId)) {
          r.cells.set(ev.ageGroupId, ev);
          placed = true;
          break;
        }
      }
      if (!placed) {
        const nextRow = ensureRow(siteId, list.length);
        nextRow?.cells.set(ev.ageGroupId, ev);
      }
    }

    for (const site of config.sites) {
      const list = perSite.get(site.id) ?? [];
      for (const r of list) {
        rows.push({
          key: `${site.id}::${r.row}`,
          siteId: site.id,
          row: r.row,
          cells: r.cells,
        });
      }
    }
    if (rowOrder.length > 0) {
      const rank = new Map<string, number>();
      rowOrder.forEach((k, i) => rank.set(k, i));
      rows.sort((a, b) => {
        const ra = rank.get(a.key);
        const rb = rank.get(b.key);
        if (ra !== undefined && rb !== undefined) return ra - rb;
        if (ra !== undefined) return -1;
        if (rb !== undefined) return 1;
        return 0;
      });
    }
    return rows;
  }, [
    programmeEventMap,
    meetState,
    activeProgramme,
    config.sites,
    config.events,
    rowOrder,
    extraSiteRows,
  ]);

  const visibleAgeGroups = useMemo(() => {
    return sortedAgeGroups.filter((ag) =>
      siteSubRows.some((r) => {
        const ev = r.cells.get(ag.id);
        return ev && matchesFilter(ev);
      }),
    );
  }, [filter, sortedAgeGroups, siteSubRows, meetState]);

  const visibleSubRows = useMemo(() => {
    return siteSubRows.filter((r) => {
      if (filter === 'all' && r.cells.size === 0 && (extraSiteRows[r.siteId] ?? 0) > 0) {
        return true;
      }
      return sortedAgeGroups.some((ag) => {
        const ev = r.cells.get(ag.id);
        return ev && matchesFilter(ev);
      });
    });
  }, [filter, sortedAgeGroups, siteSubRows, meetState, extraSiteRows]);

  function moveEventToSiteRow(ev: AgeEvent, targetSiteId: string, targetRow: number) {
    if (!activeProgramme) return;
    const allowed = getAllowedSiteIds(ev);
    if (!allowed.includes(targetSiteId)) return;
    const current = meetState[ev.id] ?? { status: 'pending' as EventStatus };
    const nextState: MeetStateMap = {
      ...meetState,
      [ev.id]: {
        ...current,
        siteId: targetSiteId,
        row: targetRow,
        officialName:
          current.status === 'active' || current.status === 'complete'
            ? assignedOfficials[targetSiteId]?.trim() || current.officialName
            : current.officialName,
      },
    };
    setMeetState(nextState);
    saveMeetState(config.club.code, activeProgramme.id, nextState);
    setLayoutSavedMessage(null);
  }

  async function performSave(includeEvents: boolean) {
    if (!activeProgramme) return;
    const defaultLayout: Record<string, ProgrammeLayoutEntry> = {};
    for (const r of siteSubRows) {
      for (const ev of r.cells.values()) {
        defaultLayout[ev.id] = { siteId: r.siteId, row: r.row };
      }
    }
    const nextEventIds = includeEvents
      ? Array.from(programmeEventMap.values()).map((ev) => ev.id)
      : activeProgramme.ageEventIds;
    const nextConfig: ClubConfig = {
      ...config,
      programmes: config.programmes.map((p) =>
        p.id === activeProgramme.id
          ? {
              ...p,
              ageEventIds: nextEventIds,
              defaultLayout,
              defaultRowOrder: siteSubRows.map((r) => r.key),
            }
          : p,
      ),
    };
    const target = await onSaveConfig(nextConfig);
    if (includeEvents) {
      setEphemeralAddedIds([]);
      setEphemeralRemovedIds([]);
      try {
        localStorage.removeItem(
          `eventtracker:addedEvents:${config.club.code.toLowerCase()}:${activeProgramme.id}`,
        );
        localStorage.removeItem(
          `eventtracker:removedEvents:${config.club.code.toLowerCase()}:${activeProgramme.id}`,
        );
      } catch {
        // ignore
      }
    }
    setShowSaveModal(false);
    setLayoutSavedMessage(
      includeEvents
        ? target === 'folder'
          ? 'Full programme saved to config.json!'
          : 'Full programme saved to localStorage!'
        : target === 'folder'
          ? 'Layout saved to config.json!'
          : 'Layout saved to localStorage!',
    );
    window.setTimeout(() => setLayoutSavedMessage(null), 3000);
  }

  async function handleSaveAsNewProgramme() {
    if (!activeProgramme) return;
    const trimmed = newProgrammeName.trim();
    if (!trimmed) return;
    const defaultLayout: Record<string, ProgrammeLayoutEntry> = {};
    for (const r of siteSubRows) {
      for (const ev of r.cells.values()) {
        defaultLayout[ev.id] = { siteId: r.siteId, row: r.row };
      }
    }
    const newId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `prog-${Date.now()}`;
    const newProg = {
      id: newId,
      name: trimmed,
      headerColor: activeProgramme.headerColor,
      ageEventIds: Array.from(programmeEventMap.values()).map((ev) => ev.id),
      defaultLayout,
      defaultRowOrder: siteSubRows.map((r) => r.key),
    };
    const nextConfig: ClubConfig = {
      ...config,
      programmes: [...config.programmes, newProg],
    };
    const target = await onSaveConfig(nextConfig);
    setSelectedProgrammeId(newId);
    saveSelectedProgrammeId(newId);
    setNewProgrammeName('');
    setShowSaveModal(false);
    setLayoutSavedMessage(
      target === 'folder'
        ? `Saved "${trimmed}" to config.json!`
        : `Saved "${trimmed}" to localStorage!`,
    );
    window.setTimeout(() => setLayoutSavedMessage(null), 3000);
  }

  async function handleSaveDefaultLayout() {
    if (!activeProgramme) return;
    if (ephemeralAddedIds.length > 0 || ephemeralRemovedIds.length > 0) {
      setSaveMode('layout');
      setNewProgrammeName(`${activeProgramme.name} Copy`);
      setShowSaveModal(true);
      return;
    }
    await performSave(false);
  }

  function transitionEvent(ev: AgeEvent, nextStatus: EventStatus) {
    if (!activeProgramme) return;
    const current = meetState[ev.id] ?? { status: 'pending' as EventStatus };
    const timestamp = Date.now();
    let nextEntry: ScheduledState;
    if (nextStatus === 'pending') {
      nextEntry = {
        status: 'pending',
        siteId: current.siteId,
        row: current.row,
      };
    } else if (nextStatus === 'first_call') {
      nextEntry = {
        status: 'first_call',
        firstCallAt: current.firstCallAt ?? timestamp,
        siteId: current.siteId,
        row: current.row,
      };
    } else if (nextStatus === 'active') {
      const targetSiteId = current.siteId ?? getEventSiteId(ev);
      const assignedOfficial = targetSiteId ? assignedOfficials[targetSiteId]?.trim() : undefined;
      nextEntry = {
        status: 'active',
        firstCallAt: current.firstCallAt,
        activatedAt: current.activatedAt ?? timestamp,
        siteId: targetSiteId,
        row: current.row,
        officialName: current.officialName ?? assignedOfficial,
      };
    } else {
      const targetSiteId = current.siteId ?? getEventSiteId(ev);
      const assignedOfficial = targetSiteId ? assignedOfficials[targetSiteId]?.trim() : undefined;
      nextEntry = {
        status: 'complete',
        firstCallAt: current.firstCallAt,
        activatedAt: current.activatedAt,
        completedAt: timestamp,
        siteId: targetSiteId,
        row: current.row,
        officialName: current.officialName ?? assignedOfficial,
      };
    }
    const nextState: MeetStateMap = { ...meetState, [ev.id]: nextEntry };
    setMeetState(nextState);
    saveMeetState(config.club.code, activeProgramme.id, nextState);
    setInspectedEventId(null);
  }

  function splitSiteRow(siteId: string) {
    const currentCount = siteSubRows.filter((r) => r.siteId === siteId).length;
    setExtraSiteRows((prev) => ({ ...prev, [siteId]: currentCount + 1 }));
    setLayoutSavedMessage(null);
  }

  function removeEmptySubRow(siteId: string, rowIdx: number) {
    const currentCount = siteSubRows.filter((r) => r.siteId === siteId).length;
    setExtraSiteRows((prev) => ({ ...prev, [siteId]: Math.max(0, currentCount - 1) }));
    setRowOrder((prev) => prev.filter((k) => k !== `${siteId}::${rowIdx}`));
    setLayoutSavedMessage(null);
  }

  function reorderRow(fromKey: string, toKey: string) {
    if (fromKey === toKey) return;
    const currentKeys = siteSubRows.map((r) => r.key);
    const fromIdx = currentKeys.indexOf(fromKey);
    const toIdx = currentKeys.indexOf(toKey);
    if (fromIdx === -1 || toIdx === -1) return;
    const nextKeys = currentKeys.slice();
    const [moved] = nextKeys.splice(fromIdx, 1);
    nextKeys.splice(toIdx, 0, moved);
    setRowOrder(nextKeys);
    setLayoutSavedMessage(null);
  }

  function removeEventFromProgramme(ev: AgeEvent) {
    if (!activeProgramme) return;
    const nextState = { ...meetState };
    delete nextState[ev.id];
    setMeetState(nextState);
    saveMeetState(config.club.code, activeProgramme.id, nextState);

    const nextAdded = ephemeralAddedIds.filter((id) => id !== ev.id);
    setEphemeralAddedIds(nextAdded);
    try {
      localStorage.setItem(
        `eventtracker:addedEvents:${config.club.code.toLowerCase()}:${activeProgramme.id}`,
        JSON.stringify(nextAdded),
      );
    } catch {
      // ignore
    }

    if (activeProgramme.ageEventIds.includes(ev.id) && !ephemeralRemovedIds.includes(ev.id)) {
      const nextRemoved = [...ephemeralRemovedIds, ev.id];
      setEphemeralRemovedIds(nextRemoved);
      try {
        localStorage.setItem(
          `eventtracker:removedEvents:${config.club.code.toLowerCase()}:${activeProgramme.id}`,
          JSON.stringify(nextRemoved),
        );
      } catch {
        // ignore
      }
    }
    setInspectedEventId(null);
    setLayoutSavedMessage('Event removed for today (Reset restores it).');
    window.setTimeout(() => setLayoutSavedMessage(null), 2500);
  }

  function addEventToSlot(ev: AgeEvent, siteId: string, row: number) {
    if (!activeProgramme) return;
    const nextState: MeetStateMap = {
      ...meetState,
      [ev.id]: {
        status: 'pending',
        siteId,
        row,
      },
    };
    setMeetState(nextState);
    saveMeetState(config.club.code, activeProgramme.id, nextState);

    const nextRemoved = ephemeralRemovedIds.filter((id) => id !== ev.id);
    setEphemeralRemovedIds(nextRemoved);
    try {
      localStorage.setItem(
        `eventtracker:removedEvents:${config.club.code.toLowerCase()}:${activeProgramme.id}`,
        JSON.stringify(nextRemoved),
      );
    } catch {
      // ignore
    }

    if (!activeProgramme.ageEventIds.includes(ev.id) && !ephemeralAddedIds.includes(ev.id)) {
      const nextAdded = [...ephemeralAddedIds, ev.id];
      setEphemeralAddedIds(nextAdded);
      try {
        localStorage.setItem(
          `eventtracker:addedEvents:${config.club.code.toLowerCase()}:${activeProgramme.id}`,
          JSON.stringify(nextAdded),
        );
      } catch {
        // ignore
      }
    }
    setAddEventSlot(null);
    setLayoutSavedMessage('Event added for today (Reset restores configured programme).');
    window.setTimeout(() => setLayoutSavedMessage(null), 2500);
  }

  function confirmResetMeet() {
    if (!activeProgramme) return;
    setMeetState({});
    setPendingOrder([]);
    saveMeetState(config.club.code, activeProgramme.id, {});
    clearPendingOrder(config.club.code, activeProgramme.id);
    setEphemeralAddedIds([]);
    setEphemeralRemovedIds([]);
    setExtraSiteRows({});
    setRowOrder(activeProgramme.defaultRowOrder ?? []);
    try {
      localStorage.removeItem(
        `eventtracker:addedEvents:${config.club.code.toLowerCase()}:${activeProgramme.id}`,
      );
      localStorage.removeItem(
        `eventtracker:removedEvents:${config.club.code.toLowerCase()}:${activeProgramme.id}`,
      );
    } catch {
      // ignore
    }
    onResetMeet?.();
    setShowResetMeetConfirm(false);
  }

  const unavailableSiteIds = useMemo(() => {
    const set = new Set<string>();
    for (const site of config.sites) {
      if (site.keyOfficials && site.keyOfficials.length > 0) {
        const assignedParts = (assignedOfficials[site.id] ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        if (assignedParts.length < site.keyOfficials.length) {
          set.add(site.id);
        }
      }
    }
    return set;
  }, [config.sites, assignedOfficials]);

  const unavailableCategoryIds = useMemo(() => {
    const set = new Set<string>();
    for (const cat of config.events) {
      if (cat.siteIds.length === 0) continue;
      const hasAnyAvailableSite = cat.siteIds.some((sid) => !unavailableSiteIds.has(sid));
      if (!hasAnyAvailableSite) set.add(cat.id);
    }
    return set;
  }, [config.events, unavailableSiteIds]);

  // Track active endurance cooldown end timestamp per ageGroupId
  const cooldownUntilByAgeGroup = useMemo(() => {
    const map = new Map<string, number>();
    const defaultCooldownMin = config.schedulingRules.defaultEnduranceCooldownMinutes;
    for (const ev of programmeEventMap.values()) {
      const state = meetState[ev.id];
      if (state?.status !== 'complete' || !state.completedAt) continue;
      const cat = config.events.find((c) => c.id === ev.eventId);
      const isEndurance = Boolean(cat?.isEndurance || ev.cooldownMinutes !== undefined);
      if (!isEndurance) continue;
      const cooldownMin = ev.cooldownMinutes ?? defaultCooldownMin;
      if (cooldownMin <= 0) continue;
      const until = state.completedAt + cooldownMin * 60 * 1000;
      if (until > now) {
        const prev = map.get(ev.ageGroupId) ?? 0;
        if (until > prev) map.set(ev.ageGroupId, until);
      }
    }
    return map;
  }, [
    programmeEventMap,
    meetState,
    config.events,
    config.schedulingRules.defaultEnduranceCooldownMinutes,
    now,
  ]);

  const orderedPending = useMemo(() => {
    const pendingList: AgeEvent[] = [];
    for (const ev of programmeEventMap.values()) {
      if (getStatus(ev.id) === 'pending') {
        pendingList.push(ev);
      }
    }
    return sortPendingEvents(
      pendingList,
      config.ageGroups,
      config.events,
      pendingOrder,
      unavailableCategoryIds,
    );
  }, [
    programmeEventMap,
    meetState,
    pendingOrder,
    unavailableCategoryIds,
    config.ageGroups,
    config.events,
  ]);

  function updateAssignedOfficial(categoryId: string, name: string) {
    if (!activeProgramme) return;
    const next = { ...assignedOfficials, [categoryId]: name };
    setAssignedOfficials(next);
    saveAssignedOfficials(config.club.code, activeProgramme.id, next);
  }

  function updateEventOfficial(evId: string, officialName: string) {
    if (!activeProgramme) return;
    const current = meetState[evId] ?? { status: 'pending' as EventStatus };
    const nextState: MeetStateMap = {
      ...meetState,
      [evId]: { ...current, officialName: officialName || undefined },
    };
    setMeetState(nextState);
    saveMeetState(config.club.code, activeProgramme.id, nextState);
  }

  const maxHints = Math.max(1, config.schedulingRules.maxHints ?? 3);

  const hintRankMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!showHints) return map;

    const busySiteIds = new Set<string>();
    const busyAgeGroupIds = new Set<string>();
    for (const ev of programmeEventMap.values()) {
      const st = getStatus(ev.id);
      if (st === 'first_call' || st === 'active') {
        const sid = getEventSiteId(ev);
        if (sid) busySiteIds.add(sid);
        busyAgeGroupIds.add(ev.ageGroupId);
      }
    }

    let rank = 1;
    for (const ev of orderedPending) {
      if (rank > maxHints) break;
      const sid = getEventSiteId(ev);
      if (sid && busySiteIds.has(sid)) continue;
      if (busyAgeGroupIds.has(ev.ageGroupId)) continue;
      if (cooldownUntilByAgeGroup.has(ev.ageGroupId)) continue;
      map.set(ev.id, rank);
      if (sid) busySiteIds.add(sid);
      busyAgeGroupIds.add(ev.ageGroupId);
      rank += 1;
    }
    return map;
  }, [showHints, orderedPending, maxHints, programmeEventMap, meetState, cooldownUntilByAgeGroup]);

  function skipHint(eventId: string) {
    if (!activeProgramme) return;
    const currentIds = orderedPending.map((ev) => ev.id);
    // Find the last currently-hinted event in orderedPending so skipping
    // always moves past all visible hints (even when earlier items are on busy sites/age groups).
    let lastHintIdx = -1;
    currentIds.forEach((id, idx) => {
      if (hintRankMap.has(id) && idx > lastHintIdx) {
        lastHintIdx = idx;
      }
    });
    const without = currentIds.filter((id) => id !== eventId);
    const insertAt = Math.min(Math.max(lastHintIdx, maxHints), without.length);
    const nextOrder = without.slice();
    nextOrder.splice(insertAt, 0, eventId);
    setPendingOrder(nextOrder);
    savePendingOrder(config.club.code, activeProgramme.id, nextOrder);
  }

  const counts = useMemo(() => {
    let pending = 0;
    let firstCall = 0;
    let active = 0;
    let complete = 0;
    let total = 0;
    for (const ev of programmeEventMap.values()) {
      total += 1;
      const st = getStatus(ev.id);
      if (st === 'pending') pending += 1;
      else if (st === 'first_call') firstCall += 1;
      else if (st === 'active') active += 1;
      else if (st === 'complete') complete += 1;
    }
    return { pending, firstCall, active, complete, remaining: total - complete, total };
  }, [programmeEventMap, meetState]);

  if (!activeProgramme) {
    return (
      <section className="placeholder-view">
        <h1>Full Grid Mode</h1>
        <p className="muted">No programmes defined yet. Add one in Config Mode to view the grid.</p>
      </section>
    );
  }

  return (
    <section className="grid-mode">
      <div className="grid-toolbar">
        <div className="grid-toolbar-group">
          <select
            aria-label="Programme"
            value={activeProgramme.id}
            onChange={(e) => {
              setSelectedProgrammeId(e.target.value);
              saveSelectedProgrammeId(e.target.value);
            }}
            className="programme-select"
            style={
              activeProgramme.headerColor
                ? { background: activeProgramme.headerColor }
                : undefined
            }
          >
            {config.programmes.map((p) => (
              <option
                key={p.id}
                value={p.id}
                style={{ background: '#ffffff', color: '#0f172a' }}
              >
                {p.name}
              </option>
            ))}
          </select>
          {draggedEventId && (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                const ev = config.ageEvents.find((e) => e.id === draggedEventId);
                if (ev) removeEventFromProgramme(ev);
                setDraggedEventId(null);
              }}
              style={{
                height: '2.35rem',
                padding: '0 0.85rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                borderRadius: '6px',
                border: '2px dashed #dc2626',
                background: '#fee2e2',
                color: '#991b1b',
                fontWeight: 700,
                fontSize: '0.85rem',
              }}
            >
              🗑 Drop to Remove
            </div>
          )}
        </div>

        <div className="grid-toolbar-group">
          <button
            type="button"
            className={filter === 'pending' ? 'toolbar-active' : ''}
            onClick={() => setFilter('pending')}
          >
            Pending ({counts.pending})
          </button>
          <button
            type="button"
            className={filter === 'first_call' ? 'toolbar-active amber' : ''}
            onClick={() => setFilter('first_call')}
          >
            1st Call ({counts.firstCall})
          </button>
          <button
            type="button"
            className={filter === 'active' ? 'toolbar-active blue' : ''}
            onClick={() => setFilter('active')}
          >
            Active ({counts.active})
          </button>
          <button
            type="button"
            className={filter === 'remaining' ? 'toolbar-active' : ''}
            onClick={() => setFilter('remaining')}
          >
            Incomplete ({counts.remaining})
          </button>
          <button
            type="button"
            className={filter === 'all' ? 'toolbar-active' : ''}
            onClick={() => setFilter('all')}
          >
            All ({counts.total})
          </button>
          <button
            type="button"
            className={showHints ? 'toolbar-active amber' : ''}
            title={`Highlight the top ${maxHints} suggested pending events`}
            onClick={() => setShowHints((v) => !v)}
          >
            Hints: {showHints ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            className={isGridLocked ? 'toolbar-active' : ''}
            onClick={toggleGridLock}
            aria-label={isGridLocked ? 'Unlock grid' : 'Lock grid'}
            title={
              isGridLocked
                ? 'Grid is locked — click to allow layout edits, adding/removing events, and dragging'
                : 'Lock grid to prevent accidental edits, drags, and adding/removing events'
            }
          >
            {isGridLocked ? '🔒' : '🔓'}
          </button>
          <button
            type="button"
            disabled={isGridLocked}
            onClick={handleSaveDefaultLayout}
            title="Save layout (or full programme if events were added/removed)"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => setShowHelpModal(true)}
            title="Grid quick-reference guide"
            aria-label="Grid help"
          >
            ?
          </button>
        </div>
      </div>

      {layoutSavedMessage && <div className="status-banner">{layoutSavedMessage}</div>}

      <div className="grid-scroll">
        {visibleAgeGroups.length === 0 || visibleSubRows.length === 0 ? (
          <div className="placeholder-view">
            <h2>
              {filter === 'remaining'
                ? 'All ageEvents complete!'
                : filter !== 'all'
                  ? `No ageEvents currently in ${STATUS_LABELS[filter]}`
                  : 'No ageEvents scheduled'}
            </h2>
            <p className="muted">
              Select <strong>All</strong> to view the full grid, or click{' '}
              <strong>Reset Meet</strong> to start fresh.
            </p>
          </div>
        ) : (
          <table className="programme-grid">
            <colgroup>
              <col style={{ width: '1%' }} />
              {visibleAgeGroups.map((ag) => (
                <col key={ag.id} style={{ width: `${(99 / visibleAgeGroups.length).toFixed(3)}%` }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th className="corner-cell">
                  Site
                </th>
                {visibleAgeGroups.map((ag) => {
                  const cooldownUntil = cooldownUntilByAgeGroup.get(ag.id);
                  const agEvents = Array.from(programmeEventMap.values()).filter(
                    (ev) => ev.ageGroupId === ag.id,
                  );
                  const agHasActive = agEvents.some((ev) => getStatus(ev.id) === 'active');
                  const agHasFirstCall = agEvents.some((ev) => getStatus(ev.id) === 'first_call');
                  const agHasPending = agEvents.some((ev) => getStatus(ev.id) === 'pending');
                  const showCooldownHeader = Boolean(cooldownUntil && !agHasActive);
                  const cooldownRemainingMs = cooldownUntil ? cooldownUntil - now : 0;
                  const agStatusClass = agHasActive
                    ? 'site-active'
                    : showCooldownHeader
                      ? 'col-cooldown'
                      : agHasFirstCall
                        ? 'site-waiting'
                        : !agHasPending
                          ? 'site-done'
                          : '';
                  return (
                    <th
                      key={ag.id}
                      className={`${hoveredCell?.ageGroupId === ag.id ? 'header-crosshair ' : ''}${agStatusClass}`.trim() || undefined}
                      title={
                        showCooldownHeader
                          ? `${ag.label} on endurance cooldown (${formatElapsed(cooldownRemainingMs)} remaining)`
                          : ag.label
                      }
                    >
                      {ag.label}
                      {showCooldownHeader && (
                        <div className="th-sub cooldown-timer">
                          {formatElapsed(cooldownRemainingMs)}
                        </div>
                      )}
                      {agStatusClass === 'site-done' && (
                        <span className="cell-x" aria-hidden="true" />
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {visibleSubRows.map((subRow) => {
                const site = config.sites.find((s) => s.id === subRow.siteId);
                if (!site) return null;
                const siteMissingKo = unavailableSiteIds.has(site.id);
                const draggedEv = draggedEventId
                  ? config.ageEvents.find((e) => e.id === draggedEventId)
                  : undefined;
                const canAcceptDrop = Boolean(
                  draggedEv && getAllowedSiteIds(draggedEv).includes(site.id),
                );
                const rowEvents = Array.from(subRow.cells.values());
                const hasActive = rowEvents.some((ev) => getStatus(ev.id) === 'active');
                const hasFirstCall = rowEvents.some((ev) => getStatus(ev.id) === 'first_call');
                const hasPending = rowEvents.some((ev) => getStatus(ev.id) === 'pending');
                const siteStatusClass =
                  !isGridLocked && siteMissingKo
                    ? 'site-missing-ko'
                    : hasActive
                      ? 'site-active'
                      : hasFirstCall
                        ? 'site-waiting'
                        : !hasPending
                          ? 'site-done'
                          : '';
                return (
                  <tr
                    key={subRow.key}
                    className={
                      draggedRowKey && dragOverRowKey === subRow.key && draggedRowKey !== subRow.key
                        ? 'row-drop-target'
                        : undefined
                    }
                    onDragOver={(e) => {
                      if (canAcceptDrop || (draggedRowKey && draggedRowKey !== subRow.key)) {
                        e.preventDefault();
                      }
                    }}
                    onDragEnter={() => {
                      if (draggedRowKey && draggedRowKey !== subRow.key) {
                        reorderRow(draggedRowKey, subRow.key);
                      }
                    }}
                    onDrop={() => {
                      if (draggedEv && canAcceptDrop && !draggedRowKey) {
                        moveEventToSiteRow(draggedEv, site.id, subRow.row);
                      }
                      setDragOverRowKey(null);
                      setDraggedRowKey(null);
                      setDraggedEventId(null);
                    }}
                  >
                    <th
                      className={`row-header${siteStatusClass ? ` ${siteStatusClass}` : ''}${!isGridLocked ? ' draggable-row' : ''}${draggedRowKey === subRow.key ? ' dragging' : ''}${hoveredCell?.rowKey === subRow.key ? ' header-crosshair' : ''}`}
                      title={`${site.description || site.name}${
                        siteMissingKo ? ' — NO KO assigned (click to assign)' : isGridLocked ? ' — click to set KO' : ' — click to set KO, drag to reorder'
                      }`}
                      draggable={!isGridLocked}
                      onClick={() => {
                        setSiteModalTab('officials');
                        setFocusedOfficialIdx(0);
                        setEditingOfficialSiteId(site.id);
                      }}
                      onDragStart={(e) => {
                        e.stopPropagation();
                        setDragOverRowKey(null);
                        setDraggedRowKey(subRow.key);
                        setDraggedEventId(null);
                      }}
                      onDragEnd={() => {
                        setDragOverRowKey(null);
                        setDraggedRowKey(null);
                      }}
                    >
                      <div className="row-header-inner">
                        <div className="row-header-text">
                          {site.name}
                          {!isGridLocked && subRow.cells.size === 0 && (
                            <span className="row-header-actions">
                              <button
                                type="button"
                                className="row-mini-btn"
                                title={`Remove empty ${site.name} row`}
                                aria-label={`Remove empty ${site.name} row`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeEmptySubRow(site.id, subRow.row);
                                }}
                              >
                                ×
                              </button>
                            </span>
                          )}
                        </div>
                      </div>
                      {siteStatusClass === 'site-done' && (
                        <span className="cell-x" aria-hidden="true" />
                      )}
                    </th>
                    {visibleAgeGroups.map((ag) => {
                      const ev = subRow.cells.get(ag.id);
                      const isColCooldown = cooldownUntilByAgeGroup.has(ag.id);
                      const isAgAlreadyActive = Array.from(programmeEventMap.values()).some(
                        (other) =>
                          other.ageGroupId === ag.id &&
                          other.id !== ev?.id &&
                          getStatus(other.id) === 'active',
                      );
                      if (!ev) {
                        return (
                          <td
                            key={ag.id}
                            className={`grid-cell empty${canAcceptDrop ? ' drop-target' : ''}${
                              isColCooldown ? ' col-cooldown-cell' : ''
                            }`}
                            title={
                              isGridLocked
                                ? undefined
                                : `Click to add an event for ${ag.label} at ${site.name}`
                            }
                            onMouseEnter={() =>
                              setHoveredCell({ rowKey: subRow.key, ageGroupId: ag.id })
                            }
                            onMouseLeave={() => setHoveredCell(null)}
                            onClick={() => {
                              if (!isGridLocked) {
                                setAddEventSlot({
                                  siteId: site.id,
                                  row: subRow.row,
                                  ageGroupId: ag.id,
                                });
                              }
                            }}
                            style={{ cursor: isGridLocked ? 'default' : 'pointer' }}
                          />
                        );
                      }
                      const cat = config.events.find((c) => c.id === ev.eventId);
                      const state = meetState[ev.id] ?? { status: 'pending' as EventStatus };
                      const isDimmed =
                        (filter === 'pending' || filter === 'first_call' || filter === 'active') &&
                        state.status !== filter;
                      const timerRef =
                        state.status === 'first_call'
                          ? state.firstCallAt
                          : state.status === 'active'
                            ? state.activatedAt
                            : undefined;
                      const firstCallRemainingMs =
                        state.status === 'first_call' && state.firstCallAt !== undefined
                          ? config.schedulingRules.firstToSecondCallSeconds * 1000 -
                            (now - state.firstCallAt)
                          : undefined;
                      const isOverdue =
                        firstCallRemainingMs !== undefined && firstCallRemainingMs < 0;
                      const hintRank =
                        state.status === 'pending' ? hintRankMap.get(ev.id) : undefined;
                      return (
                        <td
                          key={ag.id}
                          draggable={!isGridLocked}
                          onMouseEnter={() =>
                            setHoveredCell({ rowKey: subRow.key, ageGroupId: ag.id })
                          }
                          onMouseLeave={() => setHoveredCell(null)}
                          onDragStart={() => setDraggedEventId(ev.id)}
                          onDragEnd={() => setDraggedEventId(null)}
                          className={`grid-cell status-${state.status}${isDimmed ? ' dimmed' : ''}${isOverdue ? ' overdue' : ''}${hintRank ? ' hinted' : ''}${
                            isColCooldown && state.status === 'pending' ? ' col-cooldown-cell' : ''
                          }`}
                        >
                          <button
                            type="button"
                            className="cell-btn"
                            title={`${ag.label} ${cat?.name ?? ev.eventId} at ${site.name} — ${STATUS_LABELS[state.status]}${
                              hintRank
                                ? ` (Suggested #${hintRank} — click to issue 1st call)`
                                : state.status === 'pending'
                                  ? ' (click to issue 1st call, drag to move site/row)'
                                  : state.status === 'first_call'
                                    ? ' (click to activate)'
                                    : ' (click for details & actions)'
                            }`}
                            onPointerDown={() => startLongPress(ev.id)}
                            onPointerUp={cancelLongPress}
                            onPointerLeave={cancelLongPress}
                            onPointerCancel={cancelLongPress}
                            onDragStart={cancelLongPress}
                            onClick={() => {
                              if (didLongPressRef.current) {
                                didLongPressRef.current = false;
                                return;
                              }
                              if (state.status === 'pending') {
                                if (isColCooldown || isAgAlreadyActive) {
                                  setInspectedEventId(ev.id);
                                } else {
                                  transitionEvent(ev, 'first_call');
                                }
                              } else if (state.status === 'first_call') {
                                if (isColCooldown || isAgAlreadyActive) {
                                  setInspectedEventId(ev.id);
                                } else {
                                  transitionEvent(ev, 'active');
                                }
                              } else if (state.status === 'active') {
                                transitionEvent(ev, 'complete');
                              } else {
                                setInspectedEventId(ev.id);
                              }
                            }}
                          >
                            {hintRank && (
                              <span
                                className="hint-badge"
                                aria-label={`Suggested number ${hintRank}`}
                              >
                                {hintRank}
                              </span>
                            )}
                            <span className="cell-abbr">
                              {config.club.theme?.wrapCellLabels
                                ? (cat?.abbreviation ?? '?').split(/ +/).map((part, i) => (
                                    <span key={i} style={{ display: 'block' }}>
                                      {part}
                                    </span>
                                  ))
                                : (cat?.abbreviation ?? '?')}
                            </span>
                            {timerRef && (
                              <span className="cell-timer">{formatElapsed(now - timerRef)}</span>
                            )}
                            {state.status === 'complete' && (
                              <span className="cell-x" aria-hidden="true" />
                            )}
                          </button>
                          {hintRank && (
                            <button
                              type="button"
                              className="hint-skip-btn"
                              title={`Skip this suggestion (moves to #${maxHints + 1})`}
                              aria-label={`Skip ${ag.label} ${cat?.name ?? ev.eventId} suggestion`}
                              onClick={(e) => {
                                e.stopPropagation();
                                skipHint(ev.id);
                              }}
                            >
                              ↓
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              {!isGridLocked && (
                <tr>
                  <th className="corner-cell" style={{ padding: '0.2rem !important' }}>
                    <button
                      type="button"
                      className="row-mini-btn"
                      style={{ width: '100%', height: '1.8rem', fontSize: '1rem' }}
                      title="Add a row for any site (including sites not yet in this programme)"
                      aria-label="Add site row"
                      onClick={() => setShowAddRowModal(true)}
                    >
                      +
                    </button>
                  </th>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {inspectedEventId && (() => {
        const ev = config.ageEvents.find((e) => e.id === inspectedEventId);
        if (!ev) return null;
        const ag = config.ageGroups.find((a) => a.id === ev.ageGroupId);
        const cat = config.events.find((c) => c.id === ev.eventId);
        const state = meetState[ev.id] ?? { status: 'pending' as EventStatus };
        const marshallingDuration =
          state.firstCallAt && state.activatedAt
            ? formatElapsed(state.activatedAt - state.firstCallAt)
            : '—';
        const runDuration =
          state.activatedAt && state.completedAt
            ? formatElapsed(state.completedAt - state.activatedAt)
            : state.activatedAt
              ? `${formatElapsed(now - state.activatedAt)} (running)`
              : '—';
        return (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="event-detail-title"
            onClick={() => setInspectedEventId(null)}
          >
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h2 id="event-detail-title">
                  {ag?.label ?? ev.ageGroupId} — {cat?.name ?? ev.eventId}
                </h2>
                <button
                  type="button"
                  className="modal-close-btn"
                  aria-label="Close"
                  onClick={() => setInspectedEventId(null)}
                >
                  ×
                </button>
              </div>
              <div className="modal-body">
              <p className="muted">
                Status:{' '}
                {STATUS_LABELS[state.status]}
              </p>
              {cooldownUntilByAgeGroup.has(ev.ageGroupId) && state.status !== 'complete' && (
                <p className="field-error" style={{ margin: 0 }}>
                  {ag?.label ?? ev.ageGroupId} is currently on cooldown for{' '}
                  {formatElapsed((cooldownUntilByAgeGroup.get(ev.ageGroupId) ?? now) - now)}.
                </p>
              )}
              {(() => {
                const otherActive = Array.from(programmeEventMap.values()).find(
                  (other) =>
                    other.ageGroupId === ev.ageGroupId &&
                    other.id !== ev.id &&
                    getStatus(other.id) === 'active',
                );
                if (!otherActive) return null;
                const otherCat = config.events.find((c) => c.id === otherActive.eventId);
                const otherSite = config.sites.find((s) => s.id === getEventSiteId(otherActive));
                return (
                  <p className="field-error" style={{ margin: 0 }}>
                    {ag?.label ?? ev.ageGroupId} is already active
                    {otherSite ? ` at ${otherSite.name}` : ''}
                    {otherCat ? ` (${otherCat.name})` : ''}.
                  </p>
                );
              })()}
              <div className="summary-card">
                <dl>
                  <div>
                    <dt>1st Call</dt>
                    <dd>{formatClock(state.firstCallAt)}</dd>
                  </div>
                  <div>
                    <dt>Activated (2nd Call)</dt>
                    <dd>{formatClock(state.activatedAt)}</dd>
                  </div>
                  <div>
                    <dt>Marshalling duration</dt>
                    <dd>{marshallingDuration}</dd>
                  </div>
                  <div>
                    <dt>Completed</dt>
                    <dd>{formatClock(state.completedAt)}</dd>
                  </div>
                  <div>
                    <dt>Event duration</dt>
                    <dd>{runDuration}</dd>
                  </div>
                </dl>
              </div>
              <div className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
                <label>
                  <span>Key Official (pick or type ad-hoc name)</span>
                  <input
                    type="text"
                    list={`officials-list-${ev.id}`}
                    placeholder="e.g. Jacob, Bob, or Erin"
                    value={state.officialName ?? ''}
                    onChange={(e) => updateEventOfficial(ev.id, e.target.value)}
                  />
                  <datalist id={`officials-list-${ev.id}`}>
                    {(ev.siteIds ?? cat?.siteIds ?? [])
                      .flatMap((sid) => config.sites.find((s) => s.id === sid)?.keyOfficials ?? [])
                      .flatMap((o) =>
                        (o.personIds ?? []).map(
                          (pid) => (config.people ?? []).find((pe) => pe.id === pid)?.name,
                        ),
                      )
                      .filter((n): n is string => Boolean(n))
                      .map((name, i) => (
                        <option key={i} value={name} />
                      ))}
                  </datalist>
                </label>
              </div>
              {ev.technicalNotes && (
                <p className="field-hint">
                  <strong>Notes:</strong> {ev.technicalNotes}
                </p>
              )}
              </div>
              <div className="modal-actions" style={{ gap: '0.45rem', flexWrap: 'wrap' }}>
                {state.status !== 'pending' && (
                  <button
                    type="button"
                    className="danger small"
                    onClick={() => transitionEvent(ev, 'pending')}
                  >
                    {cooldownUntilByAgeGroup.has(ev.ageGroupId) ? 'Cooldown' : 'Pending'}
                  </button>
                )}
                {(state.status === 'pending' || state.status === 'active') && (
                  <button
                    type="button"
                    className={state.status === 'pending' ? 'primary' : 'small'}
                    onClick={() => transitionEvent(ev, 'first_call')}
                  >
                    1st Call
                  </button>
                )}
                {(state.status === 'first_call' || state.status === 'complete') && (
                  <button
                    type="button"
                    className={state.status === 'first_call' ? 'primary' : 'small'}
                    onClick={() => transitionEvent(ev, 'active')}
                  >
                    Active
                  </button>
                )}
                {state.status === 'active' && (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => transitionEvent(ev, 'complete')}
                  >
                    Complete
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {addEventSlot && (() => {
        const slotSite = config.sites.find((s) => s.id === addEventSlot.siteId);
        const slotAg = config.ageGroups.find((a) => a.id === addEventSlot.ageGroupId);
        const candidates = config.ageEvents.filter(
          (ev) =>
            ev.ageGroupId === addEventSlot.ageGroupId &&
            getAllowedSiteIds(ev).includes(addEventSlot.siteId),
        );
        return (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-event-slot-title"
            onClick={() => setAddEventSlot(null)}
          >
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h2 id="add-event-slot-title">
                  Add Event — {slotAg?.label ?? addEventSlot.ageGroupId}
                </h2>
                <button
                  type="button"
                  className="modal-close-btn"
                  aria-label="Close"
                  onClick={() => setAddEventSlot(null)}
                >
                  ×
                </button>
              </div>
              <div className="modal-body">
              <p className="muted">
                Compatible events for <strong>{slotSite?.name ?? addEventSlot.siteId}</strong>:
              </p>
              {candidates.length === 0 ? (
                <p className="field-hint">
                  No configured events for this age group are allowed at this site.
                </p>
              ) : (
                <div className="checklist-grid">
                  {candidates.map((ev) => {
                    const cat = config.events.find((c) => c.id === ev.eventId);
                    const alreadyInProg = activeProgramme.ageEventIds.includes(ev.id);
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() =>
                          addEventToSlot(ev, addEventSlot.siteId, addEventSlot.row)
                        }
                      >
                        {cat?.name ?? ev.eventId}
                        {alreadyInProg ? ' (move here)' : ''}
                      </button>
                    );
                  })}
                </div>
              )}
              </div>
            </div>
          </div>
        );
      })()}

      {showAddRowModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-row-modal-title"
          onClick={() => setShowAddRowModal(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="add-row-modal-title">Add Site Row</h2>
              <button
                type="button"
                className="modal-close-btn"
                aria-label="Close"
                onClick={() => setShowAddRowModal(false)}
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <p className="muted">
                Pick any site to add a blank row—including sites not currently in this programme.
              </p>
              <div className="checklist-grid">
                {config.sites.map((site) => (
                  <button
                    key={site.id}
                    type="button"
                    onClick={() => {
                      splitSiteRow(site.id);
                      setShowAddRowModal(false);
                    }}
                  >
                    {site.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {showHelpModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="grid-help-modal-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowHelpModal(false);
          }}
        >
          <div className="modal-card" style={{ maxWidth: '520px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="grid-help-modal-title">Grid Quick Reference</h2>
              <button
                type="button"
                className="modal-close-btn"
                aria-label="Close"
                onClick={() => setShowHelpModal(false)}
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <ul className="modal-list" style={{ maxHeight: 'none', gap: '0.5rem' }}>
                <li>
                  <strong>Promote status:</strong> Click or tap a <em>Pending</em> cell for{' '}
                  <em>1st Call</em>, and a <em>1st Call</em> cell for <em>Active</em>. Clicking an{' '}
                  <em>Active</em> or <em>Complete</em> cell opens details.
                </li>
                <li>
                  <strong>Event details:</strong> Press and hold (~½ second) on any cell to view
                  times, notes, and officials, or to revert its status.
                </li>
                <li>
                  <strong>Add an event:</strong> Click or tap any empty cell to add a compatible
                  event for that site and age group (ephemeral for today).
                </li>
                <li>
                  <strong>Move or remove an event:</strong> Drag a cell to another compatible site
                  row, or drop it on <strong>🗑 Drop to Remove</strong> in the toolbar.
                </li>
                <li>
                  <strong>Add a site row:</strong> Click <strong>+</strong> at the bottom of the{' '}
                  <em>Site</em> column to split a site or pull in a site not yet in the programme.
                </li>
                <li>
                  <strong>Reorder rows:</strong> Drag the <strong>⋮⋮</strong> grip on any site row
                  header.
                </li>
                <li>
                  <strong>Key Officials:</strong> Click any site name to assign today&apos;s
                  officials (supports ad-hoc names). Red tint means one or more roles are missing.
                </li>
                <li>
                  <strong>Save / New Day:</strong> <strong>Save</strong> stores layout changes (or
                  full/new programme). <strong>New Day</strong> in the top bar clears all meet-day
                  data without affecting saved configuration.
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {showSaveModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-grid-modal-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowSaveModal(false);
          }}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="save-grid-modal-title">Save {activeProgramme.name}</h2>
              <button
                type="button"
                className="modal-close-btn"
                aria-label="Close"
                onClick={() => setShowSaveModal(false)}
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <p className="muted">
                Today&apos;s grid has{' '}
                <strong>{ephemeralAddedIds.length} added</strong> and{' '}
                <strong>{ephemeralRemovedIds.length} removed</strong> event(s). What would you like
                to save?
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <label className="checkbox-row">
                <input
                  type="radio"
                  name="save-grid-mode"
                  checked={saveMode === 'layout'}
                  onChange={() => setSaveMode('layout')}
                />
                <span>Save layout only</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="radio"
                  name="save-grid-mode"
                  checked={saveMode === 'replace'}
                  onChange={() => setSaveMode('replace')}
                />
                <span>Replace existing {activeProgramme.name}</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="radio"
                  name="save-grid-mode"
                  checked={saveMode === 'new'}
                  onChange={() => setSaveMode('new')}
                />
                <span>Save programme as</span>
              </label>
              <input
                type="text"
                placeholder="e.g. Programme 1 (Wet Weather)"
                value={newProgrammeName}
                disabled={saveMode !== 'new'}
                onChange={(e) => setNewProgrammeName(e.target.value)}
                style={{
                  marginLeft: '1.5rem',
                  padding: '0.5rem 0.65rem',
                  border: '1px solid var(--border)',
                  borderRadius: '6px',
                  fontSize: '0.92rem',
                  fontFamily: 'inherit',
                  opacity: saveMode === 'new' ? 1 : 0.6,
                }}
              />
            </div>
            </div>
            <div className="modal-actions">
              <button type="button" onClick={() => setShowSaveModal(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="primary"
                disabled={
                  saveMode === 'new' &&
                  (!newProgrammeName.trim() ||
                    config.programmes.some(
                      (p) =>
                        p.name.trim().toLowerCase() === newProgrammeName.trim().toLowerCase(),
                    ))
                }
                onClick={() => {
                  if (saveMode === 'layout') void performSave(false);
                  else if (saveMode === 'replace') void performSave(true);
                  else void handleSaveAsNewProgramme();
                }}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {showResetMeetConfirm && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-meet-title"
          onClick={() => setShowResetMeetConfirm(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 id="reset-meet-title">Reset meet?</h2>
            <p className="muted">
              This will clear all event statuses, timers, and queue overrides for{' '}
              <strong>{activeProgramme.name}</strong>.
            </p>
            <div className="modal-actions">
              <button type="button" onClick={() => setShowResetMeetConfirm(false)}>
                Cancel
              </button>
              <button type="button" className="danger-solid" onClick={confirmResetMeet}>
                Reset Meet
              </button>
            </div>
          </div>
        </div>
      )}

      {editingOfficialSiteId && (() => {
        const site = config.sites.find((s) => s.id === editingOfficialSiteId);
        if (!site) return null;
        const configuredOfficials = site.keyOfficials ?? [];
        const currentRaw = assignedOfficials[site.id] ?? '';
        const currentParts = currentRaw.split(',').map((s) => s.replace(/^ +/, ''));
        const isMissing = unavailableSiteIds.has(site.id);
        return (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="site-ko-modal-title"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setEditingOfficialSiteId(null);
            }}
          >
            <div className="modal-card" style={{ maxWidth: '720px', maxHeight: '85vh' }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h2 id="site-ko-modal-title">{site.name}</h2>
                <button
                  type="button"
                  className="modal-close-btn"
                  aria-label="Close"
                  onClick={() => setEditingOfficialSiteId(null)}
                >
                  ×
                </button>
              </div>
              <div className="modal-body">
              {site.description && (
                <p className="muted" style={{ marginTop: '-0.35rem', marginBottom: 0 }}>
                  {site.description}
                </p>
              )}
              <div className="site-modal-tabs" role="tablist" aria-label="Site details">
                <button
                  type="button"
                  role="tab"
                  aria-selected={siteModalTab === 'officials'}
                  className={`site-modal-tab${siteModalTab === 'officials' ? ' active' : ''}`}
                  onClick={() => setSiteModalTab('officials')}
                >
                  Key Officials
                </button>
                {(() => {
                  const notePages = getSiteNotePages(site);
                  if (notePages.length === 0) {
                    return (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={siteModalTab === 'notes'}
                        className={`site-modal-tab${siteModalTab === 'notes' ? ' active' : ''}`}
                        onClick={() => setSiteModalTab('notes')}
                      >
                        Notes
                      </button>
                    );
                  }
                  return notePages.map((page) => (
                    <button
                      key={page.id}
                      type="button"
                      role="tab"
                      aria-selected={siteModalTab === page.id}
                      className={`site-modal-tab${siteModalTab === page.id ? ' active' : ''}`}
                      onClick={() => setSiteModalTab(page.id)}
                    >
                      {page.title || 'Notes'}
                    </button>
                  ));
                })()}
              </div>
              <div className="site-modal-panels">
                {(() => {
                  const notePages = getSiteNotePages(site);
                  if (notePages.length === 0) {
                    return (
                      <div
                        className={`site-modal-panel${siteModalTab === 'notes' ? ' active' : ''}`}
                        aria-hidden={siteModalTab !== 'notes'}
                      >
                        <p className="muted" style={{ margin: 0 }}>
                          No notes added for this site yet. Add them in Config → Sites.
                        </p>
                      </div>
                    );
                  }
                  return notePages.map((page) => (
                    <div
                      key={page.id}
                      className={`site-modal-panel${siteModalTab === page.id ? ' active' : ''}`}
                      aria-hidden={siteModalTab !== page.id}
                    >
                      {page.content.trim() ? (
                        <MarkdownNotes content={page.content} />
                      ) : (
                        <p className="muted" style={{ margin: 0 }}>
                          No notes added for this page yet. Add them in Config → Sites.
                        </p>
                      )}
                    </div>
                  ));
                })()}
                <div
                  className={`site-modal-panel${siteModalTab === 'officials' ? ' active' : ''}`}
                  aria-hidden={siteModalTab !== 'officials'}
                >
              <p className="muted" style={{ marginTop: 0, marginBottom: '1.1rem' }}>
                Pick a configured official or type any ad-hoc name. Leaving a site with configured
                officials blank deprioritises its events.
              </p>
              <div style={{ display: 'flex', gap: '1.25rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                {(() => {
                  const activeIdx =
                    configuredOfficials.length > 0
                      ? Math.min(focusedOfficialIdx, configuredOfficials.length - 1)
                      : 0;
                  const activeRoleLabel = configuredOfficials[activeIdx]?.role ?? 'Official';
                  const activeName =
                    configuredOfficials.length > 0 ? (currentParts[activeIdx] ?? '') : currentRaw;
                  const activePerson = (config.people ?? []).find(
                    (pe) => pe.name.trim().toLowerCase() === activeName.trim().toLowerCase(),
                  );
                  const activePhotoUrl = activePerson?.photoFile
                    ? photoUrls[activePerson.photoFile]
                    : undefined;
                  return (
                    <div
                      style={{
                        width: '220px',
                        flexShrink: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.4rem',
                        alignItems: 'center',
                        textAlign: 'center',
                      }}
                    >
                      <strong>{activeRoleLabel}</strong>
                      {activePhotoUrl ? (
                        <img
                          src={activePhotoUrl}
                          alt={activePerson?.name || activeRoleLabel}
                          className="role-dir-photo"
                        />
                      ) : (
                        <div className="role-dir-photo placeholder">
                          {(activeName || activeRoleLabel || '?').slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <strong style={{ fontSize: '0.95rem' }}>
                        {activeName || 'Unassigned'}
                      </strong>
                    </div>
                  );
                })()}
                <div className="form-grid" style={{ flex: 1, minWidth: '260px', gridTemplateColumns: '1fr' }}>
                {configuredOfficials.length > 0 ? (
                  configuredOfficials.map((official, idx) => {
                    const listId = `site-officials-${site.id}-${idx}`;
                    const slotValue = currentParts[idx] ?? '';
                    const slotMissing = isMissing && !slotValue.trim();
                    const poolIds = official.personIds ?? [];
                    const poolNames = poolIds
                      .map((pid) => (config.people ?? []).find((pe) => pe.id === pid)?.name)
                      .filter((n): n is string => Boolean(n));
                    const otherNames = (config.people ?? [])
                      .filter((pe) => !poolIds.includes(pe.id))
                      .map((pe) => pe.name)
                      .filter(Boolean);
                    const pool = [...poolNames, ...otherNames];
                    // Check if this person is already assigned to another site/role
                    const normalizedSlot = slotValue.trim().toLowerCase();
                    let conflict:
                      | { siteId: string; roleIdx: number; label: string }
                      | undefined;
                    if (normalizedSlot) {
                      for (const otherSite of config.sites) {
                        const otherParts = (assignedOfficials[otherSite.id] ?? '')
                          .split(',')
                          .map((s) => s.trim());
                        const otherRoles = otherSite.keyOfficials ?? [];
                        for (let oi = 0; oi < otherParts.length; oi++) {
                          if (otherSite.id === site.id && oi === idx) continue;
                          if (otherParts[oi]?.toLowerCase() === normalizedSlot) {
                            const otherRole = otherRoles[oi]?.role ?? 'Official';
                            conflict = {
                              siteId: otherSite.id,
                              roleIdx: oi,
                              label: `${otherSite.name} — ${otherRole}`,
                            };
                            break;
                          }
                        }
                        if (conflict) break;
                      }
                    }
                    const conflictLocation = conflict?.label;
                    return (
                      <div
                        key={idx}
                        className={`sub-card${slotMissing || conflictLocation ? ' card-error' : ''}`}
                        onClick={() => setFocusedOfficialIdx(idx)}
                        style={{ marginTop: 0, cursor: 'pointer' }}
                      >
                        <label
                          className={slotMissing || conflictLocation ? 'has-error' : ''}
                          style={{ flex: 1, margin: 0 }}
                        >
                          <span
                            style={
                              focusedOfficialIdx === idx
                                ? { fontWeight: 700 }
                                : undefined
                            }
                          >
                            {official.role}
                            {official.notes ? ` — ${official.notes}` : ''}
                          </span>
                          <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                            <input
                              type="text"
                              style={{ flex: 1 }}
                              autoFocus={idx === 0}
                              list={listId}
                              placeholder={
                                pool.length > 0
                                  ? `e.g. ${pool[0]}`
                                  : 'Pick or type name (blank = unavailable)'
                              }
                              value={slotValue}
                              onFocus={() => setFocusedOfficialIdx(idx)}
                              onChange={(e) => {
                                const nextParts = configuredOfficials.map((_, i) =>
                                  i === idx ? e.target.value : (currentParts[i] ?? ''),
                                );
                                updateAssignedOfficial(site.id, nextParts.join(', '));
                              }}
                            />
                            <button
                              type="button"
                              className="small"
                              disabled={!slotValue}
                              title="Clear to see full list"
                              aria-label="Clear official"
                              onClick={() => {
                                const nextParts = configuredOfficials.map((_, i) =>
                                  i === idx ? '' : (currentParts[i] ?? ''),
                                );
                                updateAssignedOfficial(
                                  site.id,
                                  nextParts.map((s) => s.trim()).join(', '),
                                );
                              }}
                            >
                              ×
                            </button>
                          </div>
                          {conflict && (
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '0.5rem',
                                marginTop: '0.15rem',
                              }}
                            >
                              <span className="field-error">
                                Already assigned to {conflict.label}
                              </span>
                              <button
                                type="button"
                                className="small"
                                onClick={() => {
                                  if (conflict.siteId === site.id) {
                                    const nextParts = configuredOfficials.map((_, i) =>
                                      i === conflict.roleIdx
                                        ? ''
                                        : i === idx
                                          ? slotValue
                                          : (currentParts[i] ?? ''),
                                    );
                                    updateAssignedOfficial(
                                      site.id,
                                      nextParts.map((s) => s.trim()).join(', '),
                                    );
                                  } else {
                                    const otherSite = config.sites.find(
                                      (s) => s.id === conflict.siteId,
                                    );
                                    const otherRolesCount = Math.max(
                                      otherSite?.keyOfficials?.length ?? 0,
                                      conflict.roleIdx + 1,
                                    );
                                    const otherParts = (assignedOfficials[conflict.siteId] ?? '')
                                      .split(',')
                                      .map((s) => s.trim());
                                    const nextOther = Array.from(
                                      { length: otherRolesCount },
                                      (_, i) =>
                                        i === conflict.roleIdx ? '' : (otherParts[i] ?? ''),
                                    );
                                    updateAssignedOfficial(
                                      conflict.siteId,
                                      nextOther.map((s) => s.trim()).join(', '),
                                    );
                                  }
                                }}
                              >
                                Unassign
                              </button>
                            </div>
                          )}
                          {pool.length > 0 && (
                            <datalist id={listId}>
                              {pool.map((name) => (
                                <option key={name} value={name} />
                              ))}
                            </datalist>
                          )}
                          {poolNames.length > 0 && (
                            <div className="chip-list" style={{ marginTop: '0.25rem' }}>
                              {poolNames.map((name) => (
                                <button
                                  key={name}
                                  type="button"
                                  className="small"
                                  style={{ fontWeight: 700 }}
                                  onClick={() => {
                                    const nextParts = configuredOfficials.map((_, i) =>
                                      i === idx ? name : (currentParts[i] ?? ''),
                                    );
                                    updateAssignedOfficial(
                                      site.id,
                                      nextParts.map((s) => s.trim()).join(', '),
                                    );
                                  }}
                                >
                                  {name}
                                </button>
                              ))}
                            </div>
                          )}
                        </label>
                      </div>
                    );
                  })
                ) : (
                  <label>
                    <span>Official (optional ad-hoc)</span>
                    <input
                      type="text"
                      autoFocus
                      placeholder="Optional ad-hoc official"
                      value={currentRaw}
                      onChange={(e) => updateAssignedOfficial(site.id, e.target.value)}
                    />
                  </label>
                )}
                </div>
              </div>
                </div>
              </div>
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
}
