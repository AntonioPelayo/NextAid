# NextAid

A web app where endurance athletes of any sport can track and build nutrition plans for events.

## Nutrition Logging

Define your favorite gels, bars, snacks, hydration mix, and specific bottles to track what nutrition you used during training.

Specify at what point in your effort you consumed your nutrition so you can dial in the time and distance between fueling.


## Plan building

Upload a .GPX file and define aid stations, water sources, and resupply locations.

Print out nutrition plans for crew members to know where to meet and what nutrition to have prepared.


## Data sources

Obtain your workout .fit/.gpx files from Strava/plugging in your watch and saving the files to your desktop.

Upload route .gpx files to plan for upcoming training or events.

## Development

Built with Next.js (TypeScript, App Router, Tailwind) and Prisma + SQLite for local-first storage.

```bash
./scripts/dev-setup.sh
```

Run this once after cloning (or in a new worktree). It installs dependencies, creates `.env` from `.env.example` if missing, generates the Prisma client, and applies migrations.

```bash
./scripts/dev-run.sh
```

Starts the dev server at [http://localhost:3000](http://localhost:3000). Pass `--keep-cache` to skip clearing the Turbopack `.next` cache on startup.
