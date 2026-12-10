CREATE SCHEMA IF NOT EXISTS "public";

CREATE TYPE "IngestionStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED');
CREATE TYPE "ScreeningRunStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED');

CREATE TABLE "Satellite" (
    "noradId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "objectType" TEXT,
    "internationalDesignator" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Satellite_pkey" PRIMARY KEY ("noradId")
);

CREATE TABLE "IngestionRun" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "groupName" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "status" "IngestionStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "recordCount" INTEGER NOT NULL DEFAULT 0,
    "responseSha256" TEXT,
    "errorMessage" TEXT,
    CONSTRAINT "IngestionRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OrbitElementSet" (
    "id" TEXT NOT NULL,
    "satelliteId" INTEGER NOT NULL,
    "epoch" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "retrievedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "elements" JSONB NOT NULL,
    "rawRecord" JSONB NOT NULL,
    "responseSha256" TEXT NOT NULL,
    "tleLine1" TEXT,
    "tleLine2" TEXT,
    "ingestionRunId" TEXT NOT NULL,
    CONSTRAINT "OrbitElementSet_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ScreeningRun" (
    "id" TEXT NOT NULL,
    "datasetVersion" TEXT NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "windowEnd" TIMESTAMP(3) NOT NULL,
    "distanceThresholdKm" DOUBLE PRECISION NOT NULL,
    "propagator" TEXT NOT NULL,
    "propagatorSettings" JSONB NOT NULL,
    "status" "ScreeningRunStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "failureMessage" TEXT,
    CONSTRAINT "ScreeningRun_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ScreeningRun_window_check" CHECK ("windowEnd" > "windowStart"),
    CONSTRAINT "ScreeningRun_threshold_check" CHECK ("distanceThresholdKm" >= 0)
);

CREATE TABLE "ScreeningRunOrbitElementSet" (
    "screeningRunId" TEXT NOT NULL,
    "orbitElementSetId" TEXT NOT NULL,
    "attachedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ScreeningRunOrbitElementSet_pkey" PRIMARY KEY ("screeningRunId", "orbitElementSetId")
);

CREATE TABLE "ConjunctionCandidate" (
    "id" TEXT NOT NULL,
    "screeningRunId" TEXT NOT NULL,
    "primarySatelliteId" INTEGER NOT NULL,
    "secondarySatelliteId" INTEGER NOT NULL,
    "tca" TIMESTAMP(3) NOT NULL,
    "missDistanceKm" DOUBLE PRECISION NOT NULL,
    "relativeVelocityXKmS" DOUBLE PRECISION NOT NULL,
    "relativeVelocityYKmS" DOUBLE PRECISION NOT NULL,
    "relativeVelocityZKmS" DOUBLE PRECISION NOT NULL,
    "relativeSpeedKmS" DOUBLE PRECISION NOT NULL,
    "provenance" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConjunctionCandidate_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ConjunctionCandidate_pair_check" CHECK ("primarySatelliteId" <> "secondarySatelliteId"),
    CONSTRAINT "ConjunctionCandidate_distances_check" CHECK ("missDistanceKm" >= 0 AND "relativeSpeedKmS" >= 0)
);

CREATE TABLE "PcScenario" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "inputs" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PcScenario_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PcAssessment" (
    "id" TEXT NOT NULL,
    "candidateId" TEXT,
    "scenarioId" TEXT,
    "probability" DOUBLE PRECISION NOT NULL,
    "method" TEXT NOT NULL,
    "covarianceSource" TEXT NOT NULL,
    "covariance" JSONB NOT NULL,
    "hardBodyRadiusM" DOUBLE PRECISION NOT NULL,
    "assumptions" JSONB NOT NULL,
    "monteCarloTrials" INTEGER,
    "assessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PcAssessment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PcAssessment_target_check" CHECK (("candidateId" IS NOT NULL)::integer + ("scenarioId" IS NOT NULL)::integer = 1),
    CONSTRAINT "PcAssessment_probability_check" CHECK ("probability" >= 0 AND "probability" <= 1),
    CONSTRAINT "PcAssessment_radius_check" CHECK ("hardBodyRadiusM" >= 0),
    CONSTRAINT "PcAssessment_trials_check" CHECK ("monteCarloTrials" IS NULL OR "monteCarloTrials" > 0)
);

