# UI overhaul plan (from mockup)

Mockup: `docs/mockups/ui-overhaul-review.png` (the activity page in **Review** mode).
Branch: `feature/ui-overhaul`, branched off `feature/route-nutrition-planning` (it builds on the nutrition
section, timeline and carrying cards, which aren't on `master`).
Read with: `docs/nutrition-pipeline-plan.md` (data model, roadmap phases, logging model).
Status: reviewed 2026-12-17. Nothing is built yet, and open questions below need answers first.

## Layout in the mockup

- **Top nav:** Activities · Plans · Nutrition library · account menu ("Coach").
- **Header:** title, distance · duration · **elevation gain**, a **Review / Plan** toggle, and a "…" menu.
- **Left column:** topo map (legend, mile-labelled markers, an aid station popup grouping refill + intake,
  zoom/locate, scale bar). Under it, the elevation profile with event icons and a highlighted band for the
  selected aid station. Then two panels: **Planned vs. actual intake** (table) and
  **Carrying inventory (on course)**.
- **Right column:** **Fueling review**: per-hour Carbs / Water / Sodium / Energy cards, each with Planned vs
  Actual. Then an **Intake vs. planned (per hour)** bar chart as % of plan, then the **Event timeline**
  (clock times, Start/Finish rows, aid stations grouped, notes, an "All events" filter, and a selected-row
  highlight).
- **Light theme**, with green as the brand colour.

## Mapping to what exists

| Mockup piece | Exists today | Work needed |
|---|---|---|
| Top nav | `src/app/layout.tsx` has links to /workouts, /plans, /nutrition | Restyle; rename to "Activities" and "Nutrition library". Account menu is a placeholder (no auth exists). |
| Header stats | Distance and duration in `WorkoutDetailView` | **Elevation gain**: compute from GPX `ele` (smoothed, to avoid GPS noise inflating it). |
| Review / Plan toggle | none | Depends on question 1. |
| Map | `RouteMap.tsx` (Leaflet, OSM tiles, markers, popups, hover/pin sync) | Topo tiles (e.g. OpenTopoMap; check its usage policy), legend, mile labels on markers, one popup per aid station grouping its events, scale and locate controls. |
| Elevation profile | `ElevationProfile.tsx` (markers, hover/pin) | Icons above the line, ticks at event miles, highlight band for the selected aid station. |
| Fueling review cards | `FuelingSummary.tsx` (totals, per hour, per mile) | Per-hour as the headline. **Planned** values: run `computeFuelingSummary` on the linked plan. Rename calories to "Energy". |
| Intake vs planned chart | none (the cumulative `FuelingTimeline` chart is not in the mockup) | New % of plan bar chart. Question 3 decides the cumulative chart's fate. |
| Event timeline | `NutritionTimeline.tsx` (route order, icons, sources) | **Clock times** (route start from GPX timestamps); synthetic **Start/Finish** rows; **aid station grouping** (entries and fills at or near an aid station collapse into one row: "Refill +750 ml water · Intake 40 g carbs"); drink rows show what was in it ("~500 ml water + 300 mg sodium", from the flask's mix); **Note** events; a filter; row selection drives the map/elevation highlight (`WorkoutHoverContext`). |
| Planned vs actual table | `PlanDiff.tsx` + `planDiff.ts` | Add a mile column, an event icon, and amounts as **nutrients** ("25 g carbs") instead of item names; group aid stations; new **Late / Early** status with a time delta ("+6 min") when matched beyond a threshold. |
| Carrying inventory | `CarryingStrip.tsx` (per-container cards) | New **aggregated by item** view: "Gels (25 g): Start 6 → Finish 1". Per-container cards stay for editing (question 1). |

## New data or model needs

1. **Elevation gain**: derived, no schema change.
2. **Clock times for plans**: plans have no GPS timestamps. Either show elapsed time on plans, or add an
   optional planned start time (`Workout.plannedStartAt`). Question 5.
3. **Aid station grouping**: derived, by matching events within a distance tolerance of an `AidStation`. This
   gets much better with phase 3 (aid station as a source, staged drop bags, transfers).
4. **Notes as timeline events**: a standalone, time-stamped note (not tied to an item). This needs a new model
   (e.g. `WorkoutNote { workoutId, timeOffsetSec, distanceOffsetM, text }`). Question 6.
5. **Late / Early status**: add the time delta to `planDiff.ts` matching, with a threshold (e.g. ±5 min).
6. **Planned per-hour rates**: derived from the linked plan, no schema change.

## Suggested build order (each step shippable)

1. **Shell:** nav, header with elevation gain, two-column layout, theme. Existing components move into place.
   **Done 2026-12-17.** Review / Log & edit toggle in `?mode=edit` (Review is the default and read-only). Elevation
   gain: 100 m distance-window average + 3 m hysteresis (`lib/elevation.ts`). Plans keep the editable layout with no
   toggle, and their fueling cards lead with totals (no duration). The nav is a plain "NextAid" wordmark: the
   mockup's mountain mark resembles the AllTrails logo, so it isn't used. (Replaced 2026-12-17 by the user's own drop logo; see `brand/README.md`.) Not built: account menu, "Save this run as
   a plan", "copy events from a linked plan".
   **Logging form (done 2026-12-17):** one event-first form (`NutritionEntryForm`): pick a spot (map/profile click, mile,
   elapsed time, or Start / aid station / Finish), then Ate / Drank / Refilled. Bottles have a one-tap "Finished it";
   "Refilled" repeats the whole last mix (several fills at one stop count as one refill). Items are matched to a vest
   quietly (`lib/inventory.ts`) or noted as unplanned; no `confirm()` prompts. Every save has Undo. While logging,
   clicking another spot moves the pin. Container ledgers now sort by distance, then time (`sortLedger`).
   **Suggested refills (done 2026-12-17):** when a drink is only possible with a refill (finished early but drunk from
   later, or drunk from while empty), the form suggests it and saves both together (`suggestRefills`). Spot: aid station,
   else the longest GPS stop of 90 s+, else right after the last drink; the user can change it.
   **Layout:** Planned vs. actual sits right under the per-hour cards; Carrying is a full-width row in both modes.
   Not built: typing a time of day, Note events.
2. **Event timeline v2:** clock times, Start/Finish, drink contents, aid station grouping, selection synced with
   the map and elevation profile.
   **Done 2026-12-17** (`lib/timeline.ts`, `NutritionTimeline`): time of day (elapsed time on plans or when there's no
   start time), Start/Finish, mid-route refills as rows that move or delete as one unit (`PUT /api/container-events`),
   "Finished" bottles, nutrients per drink, events within 0.1 mi of an aid station grouped under it with stop length.
   Clicking a row pins its spot on the map and profile. Not built: collapsing groups, the "All events" filter.
3. **Fueling review:** planned vs actual per-hour cards and the % of plan bar chart.
   **Done 2026-12-17:** each card shows the plan's rate (plan total over the run's actual time) and a % of plan bar, which
   replaces the separate bar chart.
4. **Map and elevation polish:** topo tiles, legend, mile labels, grouped aid station popups, highlight band.
   **Done 2026-12-17:** topo/streets switch, legend, mile labels, start/finish, scale, one marker per stop with a combined
   popup. Not built: highlight band. OpenTopoMap is a volunteer service; pick a tile provider before going online.
5. **Planned vs actual v2:** nutrient amounts, mile column, Late/Early.
   **Done 2026-12-17:** Late/Early beyond 5 min of when the planned mile was passed (half a mile without timing), carbs
   vs. plan per row with a total, and closest-pair matching.
6. **Carrying inventory summary:** start → finish by item.
7. **Notes.** **Done 2026-12-17:** a Note button in the log form (activities and plans), stored as `WorkoutNote` at a spot
   on the route and shown in the timeline, grouped under aid stations. Not shown as map pins.

**Lists (done 2026-12-17, slotted in after step 1):** Activities is a table with a route outline per run, gain, carbs/hr
(water/hr for drink-only runs), linked plan, and All / With plan / Not logged filters. Plans are cards with an
elevation profile, aid stations as bands, and a shortfall / "fueling not started" status. New columns on `Workout`:
`previewRoute`, `previewElevation`, `elevationGainM` (computed at upload, backfilled on first list load) and
`plannedStartAt` (the race start, set on the plan header; future dates show under Upcoming with a countdown).
Question 5 is partly answered by this: plans have an optional start time, and planned clock times can use it in step 2.
Not built from the list mockups: "Plan off by −19 g/hr" (needs planned rates, step 3) and the Upload GPX modal.

## Open questions for the user

1. **Where do logging and editing live?** The mockup is read-only. Proposal: **Review** = this read view;
   **Plan** (or an "Edit" mode) = the current form, carrying cards and fill editing. Or does "Plan" mean
   "switch to the linked plan"?
2. **Theme:** light only (as mocked), or light + dark?
3. **Cumulative fueling chart:** drop it, or keep it as a tab next to "Intake vs planned"?
4. **Account menu ("Coach"):** a placeholder for now? (There's no auth or multi-user yet.)
5. **Plans and clock times:** elapsed time only, or add a planned start time?
6. **Standalone notes** as timeline events: wanted?
7. **The moment-first logging form** (see the nutrition plan doc): should it be designed into the Plan/Edit
   mode as part of this overhaul?

## v2 mockups (2026-12-17)

The designer's second round is in `~/Projects/NextAid/docs/app-mockups/` (the main checkout, not this worktree; `docs/`
is gitignored in both). 11 screens: Activity Log & edit (pinned mile), Activity Review with no plan and an empty
timeline, Plan page, Crew sheet (Letter and A4), Activities list, Plans list, Nutrition library, Upload GPX modal,
Mobile pick a moment, and Mobile log what happened.

These answer several of the open questions above:
- **Review / Log & edit** is a mode toggle on the activity.
- Light theme.
- The cumulative chart stays as a tab.
- The log form is moment-first: Ate / Drank / Refilled / Note.

Needs new data or logic, not just UI:
- notes
- inferred refills (Confirm / Remove)
- plan target finish, start time and per-hour targets
- the aid table as a source
- dragging aid stations
- crew sheet gear "take back", runner contact, and early/late windows
- library usage counts, favourites and duplicate-as-custom
- route-match % when linking a plan
- "save this run as a plan"
