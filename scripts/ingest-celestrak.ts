import 'dotenv/config'
import { createHash } from 'node:crypto'
import { Prisma } from '../src/generated/prisma/client'
import { prisma } from '../src/lib/db'
import { CELESTRAK_GP_SOURCE, parseCelesTrakCsv } from '../src/lib/celestrak'

const MIN_SOURCE_INTERVAL_MS = 2 * 60 * 60 * 1000
const ADVISORY_LOCK_ID = 734_128_063_521n
const BATCH_SIZE = 250
const SOURCE = CELESTRAK_GP_SOURCE
const FORMAT = 'CSV'

function getGroupName() {
  const groupName = (process.env.CELESTRAK_GROUP ?? 'STATIONS').trim().toUpperCase()
  if (!/^[A-Z0-9-]+$/.test(groupName)) {
    throw new Error('CELESTRAK_GROUP must contain only letters, numbers, and hyphens.')
  }
  return groupName
}

function getSourceUrl(groupName: string) {
  const url = new URL('https://celestrak.org/NORAD/elements/gp.php')
  url.searchParams.set('GROUP', groupName)
  url.searchParams.set('FORMAT', FORMAT)
  return url.toString()
}

async function reserveIngestionRun(groupName: string, sourceUrl: string) {
  return prisma.$transaction(async transaction => {
    await transaction.$queryRaw`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_ID}) IS NULL AS "lockAcquired"`

    const previousRun = await transaction.ingestionRun.findFirst({
      where: { source: SOURCE },
      orderBy: { startedAt: 'desc' },
      select: { id: true, startedAt: true, status: true },
    })

    if (previousRun) {
      const nextAllowedAt = previousRun.startedAt.getTime() + MIN_SOURCE_INTERVAL_MS
      const waitMs = nextAllowedAt - Date.now()
      if (waitMs > 0) {
        const cachedRun = await transaction.ingestionRun.findFirst({
          where: { source: SOURCE, groupName, status: 'COMPLETED' },
          orderBy: { startedAt: 'desc' },
          select: { id: true, recordCount: true, responseSha256: true },
        })
        if (cachedRun) return { cached: true as const, run: cachedRun }

        const waitMinutes = Math.ceil(waitMs / 60_000)
        throw new Error(`CelesTrak GP group ${groupName} was requested recently and there is no completed dataset to use. Try again in about ${waitMinutes} minute(s); the minimum interval is 2 hours.`)
      }
    }

    const run = await transaction.ingestionRun.create({
      data: { source: SOURCE, groupName, sourceUrl, format: FORMAT },
      select: { id: true },
    })
    return { cached: false as const, run }
  })
}

async function persistRecords(
  records: ReturnType<typeof parseCelesTrakCsv>,
  ingestionRunId: string,
  sourceUrl: string,
  responseSha256: string,
  retrievedAt: Date,
) {
  await prisma.$transaction(async transaction => {
    for (let offset = 0; offset < records.length; offset += BATCH_SIZE) {
      const batch = records.slice(offset, offset + BATCH_SIZE)
      const satelliteValues = batch.map(record => Prisma.sql`(
        ${record.noradId},
        ${record.name},
        ${record.objectType},
        ${record.internationalDesignator},
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
      )`)
      await transaction.$executeRaw(Prisma.sql`
        INSERT INTO "Satellite" (
          "noradId", "name", "objectType", "internationalDesignator", "createdAt", "updatedAt"
        ) VALUES ${Prisma.join(satelliteValues)}
        ON CONFLICT ("noradId") DO UPDATE SET
          "name" = EXCLUDED."name",
          "objectType" = EXCLUDED."objectType",
          "internationalDesignator" = EXCLUDED."internationalDesignator",
          "updatedAt" = CURRENT_TIMESTAMP
      `)

      await transaction.orbitElementSet.createMany({
        data: batch.map(record => ({
          satelliteId: record.noradId,
          epoch: record.epoch,
          source: SOURCE,
          sourceUrl,
          format: FORMAT,
          retrievedAt,
          elements: JSON.parse(JSON.stringify(record.elements)) as Prisma.InputJsonObject,
          rawRecord: record.rawRecord as Prisma.InputJsonObject,
          responseSha256,
          ingestionRunId,
        })),
        skipDuplicates: true,
      })
    }

    await transaction.ingestionRun.update({
      where: { id: ingestionRunId },
      data: {
        status: 'COMPLETED',
        finishedAt: new Date(),
        recordCount: records.length,
        responseSha256,
      },
    })
  })
}

async function main() {
  const groupName = getGroupName()
  const sourceUrl = getSourceUrl(groupName)
  const reservation = await reserveIngestionRun(groupName, sourceUrl)
  if (reservation.cached) {
    console.info(`Using cached CelesTrak GP group ${groupName}: ${reservation.run.recordCount} records; no external request was made.`)
    return
  }

  const run = reservation.run
  console.info(`Fetching CelesTrak GP group ${groupName} as CSV: ${sourceUrl}`)

  try {
    const response = await fetch(sourceUrl, {
      headers: {
        Accept: 'text/csv',
        'Accept-Encoding': 'gzip, br',
        'User-Agent': 'ConjunctionLab/0.1 (educational portfolio project)',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
    })

    if (!response.ok) {
      const redirect = response.headers.get('location')
      const detail = redirect ? ` Redirect location: ${redirect}.` : ''
      throw new Error(`CelesTrak returned HTTP ${response.status}; stopping without retrying.${detail}`)
    }

    const csv = await response.text()
    const responseSha256 = createHash('sha256').update(csv).digest('hex')
    const records = parseCelesTrakCsv(csv)
    const retrievedAt = new Date()

    await persistRecords(records, run.id, sourceUrl, responseSha256, retrievedAt)

    console.info(`Ingested ${records.length} orbit element sets. Response SHA-256: ${responseSha256}`)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown ingestion failure.'
    try {
      await prisma.ingestionRun.update({
        where: { id: run.id },
        data: {
          status: 'FAILED',
          finishedAt: new Date(),
          errorMessage: message.slice(0, 2_000),
        },
      })
    } catch (recordingError) {
      throw new AggregateError([error, recordingError], 'Ingestion failed and its failure status could not be saved.')
    }
    throw error
  }
}

main()
  .catch(error => {
    console.error('CelesTrak ingestion failed:', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
