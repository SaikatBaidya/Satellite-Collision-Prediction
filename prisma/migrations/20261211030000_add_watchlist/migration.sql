CREATE TABLE "WatchlistEntry" (
    "userId" TEXT NOT NULL,
    "satelliteId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WatchlistEntry_pkey" PRIMARY KEY ("userId", "satelliteId")
);

CREATE INDEX "WatchlistEntry_satelliteId_idx" ON "WatchlistEntry"("satelliteId");

ALTER TABLE "WatchlistEntry" ADD CONSTRAINT "WatchlistEntry_satelliteId_fkey"
    FOREIGN KEY ("satelliteId") REFERENCES "Satellite"("noradId") ON DELETE CASCADE ON UPDATE CASCADE;