CREATE INDEX "Satellite_name_idx" ON "Satellite"("name");
CREATE INDEX "IngestionRun_source_groupName_startedAt_idx" ON "IngestionRun"("source", "groupName", "startedAt");
CREATE INDEX "IngestionRun_source_startedAt_idx" ON "IngestionRun"("source", "startedAt");
CREATE INDEX "OrbitElementSet_satelliteId_epoch_idx" ON "OrbitElementSet"("satelliteId", "epoch");
CREATE INDEX "OrbitElementSet_source_retrievedAt_idx" ON "OrbitElementSet"("source", "retrievedAt");
CREATE UNIQUE INDEX "OrbitElementSet_satelliteId_source_epoch_key" ON "OrbitElementSet"("satelliteId", "source", "epoch");
CREATE INDEX "ScreeningRun_startedAt_idx" ON "ScreeningRun"("startedAt");
CREATE INDEX "ScreeningRun_status_startedAt_idx" ON "ScreeningRun"("status", "startedAt");
CREATE INDEX "ScreeningRunOrbitElementSet_orbitElementSetId_idx" ON "ScreeningRunOrbitElementSet"("orbitElementSetId");
CREATE INDEX "ConjunctionCandidate_tca_idx" ON "ConjunctionCandidate"("tca");
CREATE INDEX "ConjunctionCandidate_screeningRunId_tca_idx" ON "ConjunctionCandidate"("screeningRunId", "tca");
CREATE UNIQUE INDEX "ConjunctionCandidate_screeningRunId_primarySatelliteId_seco_key" ON "ConjunctionCandidate"("screeningRunId", "primarySatelliteId", "secondarySatelliteId", "tca");
CREATE INDEX "PcAssessment_candidateId_assessedAt_idx" ON "PcAssessment"("candidateId", "assessedAt");
CREATE INDEX "PcAssessment_scenarioId_assessedAt_idx" ON "PcAssessment"("scenarioId", "assessedAt");

ALTER TABLE "OrbitElementSet"
    ADD CONSTRAINT "OrbitElementSet_satelliteId_fkey"
    FOREIGN KEY ("satelliteId") REFERENCES "Satellite"("noradId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrbitElementSet"
    ADD CONSTRAINT "OrbitElementSet_ingestionRunId_fkey"
    FOREIGN KEY ("ingestionRunId") REFERENCES "IngestionRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ConjunctionCandidate"
    ADD CONSTRAINT "ConjunctionCandidate_screeningRunId_fkey"
    FOREIGN KEY ("screeningRunId") REFERENCES "ScreeningRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ScreeningRunOrbitElementSet"
    ADD CONSTRAINT "ScreeningRunOrbitElementSet_screeningRunId_fkey"
    FOREIGN KEY ("screeningRunId") REFERENCES "ScreeningRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ScreeningRunOrbitElementSet"
    ADD CONSTRAINT "ScreeningRunOrbitElementSet_orbitElementSetId_fkey"
    FOREIGN KEY ("orbitElementSetId") REFERENCES "OrbitElementSet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ConjunctionCandidate"
    ADD CONSTRAINT "ConjunctionCandidate_primarySatelliteId_fkey"
    FOREIGN KEY ("primarySatelliteId") REFERENCES "Satellite"("noradId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ConjunctionCandidate"
    ADD CONSTRAINT "ConjunctionCandidate_secondarySatelliteId_fkey"
    FOREIGN KEY ("secondarySatelliteId") REFERENCES "Satellite"("noradId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PcAssessment"
    ADD CONSTRAINT "PcAssessment_candidateId_fkey"
    FOREIGN KEY ("candidateId") REFERENCES "ConjunctionCandidate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PcAssessment"
    ADD CONSTRAINT "PcAssessment_scenarioId_fkey"
    FOREIGN KEY ("scenarioId") REFERENCES "PcScenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
