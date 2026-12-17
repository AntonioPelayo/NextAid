# Plan: unify nutrition logging and containers

Status: steps 1–8 and roadmap phase 1 done (2026-12-16). Next: phase 2 (inventory at any mile, incl. old steps 9–10). On `feature/route-nutrition-planning`.

## Problem

Two separate pipelines record what was consumed:

| | Nutrition log (`LogEntry`) | Containers (`ContainerInstance` → `ContainerEvent`) |
|---|---|---|
| Records | item × quantity at a time/distance | FILL / DRINK / EAT on one flask or belt |
| Inventory | none | packed/remaining, mix concentration, overdraw checks |
| Link | `LogEntry.containerId` is a label only (points at a container *definition*, deducts nothing) | — |

Consumers read them inconsistently:

- Map markers and `fuelingMath.ts` read both (separately, then merged).
- Plan cloning (`api/workouts/[id]` PATCH) and `planDiff.ts` read **only** `LogEntry`.
  A container-based plan clones empty and diffs as nothing.
- A hydration log entry tagged with a flask plus a DRINK from that flask counts twice.

## Target model

**One record means "consumed": `LogEntry`. Containers only hold inventory.**

- `ContainerEvent` keeps only `FILL` (fill a flask / pack a belt). DRINK and EAT go away.
- `LogEntry` gains an optional `sourceInstanceId` → `ContainerInstance` in the same workout.
  - No source: plain retro-logging ("ate a gel at mile 8"). No containers needed, zero overhead.
  - With source: the entry deducts from that container's inventory.
- Liquid from a mixed flask: `LogEntry.itemId` becomes nullable and `volumeMl` is added.
  Nutrition is derived from the flask's concentration (existing `containerMath.ts` logic).
  Rule: exactly one of `itemId` or (`sourceInstanceId` + `volumeMl`) must identify what was consumed.
- Remove `LogEntry.containerId` (superseded by `sourceInstanceId`).
- Remaining inventory = FILL events − log entries sourced from that instance.

## UX rules

- **The log form puts inventory first.** If the workout has containers (packed manually or pulled from a plan),
  the item picker shows "In your containers" at the top, with remaining counts and ml.
  Picking one sets `sourceInstanceId`. All other items are listed below, and picking one logs without a source.
- **Container cards keep their Eat/Drink buttons** as shortcuts that create a sourced `LogEntry`.
- **Linking a plan imports it as a starting point, only into empty sections.** If the activity has no containers,
  the plan's container instances and FILL events are copied. If it has no aid stations, the plan's are copied.
  Sections the user already filled in are left alone. From there the user edits the imported inventory to
  match what they actually carried.
- **Planned consumption is not copied as actuals.** The diff starts with every planned item marked "missed".
  Each row has a **Mark as eaten** button that creates a log entry at the planned time and distance, sourced
  from the matching container when one exists. The user then moves it to where it really happened.
- **Place by recall on the route.** People remember *where* they finished something, and roughly *when*.
  - Every place you set a time/distance (the log form, editing an entry, a diff row) gets a **Use pinned point**
    action. Pin a spot on the map, elevation profile or fueling chart, then apply it. The distance comes from the
    pin, and elapsed time and time of day are derived from the pace curve.
  - **Time-of-day input** goes the other way: "around 9:40" → elapsed time → distance on the route
    (from `docs/todo.md`). The pin preview shows where that lands, for a sanity check.
  - Selecting a log entry highlights its marker and pins its current spot, so moving it means
    "pin new spot, then Use pinned point".
  - Later: drag a marker along the elevation profile to move the entry directly.

## Steps

1. **Schema and migration**
   - Add `LogEntry.sourceInstanceId` (FK → ContainerInstance, `onDelete: SetNull`), `LogEntry.volumeMl`, and make `itemId` nullable.
   - Data migration: convert each DRINK/EAT `ContainerEvent` into a `LogEntry` (same workout, offsets, notes, `sourceInstanceId` = its instance). There are 18 rows in the local dev.db.
   - Map the existing `LogEntry.containerId` to the matching instance in that workout if one exists, otherwise drop it. Then drop the column.
   - Delete DRINK/EAT events and drop those enum values.
2. **`containerMath.ts`**: compute container state from `fills + sourced log entries`. Keep the strict overdraw check.
3. **APIs**
   - `log-entries` POST/PATCH: validate source belongs to the same workout, and run the inventory overdraw check when sourced.
   - `container-events`: FILL only.
4. **`fuelingMath.ts`**: a single pass over log entries. Sourced liquid entries get nutrition from concentration. Fills stay as ramp anchors for the smooth hydration curve.
5. **Markers** (`WorkoutDetailView.tsx`): one loop over log entries plus one over fills. This removes the duplicate container loop.
6. **UI**
   - `LogEntryForm`: inventory-first picker, and an ml input when the source is a liquid container.
   - `ContainerInstancesSection`: Eat/Drink buttons post to `log-entries`, and history shows fills plus sourced entries.
   - `LogEntriesList` shows "from Soft Flask".
7. **Plan linking**: import containers + FILL events and aid stations, each only if that section of the
   activity is empty. Stop cloning log entries.
8. **`planDiff.ts`**: compare planned vs actual log entries, now including container-sourced ones. Match liquid by volume and solids by quantity.
9. **Mark as eaten**: a diff-row button that creates a sourced log entry at the planned offsets, after which the row becomes "matched".
10. **Placement by pin and time of day**
    - Widen `WorkoutHoverProvider` to wrap the whole detail view, so forms and the diff can read the pin.
    - Add a "Use pinned point" button to `TimeDistanceFields`, which fills distance and derives time via the pace curve.
    - Add a time-of-day input that derives elapsed time and distance from the route start time.
    - Clicking a log entry or diff row pins its current location.
