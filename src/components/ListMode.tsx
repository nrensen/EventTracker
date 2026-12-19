import { useEffect, useMemo, useState } from 'react';
import type { ClubConfig, EventDefinition } from '../types/config';
import {
  clearPendingOrder,
  formatElapsed,
  loadMeetState,
  loadPendingOrder,
  saveMeetState,
  savePendingOrder,
  sortPendingEvents,
  type EventStatus,
  type MeetStateMap,
  type ScheduledState,
} from '../config/meetState';

interface ListModeProps {
  config: ClubConfig;
}

export function ListMode({ config }: ListModeProps) {
  const [selectedProgrammeId, setSelectedProgrammeId] = useState<string>(
    () => config.programmes[0]?.id ?? '',
  );
  const [meetState, setMeetState] = useState<MeetStateMap>(() =>
    selectedProgrammeId ? loadMeetState(config.club.shortCode, selectedProgrammeId) : {},
  );
  const [pendingOrder, setPendingOrder] = useState<string[]>(() =>
    selectedProgrammeId ? loadPendingOrder(config.club.shortCode, selectedProgrammeId) : [],
  );
  const [draggedPendingId, setDraggedPendingId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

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

  const programmeEvents = useMemo(() => {
    if (!activeProgramme) return [];
    const allowedIds = new Set(activeProgramme.eventIds);
    return config.events.filter((ev) => allowedIds.has(ev.id));
  }, [activeProgramme, config.events]);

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
  }

  function handleResetMeet() {
    if (!activeProgramme) return;
    if (!window.confirm(`Reset all event statuses for "${activeProgramme.name}"?`)) return;
    setMeetState({});
    setPendingOrder([]);
    saveMeetState(config.club.shortCode, activeProgramme.id, {});
    clearPendingOrder(config.club.shortCode, activeProgramme.id);
  }

  const getLabel = (ev: EventDefinition) => {
    const ag = config.ageGroups.find((a) => a.id === ev.ageGroupId)?.label ?? ev.ageGroupId;
    const cat = config.eventCategories.find((c) => c.id === ev.eventCategoryId);
    return { ag, catName: cat?.name ?? ev.eventCategoryId, abbr: cat?.abbreviation ?? '' };
  };

  const buckets = useMemo(() => {
    const firstCall: EventDefinition[] = [];
    const active: EventDefinition[] = [];
    const pending: EventDefinition[] = [];
    let complete = 0;

    for (const ev of programmeEvents) {
      const st = meetState[ev.id]?.status ?? 'pending';
      if (st === 'first_call') firstCall.push(ev);
      else if (st === 'active') active.push(ev);
      else if (st === 'complete') complete += 1;
      else pending.push(ev);
    }

    firstCall.sort((a, b) => (meetState[a.id]?.firstCallAt ?? 0) - (meetState[b.id]?.firstCallAt ?? 0));
    active.sort((a, b) => (meetState[a.id]?.activatedAt ?? 0) - (meetState[b.id]?.activatedAt ?? 0));
    const sortedPending = sortPendingEvents(
      pending,
      config.ageGroups,
      config.eventCategories,
      pendingOrder,
    );

    return { firstCall, active, pending: sortedPending, complete, total: programmeEvents.length };
  }, [programmeEvents, meetState, pendingOrder, config.ageGroups, config.eventCategories]);

  function movePendingItem(fromId: string, toId: string) {
    if (!activeProgramme || fromId === toId) return;
    const currentIds = buckets.pending.map((ev) => ev.id);
    const fromIdx = currentIds.indexOf(fromId);
    const toIdx = currentIds.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = currentIds.slice();
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setPendingOrder(next);
    savePendingOrder(config.club.shortCode, activeProgramme.id, next);
  }

  if (!activeProgramme) {
    return (
      <section className="placeholder-view">
        <h1>List Mode</h1>
        <p className="muted">No programmes defined yet. Add one in Config Mode to view events.</p>
      </section>
    );
  }

  return (
    <section className="list-mode">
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
            {buckets.complete}/{buckets.total} complete
          </span>
        </div>
        <button type="button" className="danger small" onClick={handleResetMeet}>
          Reset Meet
        </button>
      </div>

      <div className="list-columns">
        <div className="list-column">
          <h2 className="list-col-header amber">
            1st Call / Marshalling <span>{buckets.firstCall.length}</span>
          </h2>
          {buckets.firstCall.length === 0 ? (
            <p className="list-empty">No events currently at 1st call.</p>
          ) : (
            buckets.firstCall.map((ev) => {
              const { ag, catName } = getLabel(ev);
              const state = meetState[ev.id];
              const elapsedMs =
                state?.firstCallAt !== undefined ? now - state.firstCallAt : 0;
              const isOverdue =
                elapsedMs >= config.schedulingRules.firstToSecondCallSeconds * 1000;
              return (
                <div key={ev.id} className={`list-card first-call${isOverdue ? ' overdue' : ''}`}>
                  <div className="list-card-top">
                    <strong>
                      {ag} — {catName}
                    </strong>
                    <span className="cell-timer">{formatElapsed(elapsedMs)}</span>
                  </div>
                  <div className="list-card-actions">
                    <button
                      type="button"
                      className="small"
                      onClick={() => transitionEvent(ev, 'pending')}
                    >
                      Pending
                    </button>
                    <button
                      type="button"
                      className="primary small"
                      onClick={() => transitionEvent(ev, 'active')}
                    >
                      Activate
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="list-column">
          <h2 className="list-col-header blue">
            Active / At Site <span>{buckets.active.length}</span>
          </h2>
          {buckets.active.length === 0 ? (
            <p className="list-empty">No active events at site.</p>
          ) : (
            buckets.active.map((ev) => {
              const { ag, catName } = getLabel(ev);
              const state = meetState[ev.id];
              return (
                <div key={ev.id} className="list-card active">
                  <div className="list-card-top">
                    <strong>
                      {ag} — {catName}
                    </strong>
                    <span className="cell-timer">
                      {state?.activatedAt ? formatElapsed(now - state.activatedAt) : '0:00'}
                    </span>
                  </div>
                  <div className="list-card-actions">
                    <button
                      type="button"
                      className="small"
                      onClick={() => transitionEvent(ev, 'first_call')}
                    >
                      1st Call
                    </button>
                    <button
                      type="button"
                      className="primary small"
                      onClick={() => transitionEvent(ev, 'complete')}
                    >
                      Complete
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="list-column" onDragOver={(e) => e.preventDefault()}>
          <h2 className="list-col-header">
            Pending (Drag to reorder) <span>{buckets.pending.length}</span>
          </h2>
          {buckets.pending.length === 0 ? (
            <p className="list-empty">No pending events remaining.</p>
          ) : (
            buckets.pending.map((ev) => {
              const { ag, catName } = getLabel(ev);
              return (
                <div
                  key={ev.id}
                  draggable
                  onDragStart={() => setDraggedPendingId(ev.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDragEnter={() => {
                    if (draggedPendingId && draggedPendingId !== ev.id) {
                      movePendingItem(draggedPendingId, ev.id);
                    }
                  }}
                  onDrop={() => setDraggedPendingId(null)}
                  onDragEnd={() => setDraggedPendingId(null)}
                  className={`list-card draggable-row${draggedPendingId === ev.id ? ' dragging' : ''}`}
                >
                  <div className="list-card-top">
                    <strong>
                      ⋮⋮ {ag} — {catName}
                    </strong>
                    <span className="muted-small">{ev.estimatedMinutes}m</span>
                  </div>
                  <div className="list-card-actions">
                    <button
                      type="button"
                      className="primary small"
                      onClick={() => transitionEvent(ev, 'first_call')}
                    >
                      Issue 1st Call
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
