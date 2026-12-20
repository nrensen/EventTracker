import type { ClubConfig, ValidationIssue, ValidationResult } from '../types/config';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function checkUniqueIds(
  items: unknown[],
  section: string,
  issues: ValidationIssue[],
): Set<string> {
  const ids = new Set<string>();
  items.forEach((item, index) => {
    if (!isRecord(item) || !isNonEmptyString(item.id)) {
      issues.push({ path: `${section}[${index}].id`, message: 'Must be a non-empty string.' });
      return;
    }
    if (ids.has(item.id)) {
      issues.push({ path: `${section}[${index}].id`, message: `Duplicate id "${item.id}".` });
    }
    ids.add(item.id);
  });
  return ids;
}

export function validateClubConfig(raw: unknown): ValidationResult {
  const issues: ValidationIssue[] = [];

  if (!isRecord(raw)) {
    return {
      valid: false,
      issues: [{ path: '$', message: 'Config must be a JSON object.' }],
    };
  }

  if (raw.schemaVersion !== 2) {
    issues.push({
      path: 'schemaVersion',
      message: 'Must be 2.',
    });
  }

  // club
  if (!isRecord(raw.club)) {
    issues.push({ path: 'club', message: 'Must be an object.' });
  } else {
    if (!isNonEmptyString(raw.club.name)) {
      issues.push({ path: 'club.name', message: 'Must be a non-empty string.' });
    }
    if (!isNonEmptyString(raw.club.code)) {
      issues.push({ path: 'club.code', message: 'Must be a non-empty string.' });
    }
  }

  // people
  const personIds = new Set<string>();
  if (!Array.isArray(raw.people)) {
    issues.push({ path: 'people', message: 'Must be an array.' });
  } else {
    for (const id of checkUniqueIds(raw.people, 'people', issues)) {
      personIds.add(id);
    }
    raw.people.forEach((person, i) => {
      if (!isRecord(person)) return;
      if (!isNonEmptyString(person.name)) {
        issues.push({ path: `people[${i}].name`, message: `Person #${i + 1}: name is required.` });
      }
    });
  }

  // roles
  if (!Array.isArray(raw.roles)) {
    issues.push({ path: 'roles', message: 'Must be an array.' });
  } else {
    checkUniqueIds(raw.roles, 'roles', issues);
    raw.roles.forEach((pos, i) => {
      if (!isRecord(pos)) return;
      const label = isNonEmptyString(pos.title) ? `Role "${pos.title}"` : `Role #${i + 1}`;
      if (!isNonEmptyString(pos.title)) {
        issues.push({ path: `roles[${i}].title`, message: `${label}: title is required.` });
      }
      if (pos.personId !== undefined && (typeof pos.personId !== 'string' || !personIds.has(pos.personId))) {
        issues.push({
          path: `roles[${i}].personId`,
          message: `${label}: unknown personId "${String(pos.personId)}".`,
        });
      }
    });
  }

  // ageGroups
  const ageGroupIds = new Set<string>();
  const ageGroupLabels = new Set<string>();
  if (!Array.isArray(raw.ageGroups)) {
    issues.push({ path: 'ageGroups', message: 'Must be an array.' });
  } else {
    for (const id of checkUniqueIds(raw.ageGroups, 'ageGroups', issues)) {
      ageGroupIds.add(id);
    }
    raw.ageGroups.forEach((ag, i) => {
      if (!isRecord(ag)) return;
      const label = isNonEmptyString(ag.label) ? `Age Group "${ag.label}"` : `Age Group #${i + 1}`;
      if (!isNonEmptyString(ag.label)) {
        issues.push({ path: `ageGroups[${i}].label`, message: `${label}: label is required.` });
      } else {
        const key = ag.label.trim().toLowerCase();
        if (ageGroupLabels.has(key)) {
          issues.push({
            path: `ageGroups[${i}].label`,
            message: `${label}: duplicate age group label.`,
          });
        } else {
          ageGroupLabels.add(key);
        }
      }
      if (!isFiniteNumber(ag.priority)) {
        issues.push({
          path: `ageGroups[${i}].priority`,
          message: `${label}: priority must be a finite number.`,
        });
      }
    });
  }

  // sites
  const siteIds = new Set<string>();
  const siteNames = new Set<string>();
  if (!Array.isArray(raw.sites)) {
    issues.push({ path: 'sites', message: 'Must be an array.' });
  } else {
    for (const id of checkUniqueIds(raw.sites, 'sites', issues)) {
      siteIds.add(id);
    }
    raw.sites.forEach((site, i) => {
      if (!isRecord(site)) return;
      if (!isNonEmptyString(site.name)) {
        issues.push({ path: `sites[${i}].name`, message: 'Must be a non-empty string.' });
      } else {
        const key = site.name.trim().toLowerCase();
        if (siteNames.has(key)) {
          issues.push({
            path: `sites[${i}].name`,
            message: `Site "${site.name}": duplicate site name.`,
          });
        } else {
          siteNames.add(key);
        }
      }
      if (site.description !== undefined && typeof site.description !== 'string') {
        issues.push({
          path: `sites[${i}].description`,
          message: 'Must be a string.',
        });
      }
      if (site.keyOfficials !== undefined) {
        if (!Array.isArray(site.keyOfficials)) {
          issues.push({
            path: `sites[${i}].keyOfficials`,
            message: 'Must be an array.',
          });
        } else {
          site.keyOfficials.forEach((official, j) => {
            if (!isRecord(official) || !isNonEmptyString(official.role)) {
              issues.push({
                path: `sites[${i}].keyOfficials[${j}].role`,
                message: 'Must be a non-empty string.',
              });
            }
          });
        }
      }
    });
  }

  // eventCategories
  const categoryIds = new Set<string>();
  const categoryNames = new Set<string>();
  if (!Array.isArray(raw.eventCategories)) {
    issues.push({ path: 'eventCategories', message: 'Must be an array.' });
  } else {
    for (const id of checkUniqueIds(raw.eventCategories, 'eventCategories', issues)) {
      categoryIds.add(id);
    }
    raw.eventCategories.forEach((cat, i) => {
      if (!isRecord(cat)) return;
      if (!isNonEmptyString(cat.name)) {
        issues.push({ path: `eventCategories[${i}].name`, message: 'Must be a non-empty string.' });
      } else {
        const key = cat.name.trim().toLowerCase();
        if (categoryNames.has(key)) {
          issues.push({
            path: `eventCategories[${i}].name`,
            message: `Event Category "${cat.name}": duplicate category name.`,
          });
        } else {
          categoryNames.add(key);
        }
      }
      if (!isNonEmptyString(cat.abbreviation)) {
        issues.push({
          path: `eventCategories[${i}].abbreviation`,
          message: 'Must be a non-empty string.',
        });
      }
      if (!isFiniteNumber(cat.priority)) {
        issues.push({
          path: `eventCategories[${i}].priority`,
          message: 'Must be a finite number.',
        });
      }
      if (
        cat.agePriorityDirection !== undefined &&
        cat.agePriorityDirection !== 'normal' &&
        cat.agePriorityDirection !== 'reverse'
      ) {
        issues.push({
          path: `eventCategories[${i}].agePriorityDirection`,
          message: 'Must be "normal" or "reverse".',
        });
      }
      if (!Array.isArray(cat.siteIds)) {
        issues.push({
          path: `eventCategories[${i}].siteIds`,
          message: 'Must be an array of site IDs.',
        });
      } else {
        cat.siteIds.forEach((sid, j) => {
          if (typeof sid !== 'string' || !siteIds.has(sid)) {
            issues.push({
              path: `eventCategories[${i}].siteIds[${j}]`,
              message: `Unknown siteId "${String(sid)}".`,
            });
          }
        });
      }
    });
  }

  // events
  const eventIds = new Set<string>();
  const eventPairKeys = new Map<string, number>();
  if (!Array.isArray(raw.events)) {
    issues.push({ path: 'events', message: 'Must be an array.' });
  } else {
    for (const id of checkUniqueIds(raw.events, 'events', issues)) {
      eventIds.add(id);
    }
    raw.events.forEach((ev, i) => {
      if (!isRecord(ev)) return;
      if (!isNonEmptyString(ev.eventCategoryId) || !categoryIds.has(ev.eventCategoryId)) {
        issues.push({
          path: `events[${i}].eventCategoryId`,
          message: `Unknown eventCategoryId "${String(ev.eventCategoryId)}".`,
        });
      }
      if (!isNonEmptyString(ev.ageGroupId) || !ageGroupIds.has(ev.ageGroupId)) {
        issues.push({
          path: `events[${i}].ageGroupId`,
          message: `Unknown ageGroupId "${String(ev.ageGroupId)}".`,
        });
      }
      if (
        isNonEmptyString(ev.eventCategoryId) &&
        isNonEmptyString(ev.ageGroupId) &&
        categoryIds.has(ev.eventCategoryId) &&
        ageGroupIds.has(ev.ageGroupId)
      ) {
        const pairKey = `${ev.ageGroupId}::${ev.eventCategoryId}`;
        if (eventPairKeys.has(pairKey)) {
          issues.push({
            path: `events[${i}].eventCategoryId`,
            message: 'Duplicate event: this age group and category combination already exists.',
          });
        } else {
          eventPairKeys.set(pairKey, i);
        }
      }
      if (!isFiniteNumber(ev.estimatedMinutes) || ev.estimatedMinutes <= 0) {
        issues.push({
          path: `events[${i}].estimatedMinutes`,
          message: 'Must be a positive number.',
        });
      }
      if (ev.isEndurance !== undefined && typeof ev.isEndurance !== 'boolean') {
        issues.push({
          path: `events[${i}].isEndurance`,
          message: 'Must be a boolean.',
        });
      }
      if (ev.siteIds !== undefined) {
        if (!Array.isArray(ev.siteIds)) {
          issues.push({
            path: `events[${i}].siteIds`,
            message: 'Must be an array of site IDs.',
          });
        } else {
          const parentCat = Array.isArray(raw.eventCategories)
            ? raw.eventCategories.find((c) => isRecord(c) && c.id === ev.eventCategoryId)
            : undefined;
          const catSiteIds =
            parentCat && isRecord(parentCat) && Array.isArray(parentCat.siteIds)
              ? (parentCat.siteIds as string[])
              : [];
          ev.siteIds.forEach((sid, j) => {
            if (typeof sid !== 'string' || !siteIds.has(sid)) {
              issues.push({
                path: `events[${i}].siteIds[${j}]`,
                message: `Unknown siteId "${String(sid)}".`,
              });
            } else if (catSiteIds.length > 0 && !catSiteIds.includes(sid)) {
              const siteObj = Array.isArray(raw.sites)
                ? raw.sites.find((s) => isRecord(s) && s.id === sid)
                : undefined;
              const siteLabel =
                siteObj && isRecord(siteObj) && isNonEmptyString(siteObj.name) ? siteObj.name : sid;
              const agObj = Array.isArray(raw.ageGroups)
                ? raw.ageGroups.find((g) => isRecord(g) && g.id === ev.ageGroupId)
                : undefined;
              const agLabel =
                agObj && isRecord(agObj) && isNonEmptyString(agObj.label)
                  ? agObj.label
                  : String(ev.ageGroupId);
              const catLabel =
                parentCat && isRecord(parentCat) && isNonEmptyString(parentCat.name)
                  ? parentCat.name
                  : String(ev.eventCategoryId);
              issues.push({
                path: `events[${i}].siteIds[${j}]`,
                message: `Event "${agLabel} — ${catLabel}": site "${siteLabel}" is not a potential site for category "${catLabel}".`,
              });
            }
          });
        }
      }
    });
  }

  // programmes
  const programmeNames = new Set<string>();
  if (!Array.isArray(raw.programmes)) {
    issues.push({ path: 'programmes', message: 'Must be an array.' });
  } else {
    checkUniqueIds(raw.programmes, 'programmes', issues);
    raw.programmes.forEach((prog, i) => {
      if (!isRecord(prog)) return;
      if (!isNonEmptyString(prog.name)) {
        issues.push({ path: `programmes[${i}].name`, message: 'Must be a non-empty string.' });
      } else {
        const key = prog.name.trim().toLowerCase();
        if (programmeNames.has(key)) {
          issues.push({
            path: `programmes[${i}].name`,
            message: `Programme "${prog.name}": duplicate programme name.`,
          });
        } else {
          programmeNames.add(key);
        }
      }
      if (!Array.isArray(prog.eventIds)) {
        issues.push({
          path: `programmes[${i}].eventIds`,
          message: 'Must be an array of event IDs.',
        });
      } else {
        prog.eventIds.forEach((evId, j) => {
          if (typeof evId !== 'string' || !eventIds.has(evId)) {
            issues.push({
              path: `programmes[${i}].eventIds[${j}]`,
              message: `Unknown eventId "${String(evId)}".`,
            });
          }
        });
      }
    });
  }

  // schedulingRules
  if (!isRecord(raw.schedulingRules)) {
    issues.push({ path: 'schedulingRules', message: 'Must be an object.' });
  } else {
    const r = raw.schedulingRules;
    if (!isFiniteNumber(r.firstToSecondCallSeconds) || r.firstToSecondCallSeconds <= 0) {
      issues.push({
        path: 'schedulingRules.firstToSecondCallSeconds',
        message: 'Must be a positive number.',
      });
    }
    if (!isFiniteNumber(r.defaultEnduranceCooldownMinutes) || r.defaultEnduranceCooldownMinutes < 0) {
      issues.push({
        path: 'schedulingRules.defaultEnduranceCooldownMinutes',
        message: 'Must be a non-negative number.',
      });
    }
    if (!isFiniteNumber(r.agePriorityWeight)) {
      issues.push({
        path: 'schedulingRules.agePriorityWeight',
        message: 'Must be a finite number.',
      });
    }
    if (!isFiniteNumber(r.durationWeight)) {
      issues.push({
        path: 'schedulingRules.durationWeight',
        message: 'Must be a finite number.',
      });
    }
    if (r.sequencingHints !== undefined) {
      if (!Array.isArray(r.sequencingHints)) {
        issues.push({
          path: 'schedulingRules.sequencingHints',
          message: 'Must be an array.',
        });
      } else {
        r.sequencingHints.forEach((hint, i) => {
          if (!isRecord(hint)) return;
          if (hint.siteId !== undefined && (typeof hint.siteId !== 'string' || !siteIds.has(hint.siteId))) {
            issues.push({
              path: `schedulingRules.sequencingHints[${i}].siteId`,
              message: `Unknown siteId "${String(hint.siteId)}".`,
            });
          }
          if (hint.order !== 'youngest_to_oldest' && hint.order !== 'oldest_to_youngest') {
            issues.push({
              path: `schedulingRules.sequencingHints[${i}].order`,
              message: 'Must be "youngest_to_oldest" or "oldest_to_youngest".',
            });
          }
        });
      }
    }
  }

  if (issues.length > 0) {
    return { valid: false, issues };
  }

  return {
    valid: true,
    config: raw as unknown as ClubConfig,
    issues: [],
  };
}

export function validateClubConfigJson(jsonText: string): ValidationResult {
  try {
    const parsed: unknown = JSON.parse(jsonText);
    return validateClubConfig(parsed);
  } catch (err) {
    return {
      valid: false,
      issues: [
        {
          path: '$',
          message: err instanceof Error ? `Invalid JSON: ${err.message}` : 'Invalid JSON.',
        },
      ],
    };
  }
}
