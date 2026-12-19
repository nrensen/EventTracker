import type { ClubConfig } from '../types/config';

export type DeletableSection = 'ageGroups' | 'eventCategories' | 'events' | 'sites';

export interface CascadeDeletePlan {
  targetLabel: string;
  dependentDescriptions: string[];
  apply: (config: ClubConfig) => ClubConfig;
}

function formatEventLabel(config: ClubConfig, eventId: string): string {
  const ev = config.events.find((e) => e.id === eventId);
  if (!ev) return eventId;
  const ag = config.ageGroups.find((a) => a.id === ev.ageGroupId)?.label ?? ev.ageGroupId;
  const cat = config.eventCategories.find((c) => c.id === ev.eventCategoryId)?.name ?? ev.eventCategoryId;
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
    const eventsToRemove = config.events.filter((ev) => ev.ageGroupId === id);
    const removedEventIds = new Set(eventsToRemove.map((ev) => ev.id));

    for (const ev of eventsToRemove) {
      dependents.push(`Event: ${formatEventLabel(config, ev.id)}`);
    }
    for (const prog of config.programmes) {
      const hits = prog.eventIds.filter((eid) => removedEventIds.has(eid));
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
        events: prev.events.filter((ev) => ev.ageGroupId !== id),
        programmes: prev.programmes.map((prog) => ({
          ...prog,
          eventIds: prog.eventIds.filter((eid) => !removedEventIds.has(eid)),
        })),
      }),
    };
  }

  if (section === 'eventCategories') {
    const cat = config.eventCategories.find((c) => c.id === id);
    const targetLabel = cat ? `Event Category "${cat.name}"` : `Event Category "${id}"`;
    const eventsToRemove = config.events.filter((ev) => ev.eventCategoryId === id);
    const removedEventIds = new Set(eventsToRemove.map((ev) => ev.id));

    for (const ev of eventsToRemove) {
      dependents.push(`Event: ${formatEventLabel(config, ev.id)}`);
    }
    for (const prog of config.programmes) {
      const hits = prog.eventIds.filter((eid) => removedEventIds.has(eid));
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
        eventCategories: prev.eventCategories.filter((c) => c.id !== id),
        events: prev.events.filter((ev) => ev.eventCategoryId !== id),
        programmes: prev.programmes.map((prog) => ({
          ...prog,
          eventIds: prog.eventIds.filter((eid) => !removedEventIds.has(eid)),
        })),
      }),
    };
  }

  if (section === 'events') {
    const targetLabel = `Event "${formatEventLabel(config, id)}"`;
    for (const prog of config.programmes) {
      if (prog.eventIds.includes(id)) {
        dependents.push(`Programme "${prog.name}": removes this event`);
      }
    }

    return {
      targetLabel,
      dependentDescriptions: dependents,
      apply: (prev) => ({
        ...prev,
        events: prev.events.filter((ev) => ev.id !== id),
        programmes: prev.programmes.map((prog) => ({
          ...prog,
          eventIds: prog.eventIds.filter((eid) => eid !== id),
        })),
      }),
    };
  }

  // sites
  const site = config.sites.find((s) => s.id === id);
  const targetLabel = site ? `Site "${site.name}"` : `Site "${id}"`;

  for (const cat of config.eventCategories) {
    if (cat.siteIds.includes(id)) {
      dependents.push(`Event Category "${cat.name}": removes this site`);
    }
  }
  for (const ev of config.events) {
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
      eventCategories: prev.eventCategories.map((c) => ({
        ...c,
        siteIds: c.siteIds.filter((sid) => sid !== id),
      })),
      events: prev.events.map((ev) => ({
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
