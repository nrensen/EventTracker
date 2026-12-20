import type { ClubConfig } from '../types/config';

export type DeletableSection = 'ageGroups' | 'events' | 'ageEvents' | 'sites';

export interface CascadeDeletePlan {
  targetLabel: string;
  dependentDescriptions: string[];
  apply: (config: ClubConfig) => ClubConfig;
}

function formatEventLabel(config: ClubConfig, eventId: string): string {
  const ev = config.ageEvents.find((e) => e.id === eventId);
  if (!ev) return eventId;
  const ag = config.ageGroups.find((a) => a.id === ev.ageGroupId)?.label ?? ev.ageGroupId;
  const cat = config.events.find((c) => c.id === ev.eventId)?.name ?? ev.eventId;
  return `${ag} — ${cat}`;
}

export function planCascadeDelete(
  config: ClubConfig,
  section: DeletableSection,
  id: string,
): CascadeDeletePlan {
  const dependents: string[] = [];

  if (section === 'ageGroups') {
    const ag = config.ageGroups.find((a) => a.id === id);
    const targetLabel = ag ? `Age Group "${ag.label}"` : `Age Group "${id}"`;
    const eventsToRemove = config.ageEvents.filter((ev) => ev.ageGroupId === id);
    const removedEventIds = new Set(eventsToRemove.map((ev) => ev.id));

    for (const ev of eventsToRemove) {
      dependents.push(`Event: ${formatEventLabel(config, ev.id)}`);
    }
    for (const prog of config.programmes) {
      const hits = prog.ageEventIds.filter((eid) => removedEventIds.has(eid));
      if (hits.length > 0) {
        dependents.push(
          `Programme "${prog.name}": removes ${hits.length} event reference(s)`,
        );
      }
    }

    return {
      targetLabel,
      dependentDescriptions: dependents,
      apply: (prev) => ({
        ...prev,
        ageGroups: prev.ageGroups.filter((a) => a.id !== id),
        ageEvents: prev.ageEvents.filter((ev) => ev.ageGroupId !== id),
        programmes: prev.programmes.map((prog) => ({
          ...prog,
          ageEventIds: prog.ageEventIds.filter((eid) => !removedEventIds.has(eid)),
        })),
      }),
    };
  }

  if (section === 'events') {
    const cat = config.events.find((c) => c.id === id);
    const targetLabel = cat ? `Event Category "${cat.name}"` : `Event Category "${id}"`;
    const eventsToRemove = config.ageEvents.filter((ev) => ev.eventId === id);
    const removedEventIds = new Set(eventsToRemove.map((ev) => ev.id));

    for (const ev of eventsToRemove) {
      dependents.push(`Event: ${formatEventLabel(config, ev.id)}`);
    }
    for (const prog of config.programmes) {
      const hits = prog.ageEventIds.filter((eid) => removedEventIds.has(eid));
      if (hits.length > 0) {
        dependents.push(
          `Programme "${prog.name}": removes ${hits.length} event reference(s)`,
        );
      }
    }

    return {
      targetLabel,
      dependentDescriptions: dependents,
      apply: (prev) => ({
        ...prev,
        events: prev.events.filter((c) => c.id !== id),
        ageEvents: prev.ageEvents.filter((ev) => ev.eventId !== id),
        programmes: prev.programmes.map((prog) => ({
          ...prog,
          ageEventIds: prog.ageEventIds.filter((eid) => !removedEventIds.has(eid)),
        })),
      }),
    };
  }

  if (section === 'ageEvents') {
    const targetLabel = `Event "${formatEventLabel(config, id)}"`;
    for (const prog of config.programmes) {
      if (prog.ageEventIds.includes(id)) {
        dependents.push(`Programme "${prog.name}": removes this event`);
      }
    }

    return {
      targetLabel,
      dependentDescriptions: dependents,
      apply: (prev) => ({
        ...prev,
        ageEvents: prev.ageEvents.filter((ev) => ev.id !== id),
        programmes: prev.programmes.map((prog) => ({
          ...prog,
          ageEventIds: prog.ageEventIds.filter((eid) => eid !== id),
        })),
      }),
    };
  }

  // sites
  const site = config.sites.find((s) => s.id === id);
  const targetLabel = site ? `Site "${site.name}"` : `Site "${id}"`;

  for (const cat of config.events) {
    if (cat.siteIds.includes(id)) {
      dependents.push(`Event Category "${cat.name}": removes this site`);
    }
  }
  for (const ev of config.ageEvents) {
    if (ev.siteIds?.includes(id)) {
      dependents.push(`Event "${formatEventLabel(config, ev.id)}": removes this site override`);
    }
  }

  const hintHits = (config.schedulingRules.sequencingHints ?? []).filter((h) => h.siteId === id);
  if (hintHits.length > 0) {
    dependents.push(`Scheduling Rules: removes ${hintHits.length} sequencing hint(s)`);
  }

  return {
    targetLabel,
    dependentDescriptions: dependents,
    apply: (prev) => ({
      ...prev,
      sites: prev.sites.filter((s) => s.id !== id),
      events: prev.events.map((c) => ({
        ...c,
        siteIds: c.siteIds.filter((sid) => sid !== id),
      })),
      ageEvents: prev.ageEvents.map((ev) => ({
        ...ev,
        siteIds: ev.siteIds ? ev.siteIds.filter((sid) => sid !== id) : undefined,
      })),
      schedulingRules: {
        ...prev.schedulingRules,
        sequencingHints: prev.schedulingRules.sequencingHints?.filter((h) => h.siteId !== id),
      },
    }),
  };
}
