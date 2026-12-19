import { useEffect, useMemo, useState } from 'react';
import type { ClubConfig, EventDefinition } from '../types/config';
import {
  clearPendingOrder,
  deferEventPastTopN,
  loadPendingOrder,
  savePendingOrder,
  sortPendingEvents,
} from '../config/meetState';

type EventStatus = 'pending' | 'first_call' | 'active' | 'complete';
type GridFilter = 'all' | 'remaining' | 'pending' | 'first_call' | 'active';

interface ScheduledState {
  status: EventStatus;
  firstCallAt?: number;
  activatedAt?: number;
  completedAt?: number;
}

type MeetStateMap = Record<string, ScheduledState>;

interface GridModeProps {
  config: ClubConfig;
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

function formatCountdown(remainingMs: number): string {
  const isOverdue = remainingMs < 0;
  const totalSeconds = Math.floor(Math.abs(remainingMs) / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${isOverdue ? '-' : ''}${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatClock(timestamp?: number): string {
  if (!timestamp) return '—';
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function GridMode({ config }: GridModeProps) {
  const [selectedProgrammeId, setSelectedProgrammeId] = useState<string>(
    () => config.programmes[0]?.id ?? '',
  );
  const [filter, setFilter] = useState<GridFilter>('all');
  const [showHints, setShowHints] = useState(false);
  const [meetState, setMeetState] = useState<MeetStateMap>(() =>
    selectedProgrammeId ? loadMeetState(config.club.shortCode, selectedProgrammeId) : {},
  );
  const [pendingOrder, setPendingOrder] = useState<string[]>(() =>
    selectedProgrammeId ? loadPendingOrder(config.club.shortCode, selectedProgrammeId) : [],
  );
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
    setMeetState(loadMeetState(config.club.shortCode, activeProgramme.id));
    setPendingOrder(loadPendingOrder(config.club.shortCode, activeProgramme.id));
  }, [config.club.shortCode, activeProgramme]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const programmeEventMap = useMemo(() => {
    const map = new Map<string, EventDefinition>();
    if (!activeProgramme) return map;
    const allowedIds = new Set(activeProgramme.eventIds);
    for (const ev of config.events) {
      if (allowedIds.has(ev.id)) {
        map.set(`${ev.ageGroupId}::${ev.eventCategoryId}`, ev);
      }
    }
    return map;
  }, [activeProgramme, config.events]);

  const sortedAgeGroups = useMemo(
    () => config.ageGroups.slice().sort((a, b) => a.sortOrder - b.sortOrder),
    [config.ageGroups],
  );

  const sortedCategories = useMemo(
    () =>
      config.eventCategories
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    [config.eventCategories],
  );

  const getStatus = (eventId: string): EventStatus => meetState[eventId]?.status ?? 'pending';

  const matchesFilter = (ev: EventDefinition): boolean => {
    const status = getStatus(ev.id);
    if (filter === 'all') return true;
    if (filter === 'remaining') return status !== 'complete';
    return status === filter;
  };

  const visibleAgeGroups = useMemo(() => {
    if (filter === 'all') return sortedAgeGroups;
    return sortedAgeGroups.filter((ag) =>
      sortedCategories.some((cat) => {
        const ev = programmeEventMap.get(`${ag.id}::${cat.id}`);
        return ev && matchesFilter(ev);
      }),
    );
  }, [filter, sortedAgeGroups, sortedCategories, programmeEventMap, meetState]);

  const visibleCategories = useMemo(() => {
    if (filter === 'all') return sortedCategories;
    return sortedCategories.filter((cat) =>
      sortedAgeGroups.some((ag) => {
        const ev = programmeEventMap.get(`${ag.id}::${cat.id}`);
        return ev && matchesFilter(ev);
      }),
    );
  }, [filter, sortedAgeGroups, sortedCategories, programmeEventMap, meetState]);

  function transitionEvent(ev: EventDefinition, nextStatus: EventStatus) {
    if (!activeProgramme) return;
    const current = meetState[ev.id] ?? { status: 'pending' as EventStatus };
    const timestamp = Date.now();
    let nextEntry: ScheduledState;
    if (nextStatus === 'pending') {
      nextEntry = { status: 'pending' };
    } else if (nextStatus === 'first_call') {
      nextEntry = {
        status: 'first_call',
        firstCallAt: current.firstCallAt ?? timestamp,
      };
    } else if (nextStatus === 'active') {
      nextEntry = {
        status: 'active',
        firstCallAt: current.firstCallAt,
        activatedAt: current.activatedAt ?? timestamp,
      };
    } else {
      nextEntry = {
        status: 'complete',
        firstCallAt: current.firstCallAt,
        activatedAt: current.activatedAt,
        completedAt: timestamp,
      };
    }
    const nextState: MeetStateMap = { ...meetState, [ev.id]: nextEntry };
    setMeetState(nextState);
    saveMeetState(config.club.shortCode, activeProgramme.id, nextState);
    setInspectedEventId(null);
  }

  function handleResetMeet() {
    if (!activeProgramme) return;
    if (!window.confirm(`Reset all event statuses for "${activeProgramme.name}"?`)) return;
    setMeetState({});
    setPendingOrder([]);
    saveMeetState(config.club.shortCode, activeProgramme.id, {});
    clearPendingOrder(config.club.shortCode, activeProgramme.id);
  }

  const orderedPending = useMemo(() => {
    const pendingList: EventDefinition[] = [];
    for (const ev of programmeEventMap.values()) {
      if (getStatus(ev.id) === 'pending') {
        pendingList.push(ev);
      }
    }
    return sortPendingEvents(
      pendingList,
      config.ageGroups,
      config.eventCategories,
      pendingOrder,
    );
  }, [programmeEventMap, meetState, pendingOrder, config.ageGroups, config.eventCategories]);

  const hintRankMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!showHints) return map;
    orderedPending.slice(0, 3).forEach((ev, idx) => map.set(ev.id, idx + 1));
    return map;
  }, [showHints, orderedPending]);

  function skipHint(eventId: string) {
    if (!activeProgramme) return;
    const currentIds = orderedPending.map((ev) => ev.id);
    const nextOrder = deferEventPastTopN(currentIds, eventId, 3);
    setPendingOrder(nextOrder);
    savePendingOrder(config.club.shortCode, activeProgramme.id, nextOrder);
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
          <label className="inline-label">
            <span>Programme</span>
            <select
              value={activeProgramme.id}
              onChange={(e) => setSelectedProgrammeId(e.target.value)}
            >
              {config.programmes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <span className="grid-progress">
            {counts.complete}/{counts.total} complete
          </span>
        </div>

        <div className="grid-toolbar-group">
          <button
            type="button"
            className={filter === 'all' ? 'toolbar-active' : ''}
            onClick={() => setFilter('all')}
          >
            All ({counts.total})
          </button>
          <button
            type="button"
            className={filter === 'remaining' ? 'toolbar-active' : ''}
            onClick={() => setFilter('remaining')}
          >
            Remaining ({counts.remaining})
          </button>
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
            className={showHints ? 'toolbar-active amber' : ''}
            title="Highlight the top 3 suggested pending events"
            onClick={() => setShowHints((v) => !v)}
          >
            Hints: {showHints ? 'On' : 'Off'}
          </button>
          <button type="button" className="danger small" onClick={handleResetMeet}>
            Reset Meet
          </button>
        </div>
      </div>

      <div className="grid-scroll">
        {visibleAgeGroups.length === 0 || visibleCategories.length === 0 ? (
          <div className="placeholder-view">
            <h2>
              {filter === 'remaining'
                ? 'All events complete!'
                : filter !== 'all'
                  ? `No events currently in ${STATUS_LABELS[filter]}`
                  : 'No events scheduled'}
            </h2>
            <p className="muted">
              Select <strong>All</strong> to view the full grid, or click{' '}
              <strong>Reset Meet</strong> to start fresh.
            </p>
          </div>
        ) : (
          <table className="programme-grid">
            <thead>
              <tr>
                <th className="corner-cell">Event</th>
                {visibleAgeGroups.map((ag) => (
                  <th key={ag.id}>{ag.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleCategories.map((cat) => (
                <tr key={cat.id}>
                  <th className="row-header" title={cat.name}>
                    {cat.abbreviation}
                    <div className="th-sub">{cat.name}</div>
                  </th>
                  {visibleAgeGroups.map((ag) => {
                    const ev = programmeEventMap.get(`${ag.id}::${cat.id}`);
                    if (!ev) {
                      return <td key={ag.id} className="grid-cell empty" />;
                    }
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
                    const hintRank = state.status === 'pending' ? hintRankMap.get(ev.id) : undefined;
                    return (
                      <td
                        key={ag.id}
                        className={`grid-cell status-${state.status}${isDimmed ? ' dimmed' : ''}${isOverdue ? ' overdue' : ''}${hintRank ? ' hinted' : ''}`}
                      >
                        <button
                          type="button"
                          className="cell-btn"
                          title={`${ag.label} ${cat.name} — ${STATUS_LABELS[state.status]}${
                            hintRank
                              ? ` (Suggested #${hintRank} — click to issue 1st call)`
                              : state.status === 'pending'
                                ? ' (click to issue 1st call)'
                                : state.status === 'first_call'
                                  ? ' (click to activate)'
                                  : ' (click for details & actions)'
                          }`}
                          onClick={() => {
                            if (state.status === 'pending') {
                              transitionEvent(ev, 'first_call');
                            } else if (state.status === 'first_call') {
                              transitionEvent(ev, 'active');
                            } else {
                              setInspectedEventId(ev.id);
                            }
                          }}
                        >
                          {hintRank && (
                            <span className="hint-badge" aria-label={`Suggested number ${hintRank}`}>
                              {hintRank}
                            </span>
                          )}
                          <span className="cell-abbr">{cat.abbreviation}</span>
                          {timerRef && (
                            <span className="cell-timer">{formatElapsed(now - timerRef)}</span>
                          )}
                          {state.status === 'complete' && <span className="cell-x" aria-hidden="true" />}
                        </button>
                        {hintRank && (
                          <button
                            type="button"
                            className="hint-skip-btn"
                            title="Skip this suggestion (moves to #4)"
                            aria-label={`Skip ${ag.label} ${cat.name} suggestion`}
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
              ))}
            </tbody>
          </table>
        )}
      </div>

      {inspectedEventId && (() => {
        const ev = config.events.find((e) => e.id === inspectedEventId);
        if (!ev) return null;
        const ag = config.ageGroups.find((a) => a.id === ev.ageGroupId);
        const cat = config.eventCategories.find((c) => c.id === ev.eventCategoryId);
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
              <h2 id="event-detail-title">
                {ag?.label ?? ev.ageGroupId} — {cat?.name ?? ev.eventCategoryId}
              </h2>
              <p className="muted">Status: {STATUS_LABELS[state.status]}</p>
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
              {ev.technicalNotes && (
                <p className="field-hint">
                  <strong>Notes:</strong> {ev.technicalNotes}
                </p>
              )}
              {ev.record && (
                <p className="field-hint">
                  <strong>Record:</strong> {ev.record.mark} ({ev.record.holder}
                  {ev.record.year ? `, ${ev.record.year}` : ''})
                </p>
              )}
              <div className="modal-actions">
                {state.status === 'pending' && (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => transitionEvent(ev, 'first_call')}
                  >
                    Issue 1st Call
                  </button>
                )}
                {state.status === 'first_call' && (
                  <>
                    <button
                      type="button"
                      className="danger"
                      onClick={() => transitionEvent(ev, 'pending')}
                    >
                      Back to Pending
                    </button>
                    <button
                      type="button"
                      className="primary"
                      onClick={() => transitionEvent(ev, 'active')}
                    >
                      Activate (2nd Call)
                    </button>
                  </>
                )}
                {state.status === 'active' && (
                  <>
                    <button
                      type="button"
                      className="danger"
                      onClick={() => transitionEvent(ev, 'first_call')}
                    >
                      Back to 1st Call
                    </button>
                    <button
                      type="button"
                      className="primary"
                      onClick={() => transitionEvent(ev, 'complete')}
                    >
                      Mark Complete
                    </button>
                  </>
                )}
                {state.status === 'complete' && (
                  <>
                    <button
                      type="button"
                      className="danger"
                      onClick={() => transitionEvent(ev, 'pending')}
                    >
                      Reset to Pending
                    </button>
                    <button
                      type="button"
                      onClick={() => transitionEvent(ev, 'active')}
                    >
                      Back to Active
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setInspectedEventId(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
}
