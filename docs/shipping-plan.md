# Shipping NextAid as a web app

Context noted 2026-12-17.

## What the user wants

1. **User login.**
2. **A nutrition catalog** users can pull from, while still adding their own items. Needs a new source, see below.
3. **`nutrition-catalog.json` is never committed, imported or published.**

## Login and ownership

**Built 2026-12-17** with Better Auth (`src/lib/auth.ts`): Google sign-in (tried with real credentials), and
email and password with a confirmed address and password reset. Email stays hidden, and off on the server, until Resend
is set up. Settings are listed in `.env.example`.
- **Every API route goes through `withUser`** (`src/lib/session.ts`) and looks records up by owner. Ids that arrive in a
  request body go through `assertOwned` (`src/lib/ownership.ts`). Pages call `requireUser`. New routes must do the same.
  Someone else's record answers 404, like one that doesn't exist.
- **Who can sign up:** `INVITED_EMAILS` (a list, or `*` for everyone). Empty means nobody in production.
- **Data from before accounts** has no owner and is hidden until `node scripts/claim-data.mjs <email>` assigns it.
- **Not done:** changing email or password while signed in, deleting an account,
  starter items (a new account has none, not even plain water).

## Catalog

Needs a source we're allowed to use: manufacturers' published nutrition facts, an openly licensed database (check its
terms), or items users choose to share.

Likely shape: the same `NutritionItem` table with `source: CATALOG | USER` and a nullable `userId`.
- **Catalog items:** shared by everyone and read-only. "Edit" makes the user's own copy.
- **User items:** visible only to their owner.
- **Logged history must not change** when a re-import updates or drops a product: never delete a catalog item that's
  been used, and decide whether entries keep a snapshot of the nutrients.
- **Import:** a script run against the hosted database, taking the file path as an argument (upsert by `externalId`).
- **Search on the server.** Pages now send every item to the browser (`WorkoutDetailView`, `/nutrition`), which won't
  work with a large catalog. The log form needs a search endpoint, keeping carried and recently used items first. The
  Refilled mix list needs the same.

## Hosting

- **Render** (the user's other apps are there). Two options for the database:
  - **SQLite on a persistent disk:** no migration work. Needs a paid instance, can't run more than one, has a short
    outage on every deploy, and migrations must run at start-up because the disk isn't available to pre-deploy commands.
  - **Render Postgres:** no such limits. The schema moves over and migrations are regenerated.
- **Rate limits use the caller's IP address** from `X-Forwarded-For`. Check what Render sends and set
  `advanced.ipAddress` to match, or all visitors may share one limit.
- **Email** goes through Resend (`src/lib/email.ts`); needs an account and a verified domain.
- **Secrets** go in the host's environment settings, not in git.
- **Dependencies:** updated 2026-12-17 (`npm audit` clean). Rerun it right before launch. The `overrides` entry in
  `package.json` pins a patched `effect` for Prisma's CLI; drop it once Prisma ships one itself.
- **Map tiles:** the topo and street tiles come from volunteer-run servers (OpenTopoMap, OpenStreetMap) that aren't meant
  for production traffic. Choose a paid or self-hosted provider.
- **Before public launch:** backups, rate limits and upload size limits for GPX, account deletion and data export, a
  privacy page, and a tile provider (OpenStreetMap's public tile server isn't meant for production traffic).

## Open questions

1. SQLite on a disk, or Postgres?
2. Where the catalog's data comes from.
3. Should users be able to submit their items to the shared catalog?

## Suggested order

1. ~~Login, ownership and owner checks on every route.~~ Done.
2. Choose the database and deploy to Render, invite-only.
3. Launch checklist above, then open sign-up.
4. Catalog, once there's a source.
