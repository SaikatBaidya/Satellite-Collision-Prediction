# Satellite Collision Prediction

🚧**Status: Under construction.**🚧

An educational full-stack project for exploring satellite close approaches and learning how orbit propagation can support conjunction screening. The project is not an operational collision-warning system.

## What works today

- An interactive dashboard with Overview, Events, Example Encounter, Scenario Lab, Catalogue, and Methodology pages.
- A Scenario Lab that compares a Foster-style 2D Gaussian Pc disk integral with an independent Monte Carlo estimate for explicit synthetic inputs.
- A PostgreSQL-backed satellite catalogue that displays CelesTrak General Perturbations (GP) records after successful ingestion.
- An Events page that displays candidates from the latest completed, database-backed screening run, with links to their run and input provenance.
- Clerk sign-in and private, per-account satellite watchlists backed by PostgreSQL.
- CelesTrak GP CSV ingestion with source URLs, retrieval timestamps, original records, response hashes, and a two-hour request interval.
- A baseline conjunction-screening command using `satellite.js` SGP4 propagation. It checks every pair in a bounded subset, refines sampled TCA minima, and stores the relative position/velocity, screening method, input epochs, and provenance.

## What's still in progress

- The Overview still uses illustrative fixtures and has not yet been connected to persisted screening runs.
- Public GP elements do not include the covariance needed for a candidate-specific Pc calculation. Screened candidates therefore remain **Not assessed**; the Scenario Lab results are synthetic and are not associated with catalog objects.
- Further validation is needed before treating the baseline as a reliable or operational screening system; it is intended for educational use only.
- Watchlists do not trigger screening or send alerts. Account and watchlist deletion are managed separately: deleting a Clerk user does not automatically delete their saved watchlist rows.

**Do not use this project for operational decisions, maneuver planning, or safety-critical work.** A close-approach candidate is not a validated collision warning.

## Technology

- Next.js 16 App Router, React 19, TypeScript, and Tailwind CSS 4
- PostgreSQL with Prisma 7
- CelesTrak GP OMM data
- `satellite.js` 7.2.0 for SGP4 propagation
- Clerk for authentication and account management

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

2. Create a Clerk application at [Clerk](https://dashboard.clerk.com/) and enable the desired sign-in methods. Add its development publishable and secret keys, together with your PostgreSQL connection string, to a local `.env` file in the project root:

   ```env
   DATABASE_URL="postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=verify-full"
   NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="pk_test_..."
   CLERK_SECRET_KEY="sk_test_..."
   ```

   The keys are available in the Clerk dashboard. Keep `.env` private; do not commit it or share the secret key. The variable names are also listed in `.env.example`. Clerk keys are required for all pages; without them requests return an error. Restart the development server after adding them, or rebuild the production app.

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

## Accounts and watchlists

Use the sign-in or sign-up controls in the landing navigation or workspace header. Clerk manages account credentials and profiles; the application stores the Clerk user ID alongside each saved satellite, not passwords. In **My watchlist**, enter a NORAD ID already present in the Catalogue to add it, or remove a saved satellite. Each account sees only its own list. If the Catalogue is empty, ingest data first.

The watchlist is a personal saved list only: it does not automatically screen satellites, calculate Pc, or send email. Before deleting a Clerk account, remove its saved satellites to avoid leaving orphaned watchlist rows. Deploy the database migration separately for each database before using watchlists.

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

## Synthetic probability-of-collision scenarios

The Scenario Lab calculates **scenario Pc** using a Foster-style 2D Gaussian probability integral over a circular hard-body region and independently compares it with seeded Monte Carlo sampling. Inputs are explicitly synthetic and displayed beside each result: mean relative position in the encounter plane, position standard deviations, correlation, and combined hard-body radius.

The calculation accepts encounter-plane mean position and covariance. For state-based inputs, `projectTcaStatesToEncounterPlane` combines the two objects' 3D position-covariance blocks at TCA, assumes their estimation errors are independent, and projects them onto the plane perpendicular to relative velocity. In line with the NASA CARA 2D method, the position covariance is the position block of the state covariance at TCA; the state covariances must already have been propagated to TCA.

The model assumes independent object errors, Gaussian position uncertainty, a circular hard-body region, a short temporally isolated encounter, and rectilinear relative motion. It does not model cross-object error correlation, maneuver uncertainty, non-Gaussian errors, covariance evolution through the encounter, or uncertainty in hard-body radius, and it may be unsuitable for low-relative-speed cases. Monte Carlo sampling uncertainty is shown as a 95% Wilson interval; zero observed hits do not mean zero probability. This is an educational scenario tool, not an operational assessment.

Method references:

- [NASA Conjunction Assessment Handbook, Appendix N: Pc Calculation Approaches](https://www.nasa.gov/wp-content/uploads/2024/04/ca-handbook-rev-1-appendix-n-update-march-2024.pdf)
- [NASA CARA Analysis Tools: Foster 2D Pc reference implementation](https://github.com/nasa/CARA_Analysis_Tools/blob/master/DistributedMatlab/ProbabilityOfCollision/Pc2D_Foster.m)

## Tests and checks

```sh
pnpm run test:ingest
pnpm run test:screening
pnpm run test:pc
pnpm run test:watchlist
pnpm exec tsc --noEmit
pnpm build
```

## Deployment

The Catalogue reads PostgreSQL at request time, so production hosting must run the Next.js server and provide `DATABASE_URL` as a server-only environment variable. Static-only hosting/export is not supported for the database-backed Catalogue.