11. Typecheck, then click through: retro-log without containers, pack and eat from a belt, a mixed flask,
    link a plan to an empty activity and to one that has containers, mark as eaten, then move it via pin.

## Later: product catalog import (scraped snack data)

Not part of this refactor, but the model above is compatible. Catalog items are just `NutritionItem`s.

- Add to `NutritionItem`: `externalId String? @unique` (e.g. `thefeed:maurten-gel-100`), `flavor`, `potassiumMg`, `sourceUrl`.
- Import script: upsert by `externalId` so re-scrapes update rather than duplicate. Map `product` → `name` and keep `brand`.
- A large catalog makes the item picker a search box. Inventory-first ordering matters even more then, because packed items stay one tap away.
- Consider separating catalog items from user-created ones (e.g. `source: CATALOG | USER`) so user edits don't get overwritten on re-import.

## Decisions (2026-12-16)

1. Planned consumption is not pre-filled. The diff has a per-row **Mark as eaten** button, followed by easy
   placement at the real spot via pin or time of day.
2. Inventory diff (planned to pack 4 gels, packed 3) is deferred. Linking a plan imports its inventory only
   when the activity has none, so the user edits it to the actual.

## Roadmap after the pipeline refactor (agreed 2026-12-16)

The data is unified, but the UI still shows two input surfaces (the planned/logged nutrition section and
container cards with their own Eat/Drink forms and history). Containers are **not** forced: users go
item-first ("gel at mile 5", assign it to the vest later) or container-first (pack the vest, then Eat/Drink).

Principles:
- **Items are interchangeable.** Inventory is counts per item per container (and ml of a mix), never
  individual units. A transfer moves counts, so nobody asks "was this gel from the start or the drop bag?".
- **Plans show where nutrition comes from, and shortfalls are warnings, not errors and not silent packing.**
  Example: "Vest runs out of gels at mile 28. Pack 2 more at the start, or add them to the drop bag at
  Aid Station 2 (mile 24)." Activities instead prompt: "Vest only had 2 — add 1 more to what was packed?"
- **Inventory is ordered by distance along the route**, not by time. Plans often lack GPS timestamps, and
  distance is monotonic. This also fixes the time-vs-createdAt ordering quirk in `containerMath.ts`.

Phases:
1. **Merged Nutrition section.** One timeline of everything consumed, with a "from" dropdown on every row
   (vest / flask / no container) that can be changed inline. A "Carrying" strip shows each container's
   contents and remaining amount, with + Pack / + Fill. One shared form handles both consuming and packing.
   Container Eat/Drink buttons open that form with the source prefilled. Container history lists are removed
   (the timeline filtered by source replaces them). Shortfalls follow the plan/activity rules above.
2. **Inventory at any mile.** Pin or scrub on the map or elevation profile to see each container's contents
   at that point. This uses `WorkoutHoverProvider`, widened to the whole view. It includes the old steps 9
   (Mark as eaten in the diff) and 10 (Use pinned point, time-of-day input). Always store both offsets.
3. **Drop bags and transfers.**
   - A container instance can be *staged* at an aid station instead of carried (`stagedAtAidStationId`).
     You can only take from it at that station's distance, and leftovers stay in the bag.
   - A FILL can name a source container (a transfer: subtract from one, add to the other), e.g. refilling the
     vest from the drop bag, or a flask from a mix packet.
   - An aid station can itself be a source (aid station food and water).
4. **Printable crew sheet** (`/plans/[id]/print`, print CSS). One section per aid station: estimated
   arrival from pace, cutoff, drop bag contents, what to refill or hand over, and what's eaten until the
   next station. Everything is derived, with no extra input.

## Open UX question (2026-12-17, pending real-use testing)

The entry form mixes real items with pseudo-items ("Drink from Soft Flask") in one Item dropdown, so eating
is "item, then From" while drinking is "pick the bottle as the item", and a [Hydration] item can come
"from" a vest but never from a bottle. Proposed (not decided): put **From first** and let it shape the rest.
- From a vest or belt: Item lists what's packed there.
- From a bottle: show its mix contents, ml left, and an ml amount.
- No container: all items, plus a "packed in X — take from there?" hint.

The user wants to test real use before choosing. A hydration packet "from the vest" is really a transfer
into a bottle (phase 3).

### User input after first use (2026-12-17), which supersedes the From-first proposal above

The user's mental model when logging is **"At mile X I ate Y / finished bottle Z"**: the moment comes first,
and containers are background bookkeeping.
- **Event-first form:** where (mile, time or pin), then what (ate item Y, or drank from or finished bottle Z).
- **Smart inventory check instead of prompts:** if Y is packed somewhere, link it quietly and say so
  ("from LF 2L, 1 left"). If not, accept it with an "Unplanned item, not in your inventory" note.
  The `confirm()` prompt is not the desired UX.
- **Retro-logging refills is a major pain point, so infer them.** If a bottle is logged as finished or empty
  and later drunk from again, suggest one confirmation: "Soft Flask was empty after mile 5. Refilled with
  the same mix at Aid Station 2 (mi 7.3)?" Place it at the nearest aid station in between, else right after
  it emptied, using the last fill's mix. Planned refills copied from a linked plan cover most cases already.
- **"Finished bottle" is a one-tap action** (drink whatever's left), since ml amounts are usually guesses.

Built 2026-12-17 (form, quiet inventory match, "Finished it"), except inferring refills, which is next.
