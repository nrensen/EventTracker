# EventTracker (`Tracker`) — Design Document

> **Status:** Draft v0.9 (club-agnostic, config-driven architecture)  
> **Formal Name:** `EventTracker` *(customarily shortened to **`Tracker`** at the announcer's desk)*  
> **Initial Target Use Case:** Little Athletics clubs (generic, club-agnostic engine; EHLAC will be the first config file)  
> **Dedication:** *Built in honour of Gemma*

---

## 1. Purpose & Problem Statement

Running a Little Athletics meet involves continuous, real-time scheduling across multiple age groups, events, and shared venue resources (e.g., long jump pits, throwing circles, short track, long track).

Currently, EHLAC rotates through **3 programmes** and relies on an experienced meet runner ("Gemma") tracking state on butcher's paper:
- Active cells marked with event abbreviations (e.g., `SH`, `V`).
- Single diagonal stroke for **1st call** (marshalling).
- Opposite diagonal (`X`) for **2nd call** (sent to site).
- Scribble through cell for **complete**.

Even with years of experience, cognitive load is high—second calls can be missed, and sites can sit idle between events. As we prepare for the **post-Gemma era**, we need a durable, approachable system that preserves resilience while offloading timers, tracking, and scheduling heuristics.

---

## 2. Core Design Philosophy

1. **Hybrid resilience:** A **laminated A3 programme sheet** (wet-erase markers: orange highlight = 1st call, `/` = 2nd call / active, `X` = complete) remains a rock-solid backup and primary fallback. It is immune to power loss, glare, and software issues.
2. **Touch-first grid UI (first-class):** The app's primary interface mirrors the full A3 programme grid with large, tap-friendly cells—so it works seamlessly on a flat 20"–22" USB touchscreen right under the announcer's hand, on a tablet, or on a laptop operated by an assistant.
3. **Decision support, not autopilot:** The web app acts as a calm, scannable assistant at the announcer's table—suggesting options and tracking timers without locking the announcer out of manual overrides.
4. **Offline-first & zero backend:** No server, no database, no accounts. All state persists in `localStorage` so an accidental refresh never loses the meet.
5. **Dual delivery:**
   - **Hosted SPA** via GitHub Pages (bookmarkable, fast to open).
   - **Single-file offline HTML artifact** (`vite-plugin-singlefile`) downloadable for USB sticks or laptops with no internet.
6. **Agent-friendly maintainability:** Strong TypeScript domain types, pure scheduling logic, and automated unit tests (`Vitest`) so future club volunteers can evolve the repo safely via AI coding agents.

---

## 3. Architecture & Tech Stack

| Layer | Choice | Rationale |
| :--- | :--- | :--- |
| **UI Framework** | **React** (functional / immutable) | Clean functional model; strongest AI agent compatibility and ecosystem zero-friction. |
| **Language** | **TypeScript** (strict mode) | Models scheduling domain cleanly; gives agents an objective compile-time check (`tsc --noEmit`). |
| **Build Tool** | **Vite** + `vite-plugin-singlefile` | Fast dev experience; emits a standalone offline `dist/index.html` alongside GitHub Pages hosting. |
| **Testing** | **Vitest** | Unit-tests the pure constraint & scoring engine independently of React UI. |
| **Hosting** | **GitHub + GitHub Pages** | Durable long-term source repository + automated CI build/deploy. |

---

## 4. Scope

### 4.1 MVP (Phase 1 — Event Day Runner)
- **Programme selector:** Choose Programme 1, 2, or 3 (data-driven config).
- **1st Call (Marshalling) panel:**
  - Shows all events currently at 1st call.
  - Countdown timer (configurable, default e.g. 2 min) with visual escalation (amber → red) and optional audio ping when 2nd call is due.
  - One-click promotion to **Active (At Site)** (or cancel back to pending).
- **Active (At Site) panel:**
  - Shows elapsed time at site so the announcer notices slow/stalled field events or finished track races.
  - One-click mark **Complete** (releases the venue site/resource).
- **Suggested Next Events panel:**
  - Ranks 3–5 valid next events using hard constraints + soft scoring, with a brief human-readable reason for each suggestion.
  - One-click issue **1st Call**.
- **Manual override / Grid view:** Ability to pick any pending event directly when the announcer deviates from suggestions.
- **Undo / Reset:** Safe undo for accidental clicks; confirm-protected reset for a new meet.
- **In-app Config Editor page:**
  - View and edit the active club JSON configuration directly in the browser.
  - Live schema validation with clear, inline error messages before applying changes.
  - Import/export `.json` config files so clubs can share, back up, or version-control their setup.
  - Persists edits to `localStorage` with a reset-to-default option.

### 4.2 Planned Extensions (Future Phases)
- **Printable A3 Programme Sheets (`@media print`):** Generate the exact laminated sheets from the same programme data so paper and app never drift out of sync.
- **Club Records Reference / Announcer Prompts:** Surface records from the config dataset when an event goes active (so the announcer can call out *"Current U9F 100m record is..."*).
- **Volunteer Quick-Reference / Technical Notes:** Show optional technical rules, mat sizes, implement weights, starting heights, and key officials on event cards to help inexperienced volunteers.
- **Key Positions Directory (with Photos):** Quick-reference panel at the announcer's desk showing club positions (President, Treasurer, Registrar, etc.) with optional photos and what questions they field—so the announcer can quickly pull up a face and say *"go and speak to this person."*
- **Combined-Age Display Grouping:** Higher-level UI/display feature to visually combine individual age groups on the programme grid when a club runs them together (keeping underlying `ageGroups` and records strictly individual).
- **Meet Mode (Morning vs. Twilight):** Adjust age-priority weighting dynamically as twilight approaches.

### 4.3 Interface Modes (Default: Full Grid)

The **Full Grid** is the primary, default view so an announcer can look between the screen and the laminated A3 sheet effortlessly without jarring layout shifts.

1. **Full Grid Mode (Default)**
   - Emulates the laminated A3 programme sheet and occupies almost the entire screen.
   - Fully capable of running the meet standalone (without the paper sheet).
   - Compact edge toolbar (top, bottom, or side) with large touch-friendly buttons to:
     - Switch modes / open Config Editor or Key Positions directory.
     - Highlight specific cell states (`first_call`, `active`, `suggested first calls`).
     - Optionally display a **temporary scannable overlay list** for the highlighted group (useful because lists are faster to scan than hunting for highlights across a large grid).
     - Toggle **Auto-condense** on/off (default **off**): when enabled, rows or columns with no remaining events to run are automatically hidden so the grid shrinks as the meet progresses, helping the runner focus. Kept optional because hiding rows/columns would be jarring when comparing directly against the laminated A3 sheet.

2. **List Mode** *(persistent companion view; evaluate necessity against Grid overlays during prototyping)*
   - Displays `1st Call (Marshalling)`, `Active (At Site)`, and `Suggested Next Events` as persistent side-by-side lists rather than temporary overlays/highlights.
   - Best suited when the app acts purely as **decision support** alongside the laminated A3 sheet as the physical source of truth.

3. **Config Mode**
   - Dedicated view for defining and maintaining the club configuration (JSON editor with live schema validation, import/export `.json`, club directory switching, and reset-to-default).
   - Intentionally separated from meet-day views so accidental edits cannot happen while running an event.

---

## 5. Club-Agnostic Configuration Schema (JSON)

`EventTracker` is strictly **club-agnostic and config-driven**. No club names, age groups, venues, or programmes are hardcoded in the application engine.

### 5.1 Multi-Club Config Directories & Storage Strategy

Each club lives in its own config directory so a single installation can switch cleanly between clubs:

```text
clubs/
  <club-slug>/
    config.json        # Validated ClubConfig document
    logo.png           # Optional club logo image (e.g., .png / .svg) — file, not inline JSON
    photos/            # Optional photos for keyPositions (referenced by filename)
      president.jpg
      ...
```

Because browsers restrict silent filesystem access—even under `file://`—`EventTracker` adapts its persistence strategy by runtime context:
- **Hosted (`http://` / `https://`, e.g., GitHub Pages):** Loads clubs from the site URL, stores the `selectedClubId` and edits in `localStorage`, and uses **Export JSON** to save changes back to the repo.
- **Local (`file://`, offline / USB stick):** Uses the **File System Access API** (`showDirectoryPicker()`, Chrome/Edge) via an explicit **"Open Club Folder"** button. Once a club folder is selected, `config.json`, `logo.*`, and `photos/*` are read directly from disk, and **Save Config** writes straight back to `config.json`.
- **Fallback (browsers without File System Access API):** Uses `localStorage` + **Import / Export JSON**.

### 5.2 Top-Level `ClubConfig` Shape

```jsonc
{
  "schemaVersion": 2,
  "club": { ... },
  "keyPositions": [ ... ],
  "ageGroups": [ ... ],
  "sites": [ ... ],
  "eventCategories": [ ... ],
  "events": [ ... ],
  "programmes": [ ... ],
  "schedulingRules": { ... }
}
```

### 5.3 Section Breakdown

1. **`club` — Club Details**
   - `name` (`string`): Full club name.
   - `shortCode` (`string`): Short identifier (e.g., 3–6 chars) for headers and exported files.
   - `dedication` (`string`, optional): Optional tribute line shown in the footer/about modal.
   - `theme` (`object`, optional): Club accent colours (e.g., `primary`, `secondary`).
   - *(Club logo is loaded from a standalone logo file in the club's config directory rather than inline JSON.)*

2. **`keyPositions` — Key Club Positions (Announcer Quick Reference)**
   - Flexible array of whatever positions a club has (e.g., President, Treasurer, Registrar, Arena Manager, Child Safety Officer):
     - `id` (`string`): Unique identifier.
     - `title` (`string`): Role/position title (e.g., `"President"`).
     - `name` (`string`): Current holder's name.
     - `photoFile` (`string`, optional): Relative filename inside the club directory's `photos/` folder so the announcer can quickly show parents/athletes who to speak to.
     - `responsibilities` (`string[]`, optional): Quick tags for the questions they field (e.g., `["registrations", "uniforms"]`).
     - `notes` (`string`, optional): Extra context (e.g., where they are usually located during meets).

3. **`ageGroups` — Individual Age Groups**
   - Strictly individual age groups (no `combinedFrom` in the data model) so records and technical notes attach cleanly to a specific age group. Combined-age scheduling/display is handled as a higher-level display feature.
     - `id` (`string`): Unique identifier (e.g., `"u7m"`, `"u7f"`, `"u15f"`).
     - `label` (`string`): Display label on the grid (e.g., `"U7M"`, `"U15F"`).
     - `sortOrder` (`number`): Display order in the programme grid.
     - `priority` (`number`): Scheduling priority rank (lower = higher priority, e.g., younger athletes).

4. **`sites` — Venue Sites / Resources**
   - Array of physical venue areas (MVP assumes **capacity of 1 event per site**; no `parentSiteId` or `concurrentCapacity` until a concrete use case requires them):
     - `id` (`string`): Unique site ID (e.g., `"lj_pit_1"`, `"discus_cage"`, `"short_track"`).
     - `name` (`string`): Human-readable name.
     - `type` (`string`): Category (e.g., `"track"`, `"long_jump"`, `"triple_jump"`, `"high_jump"`, `"shot"`, `"discus"`, `"javelin"`, `"other"`).
     - `attributes` (`string[]` or `Record<string, string | number | boolean>`, optional): Arbitrary site attributes (e.g., `["caged"]`, `["cageless"]`, `["dual_pit"]`, or `{ "caged": true }`) that scheduling rules can evaluate.

5. **`eventCategories` — Event Categories**
   - Separate from individual `events` so related events (e.g., all age groups' Discus events) group together cleanly for grid columns/rows and shared metadata:
     - `id` (`string`): Unique category ID (e.g., `"discus"`, `"shot_put"`, `"100m"`, `"long_jump"`).
     - `name` (`string`): Display name (e.g., `"Discus"`).
     - `abbreviation` (`string`): Compact code for grid cells (e.g., `"D"`, `"SP"`, `"100"`, `"LJ"`).
     - `discipline` (`"track" | "field" | "hurdles" | "endurance"`).
     - `requiredSiteType` (`string`): Matches `sites[].type`.
     - `keyOfficials` (`object[]`, optional): Key officials associated with this event category, each with `{ role, personName?, notes? }` (e.g., `notes: "Unavailable before 11:00"` or `"Not for U12 or below"`).

6. **`events` — Age-Specific Events**
   - Each event is linked to **both** an `eventCategoryId` and an `ageGroupId`. This makes each event the natural home for exact age-specific technical notes and club records (avoiding multi-age blocks of text like *"U7–U8 use X, U9 uses Y"*):
     - `id` (`string`): Unique event ID (e.g., `"u11m_discus"`).
     - `eventCategoryId` (`string`): Reference to `eventCategories[].id`.
     - `ageGroupId` (`string`): Reference to `ageGroups[].id`.
     - `estimatedMinutes` (`number`): Typical duration for scheduling and stall alerts.
     - `isEndurance` (`boolean`): Flags events subject to endurance cooldown rules.
     - `cooldownMinutes` (`number`, optional): Event-specific override for recovery time after completion.
     - `requiredSiteAttributes` (`string[]` or rule expression, optional): Site attributes required for this specific event (e.g., older discus requiring `caged`).
     - `record` (`object`, optional): Club record for this exact event/age group (e.g., `{ holder, mark, year }`).
     - `technicalNotes` (`string`, optional): Concise, age-specific quick reference for inexperienced volunteers (e.g., exact implement weight, mat size, board distance, starting height).

7. **`programmes` — Rotating Programmes**
   - Array of programme definitions (e.g., Programme 1, 2, 3). Because `events` already link `eventCategoryId` and `ageGroupId`, a programme simply references the list of events it includes:
     - `id` (`string`): Unique programme ID.
     - `name` (`string`): Display name (e.g., `"Programme 1"`).
     - `eventIds` (`string[]`): References to `events[].id` included in this programme.

8. **`schedulingRules` — Scheduling Rules**
   - `firstToSecondCallSeconds` (`number`): Default marshalling countdown (e.g., `90` or `120`).
   - `secondCallEscalationSeconds` (`number`, optional): Threshold before visual escalation shifts amber → red.
   - `defaultEnduranceCooldownMinutes` (`number`): Minimum rest between endurance events for the same age group.
   - `agePriorityWeight` (`number`): Weighting applied to `ageGroups[].priorityOrder` (adjustable for Morning vs. Twilight meet modes).
   - `durationWeight` (`number`): Weighting favouring long-duration / bottleneck field events early.
   - `sequencingHints` (`object[]`, optional): Ordered hints (e.g., `{ discipline: "hurdles", siteId: "short_track", order: "youngest_to_oldest" }`).

---

## 6. Data Categories & Runtime Domain Model

To keep persistence, testing, and the scheduling engine clean, `EventTracker` separates data into **three distinct categories**:

| Category | Lifespan | Examples | Storage |
| :--- | :--- | :--- | :--- |
| **Config** | Changes rarely | Club details, key positions, age groups, sites, event categories, events, programmes, scheduling rules | `clubs/<slug>/config.json` (+ `localStorage` edits) |
| **Dynamic** | Single active meet | Which events are `pending` / `first_call` / `active` / `complete`, assigned sites, timestamps, undo stack | `localStorage` (cleared/reset between meets) |
| **Historical** | Across multiple meets | Past actual run times per event (e.g., last few meets) to improve duration estimates and scheduling | `localStorage` (optional export/import later) |

### 6.1 Runtime Domain Model (Pure Engine)

- **`ScheduledEvent`** — Dynamic runtime instance of an event from the active programme:
  - `id`: Unique slot ID.
  - `eventId`: Reference to `events[].id` (which carries `eventCategoryId` and `ageGroupId`).
  - `status`: `'pending' | 'first_call' | 'active' | 'complete'`
    - *(Terminology note: `first_call` = gather in marshalling area; `active` / 2nd call = move off to site. Kept as `first_call` to match authentic announcer terminology; clubs preferring "marshal" can customise display labels in the future.)*
  - `assignedSiteId?: string` (selected from compatible sites matching the category's `requiredSiteType` and the event's `requiredSiteAttributes`).
  - `firstCallAt?: number`
  - `activatedAt?: number`
  - `completedAt?: number`
- **Historical Duration Tracking:**
  - On event completion, the app can record `actualMinutes = (completedAt - activatedAt) / 60000` into Historical storage.
  - Future meets can use rolling historical averages alongside `events[].estimatedMinutes` to predict how long an event will run.
- **The Marshalling Overlap (Lookahead) Problem:**
  - Ideally, 1st call is issued *while* the target site is still finishing its current event so 2nd call can happen immediately when the site clears—minimising idle downtime.
  - However, calling kids to the marshalling area too early leaves them waiting in the sun getting fidgety.
  - **MVP approach (stable suggestions):** Rather than requiring a manual `"wrapping up"` flag on active events, the scheduler keeps next-event suggestions **stable**. As soon as an event is locked in for `first_call` on a site, the next candidate event(s) for that site are already identified to support pre-marshalling. (A manual `"wrapping up"` / `"measuring"` signal is deferred out of MVP unless real-world use shows it's needed.)
- **`SchedulingRule`** — Pure functions split into:
  - **Hard constraints** (filter out invalid candidates):
    - Already `first_call`, `active`, or `complete`.
    - Age group already busy in another `first_call` or `active` event.
    - For **2nd call / `active`**: target `Site` must be free (1 event per site; matching `requiredSiteType` and `requiredSiteAttributes`). For **pre-marshalling / `first_call`**, the next candidate for a site can be selected even while that site is currently occupied.
  - **Soft scoring** (rank valid candidates):
    - Age priority (weighted by `agePriorityWeight`).
    - Long-duration / bottleneck field events favoured early (`durationWeight`).
    - Endurance recovery cooldown (avoid back-to-back endurance events within `defaultEnduranceCooldownMinutes`).
    - Optional `sequencingHints` (e.g., short-track hurdles youngest → oldest; long-track hurdles oldest → youngest).

---

## 7. Open Questions (To Resolve Next)

1. **Project Name:** ~~Confirm `EventDay`~~ **Decided:** **`EventTracker`** (*`Tracker`* in day-to-day use). Ruled out `FirstCall` (announcer phrase collision), `Grid` (collides with laminated grid), `Meet*` (homophone with BBQ/meat raffle), and `EventDay` (risks shortening to "Ed").
2. **Initial Sample Config vs. First Club Config:** Should we ship a generic/synthetic sample JSON config in the repo for development & tests, and author the real club config (e.g., EHLAC) separately?
3. **Rule Calibration Defaults:**
   - Default 1st → 2nd call timer duration (e.g., `90`s vs `120`s)?
   - Default endurance cooldown (e.g., `15`–`20` min)?
4. **Records Import Format:** Should the Config Editor support importing club records from CSV in addition to editing JSON directly?
