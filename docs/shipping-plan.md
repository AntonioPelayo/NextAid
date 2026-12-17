# Shipping NextAid as a web app

Context noted 2026-12-17. Nothing here is built yet, and it comes after `master` is stable. Today the app is
single-user: no login, no owner on any record, and a local SQLite file.

## What the user wants

1. **User login.**
2. **A hosted nutrition catalog.** Users pull items from it, and can still add their own.
3. **The catalog file is never committed.** `nutrition-catalog.json` is in the main checkout only, and gitignored. It goes
   straight to the backend database, never into the repo, the client bundle or `public/`.

## Login and ownership

- `Workout` and user-made `NutritionItem`s need an owner (`userId`). Log entries, containers, fills and aid stations
  inherit it through their workout.
- **Every API route and page query must check the owner.** None do today: any id can be read, edited or deleted. This is
  the biggest part of the work and has to land together with login.
- GPX tracks show where people live and run, so workouts are private by default.
- Existing local data needs to be assigned to the first account.
- The nav's account menu (in the mockups) belongs here.

## Catalog

The file has 1,443 items (849 food, 594 hydration), all with a stable `id`. Compared with `NutritionItem`:

| Catalog | App today | To do |
|---|---|---|
| `id` | none | Store as `externalId` (unique) so re-imports update instead of duplicating |
| `product` + `flavor` | `name` | Combine, or add a `flavor` column so flavors can be grouped |
| `potassiumMg` | none | Add a column |
| `sourceUrl` | none | Optional column |
| subtype `waffle` | not in the icon map | Add an icon |

Likely shape: the same `NutritionItem` table with `source: CATALOG | USER` and a nullable `userId`.
- **Catalog items:** shared by everyone and read-only. "Edit" makes the user's own copy.
- **User items:** visible only to their owner.
- **Logged history must not change** when a re-import updates or drops a product: never delete a catalog item that's
  been used, and decide whether entries keep a snapshot of the nutrients.
- **Import:** a script run against the hosted database, taking the file path as an argument (upsert by `externalId`).
- **Search on the server.** Pages now send every item to the browser (`WorkoutDetailView`, `/nutrition`), which won't
  work with 1,443 more. The log form needs a search endpoint, keeping carried and recently used items first. The
  Refilled mix list needs the same.

## Hosting

- **Database:** SQLite through `better-sqlite3` needs a server with a persistent disk. Serverless hosting means moving
  to a hosted database (e.g. Postgres), and the migrations would be regenerated for it.
- **Secrets** go in the host's environment settings, not in git.
- **Dependencies:** updated 2026-12-17 (`npm audit` clean). Rerun it right before launch. The `overrides` entry in
  `package.json` pins a patched `effect` for Prisma's CLI; drop it once Prisma ships one itself.
- **Map tiles:** the topo and street tiles come from volunteer-run servers (OpenTopoMap, OpenStreetMap) that aren't meant
  for production traffic. Choose a paid or self-hosted provider.
- **Before public launch:** backups, rate limits and upload size limits for GPX, account deletion and data export, a
  privacy page, and a tile provider (OpenStreetMap's public tile server isn't meant for production traffic).

## Open questions

1. **Can we publish the catalog?** It was scraped from a retailer, so check their terms before offering it publicly.
   Nutrition facts from the manufacturers would be a safer source.
2. Login method: email link, Google/Apple, or passwords?
3. Where to host, and which database?
4. Invite-only at first, or open sign-up?
5. Should users be able to submit their items to the shared catalog?

## Suggested order

1. Choose the host and database, and move the schema over.
2. Login, ownership and owner checks on every route.
3. Catalog columns, import script and server-side search.
4. Launch checklist above, then deploy.
