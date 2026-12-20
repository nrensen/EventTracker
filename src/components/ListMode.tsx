import { useEffect, useMemo, useState } from 'react';
import type { ClubConfig, EventDefinition } from '../types/config';
import {
  clearPendingOrder,
  formatElapsed,
  loadAssignedOfficials,
  loadMeetState,
  loadPendingOrder,
  saveAssignedOfficials,
  saveMeetState,
  savePendingOrder,
  sortPendingEvents,
  type EventStatus,
  type MeetStateMap,
  type ScheduledState,
} from '../config/meetState';
import { loadSelectedProgrammeId, saveSelectedProgrammeId } from '../config/storage';

interface ListModeProps {
  config: ClubConfig;
  onResetMeet?: () => void;
}

export function ListMode({ config, onResetMeet }: ListModeProps) {
  const [selectedProgrammeId, setSelectedProgrammeId] = useState<string>(() => {
    const saved = loadSelectedProgrammeId();
    if (saved && config.programmes.some((p) => p.id === saved)) return saved;
    return config.programmes[0]?.id ?? '';
  });
  const [meetState, setMeetState] = useState<MeetStateMap>(() =>
    selectedProgrammeId ? loadMeetState(config.club.code, selectedProgrammeId) : {},
  );
  const [pendingOrder, setPendingOrder] = useState<string[]>(() =>
    selectedProgrammeId ? loadPendingOrder(config.club.code, selectedProgrammeId) : [],
  );
  const [assignedOfficials, setAssignedOfficials] = useState<Record<string, string>>(() =>
    selectedProgrammeId ? loadAssignedOfficials(config.club.code, selectedProgrammeId) : {},
  );
  const [showOfficialsModal, setShowOfficialsModal] = useState(false);
  const [showResetMeetConfirm, setShowResetMeetConfirm] = useState(false);
  const [draggedPendingId, setDraggedPendingId] = useState<string | null>(null);
  const [dragOverPendingId, setDragOverPendingId] = useState<string | null>(null);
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
    setMeetState(loadMeetState(config.club.code, activeProgramme.id));
    setPendingOrder(loadPendingOrder(config.club.code, activeProgramme.id));
    setAssignedOfficials(loadAssignedOfficials(config.club.code, activeProgramme.id));
  }, [config.club.code, activeProgramme]);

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
    saveMeetState(config.club.code, activeProgramme.id, nextState);
  }

  function updateAssignedOfficial(categoryId: string, name: string) {
    if (!activeProgramme) return;
    const next = { ...assignedOfficials, [categoryId]: name };
    setAssignedOfficials(next);
    saveAssignedOfficials(config.club.code, activeProgramme.id, next);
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
    for (const cat of config.eventCategories) {
      if (cat.siteIds.length === 0) continue;
      if (!cat.siteIds.some((sid) => !unavailableSiteIds.has(sid))) {
        set.add(cat.id);
      }
    }
    return set;
  }, [config.eventCategories, unavailableSiteIds]);

  function handleResetMeet() {
    if (!activeProgramme) return;
    setShowResetMeetConfirm(true);
  }

  function confirmResetMeet() {
    if (!activeProgramme) return;
    setMeetState({});
    setPendingOrder([]);
    saveMeetState(config.club.code, activeProgramme.id, {});
    clearPendingOrder(config.club.code, activeProgramme.id);
    onResetMeet?.();
    setShowResetMeetConfirm(false);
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
    const unavailableCategoryIds = new Set<string>();
    for (const cat of config.eventCategories) {
      if (cat.keyOfficials && cat.keyOfficials.length > 0 && !assignedOfficials[cat.id]?.trim()) {
        unavailableCategoryIds.add(cat.id);
      }
    }

    const sortedPending = sortPendingEvents(
      pending,
      config.ageGroups,
      config.eventCategories,
      pendingOrder,
      unavailableCategoryIds,
    );

    return { firstCall, active, pending: sortedPending, complete, total: programmeEvents.length };
  }, [programmeEvents, meetState, pendingOrder, assignedOfficials, config.ageGroups, config.eventCategories]);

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
    savePendingOrder(config.club.code, activeProgramme.id, next);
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
          <select
            aria-label="Programme"
            value={activeProgramme.id}
            onChange={(e) => {
              setSelectedProgrammeId(e.target.value);
              saveSelectedProgrammeId(e.target.value);
            }}
            className="programme-select"
          >
            {config.programmes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button type="button" className="danger" onClick={handleResetMeet}>
            Reset
          </button>
          <button
            type="button"
            onClick={() => setShowOfficialsModal(true)}
            title="Assign or change today's key officials (supports ad-hoc names)"
          >
            Officials{unavailableSiteIds.size > 0 ? ` (${unavailableSiteIds.size} missing)` : ''}
          </button>
          <span className="grid-progress">
            {buckets.complete}/{buckets.total} complete
          </span>
        </div>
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
                  onDragStart={() => {
                    setDragOverPendingId(null);
                    setDraggedPendingId(ev.id);
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDragEnter={() => {
                    if (draggedPendingId && draggedPendingId !== ev.id) {
                      movePendingItem(draggedPendingId, ev.id);
                    }
                  }}
                  onDrop={() => {
                    setDragOverPendingId(null);
                    setDraggedPendingId(null);
                  }}
                  onDragEnd={() => {
                    setDragOverPendingId(null);
                    setDraggedPendingId(null);
                  }}
                  className={`list-card draggable-row${draggedPendingId === ev.id ? ' dragging' : ''}${
                    dragOverPendingId === ev.id && draggedPendingId !== ev.id ? ' card-drop-target' : ''
                  }`}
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

      {showResetMeetConfirm && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="list-reset-meet-title"
          onClick={() => setShowResetMeetConfirm(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 id="list-reset-meet-title">Reset meet?</h2>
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

      {showOfficialsModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="list-officials-modal-title"
          onClick={() => setShowOfficialsModal(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 id="list-officials-modal-title">Today&apos;s Key Officials</h2>
            <p className="muted">
              Pick a configured official or type any ad-hoc name for each site. Events are only
              deprioritised when none of their allowed sites have a key official assigned.
            </p>
            <div className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
              {config.sites.map((site) => {
                const listId = `list-site-officials-${site.id}`;
                const value = assignedOfficials[site.id] ?? '';
                const isMissing = unavailableSiteIds.has(site.id);
                return (
                  <label key={site.id} className={isMissing ? 'has-error' : ''}>
                    <span>
                      {site.name}
                      {isMissing ? ' — unavailable' : ''}
                    </span>
                    <input
                      type="text"
                      list={listId}
                      placeholder={
                        site.keyOfficials?.length
                          ? 'Pick or type name (blank = unavailable)'
                          : 'Optional ad-hoc official'
                      }
                      value={value}
                      onChange={(e) => updateAssignedOfficial(site.id, e.target.value)}
                    />
                    <datalist id={listId}>
                      {(() => {
                        const poolIds = new Set(
                          (site.keyOfficials ?? []).flatMap((o) => o.personIds ?? []),
                        );
                        const allPeople = config.people ?? [];
                        const ordered = [
                          ...allPeople.filter((pe) => poolIds.has(pe.id)),
                          ...allPeople.filter((pe) => !poolIds.has(pe.id)),
                        ];
                        return ordered.map((pe) => <option key={pe.id} value={pe.name} />);
                      })()}
                    </datalist>
                  </label>
                );
              })}
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="primary"
                onClick={() => setShowOfficialsModal(false)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
