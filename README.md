# Satellite Collision Prediction

🚧**Status: Under construction.**🚧

An educational full-stack project for exploring satellite close approaches and learning how orbit propagation can support conjunction screening. The project is not an operational collision-warning system.

## What works today

- An interactive dashboard with Overview, Events, Example Encounter, Scenario Lab, Catalogue, and Methodology pages.
- Illustrative fixtures for conjunction events, screening summaries, and probability-of-collision (Pc) examples.
- A PostgreSQL-backed satellite catalogue that displays CelesTrak General Perturbations (GP) records after successful ingestion.
- An Events page that displays candidates from the latest completed, database-backed screening run, with links to their run and input provenance.
- CelesTrak GP CSV ingestion with source URLs, retrieval timestamps, original records, response hashes, and a two-hour request interval.
- A baseline conjunction-screening command using `satellite.js` SGP4 propagation. It checks every pair in a bounded subset, refines sampled TCA minima, and stores the relative position/velocity, screening method, input epochs, and provenance.

## What's still in progress

- The Overview and Pc examples still use illustrative fixtures; the Overview has not yet been connected to persisted screening runs.
- Public GP elements do not include the covariance needed for a defensible Pc calculation. Pc values shown in the prototype are not derived from the ingested data.
- Further validation is needed before treating the baseline as a reliable or operational screening system; it is intended for educational use only.

**Do not use this project for operational decisions, maneuver planning, or safety-critical work.** A close-approach candidate is not a validated collision warning.

## Technology

- Next.js 16 App Router, React 19, TypeScript, and Tailwind CSS 4
- PostgreSQL with Prisma 7
- CelesTrak GP OMM data
- `satellite.js` 7.2.0 for SGP4 propagation

## Requirements

- Node.js 20.9 or newer
- pnpm
- A PostgreSQL database (for example, Neon)

## Local setup

1. Install dependencies:

   ```sh
   pnpm install
   ```

   If pnpm reports blocked dependency install scripts, review the package names and approve only trusted scripts required by the project.

2. Create a local `.env` file in the project root and set your PostgreSQL connection string:

   ```env
   DATABASE_URL="postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=verify-full"
   ```

   Keep `.env` private; do not commit it.

3. Generate the Prisma client and apply the existing migrations:

   ```sh
   pnpm run db:generate
   pnpm exec prisma migrate deploy
   ```

4. Start the development server:

   ```sh
   pnpm dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

## Ingest orbit data

The initial importer requests the CelesTrak GP `STATIONS` group as CSV:

```sh
pnpm run db:ingest:gp
```

The importer enforces a two-hour minimum between GP requests, including failed attempts, and does not automatically retry. If a completed snapshot is available, a run within that interval can reuse it without making another external request. You can set `CELESTRAK_GROUP` to select a different GP group; request only the data you need.

## Run conjunction screening

After at least two CelesTrak GP orbit-element sets have been imported:

```sh
pnpm run db:screen
```

The baseline defaults to 20 objects, a one-hour window, a 10 km candidate threshold, and a 10-second propagation step. It checks all unordered pairs directly and refines sampled local minima; it does not use spatial binning. Settings can be adjusted with `SCREENING_MAX_OBJECTS`, `SCREENING_WINDOW_HOURS`, `SCREENING_STEP_SECONDS`, `SCREENING_THRESHOLD_KM`, and `SCREENING_WINDOW_START_UTC`.

Runs, selected input element sets, and candidate close approaches are saved in PostgreSQL. Inspect them with:

```sh
pnpm exec prisma studio
```

The screening output is a research/demo baseline only. It does not calculate Pc and should not be interpreted as operational conjunction data.

## Tests and checks

```sh
pnpm run test:ingest
pnpm run test:screening
pnpm exec tsc --noEmit
pnpm build
```

## Deployment

The Catalogue reads PostgreSQL at request time, so production hosting must run the Next.js server and provide `DATABASE_URL` as a server-only environment variable. Static-only hosting/export is not supported for the database-backed Catalogue.
