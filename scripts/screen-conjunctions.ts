import 'dotenv/config'
import { createHash } from 'node:crypto'
import { Prisma } from '../src/generated/prisma/client'
import { CELESTRAK_GP_SOURCE, parseCelesTrakOmmElements } from '../src/lib/celestrak'
import { createCelesTrakPropagator, screenConjunctions } from '../src/lib/conjunction-screening'
import { prisma } from '../src/lib/db'

const PROPAGATOR = 'satellite.js 7.2.0 SGP4'

function readNumber(name: string, defaultValue: number, min: number, max: number) {
  const raw = process.env[name]
  if (raw === undefined || raw.trim() === '') return defaultValue
  const value = Number(raw)
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${name} must be a number from ${min} to ${max}.`)
  }
  return value
}

function readInteger(name: string, defaultValue: number, min: number, max: number) {
  const value = readNumber(name, defaultValue, min, max)
  if (!Number.isInteger(value)) throw new Error(`${name} must be a whole number.`)
  return value
}

function readWindowStart() {
  const raw = process.env.SCREENING_WINDOW_START_UTC?.trim()
  if (!raw) return new Date(Math.ceil(Date.now() / 60_000) * 60_000)
  const start = new Date(raw)
  if (!Number.isFinite(start.getTime()) || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(raw)) {
    throw new Error('SCREENING_WINDOW_START_UTC must be a valid ISO datetime with a timezone.')
  }
  return start
}

async function main() {
  const objectLimit = readInteger('SCREENING_MAX_OBJECTS', 20, 2, 50)
  const windowHours = readNumber('SCREENING_WINDOW_HOURS', 1, 0.25, 6)
  const stepSeconds = readInteger('SCREENING_STEP_SECONDS', 10, 1, 300)
  const thresholdKm = readNumber('SCREENING_THRESHOLD_KM', 10, 0.001, 1_000)
  const windowStart = readWindowStart()
  const windowEnd = new Date(windowStart.getTime() + windowHours * 60 * 60 * 1_000)

  const satellites = await prisma.satellite.findMany({
    orderBy: { noradId: 'asc' },
    select: {
      noradId: true,
      name: true,
      orbitElementSets: {
        where: {
          source: CELESTRAK_GP_SOURCE,
          epoch: { lte: windowStart },
        },
        orderBy: [{ epoch: 'desc' }, { retrievedAt: 'desc' }],
        take: 1,
        select: {
          id: true,
          epoch: true,
          source: true,
          sourceUrl: true,
          responseSha256: true,
          elements: true,
        },
      },
    },
  })

  const inputs = satellites
    .flatMap(satellite => satellite.orbitElementSets.map(orbitElementSet => ({ satellite, orbitElementSet })))
    .slice(0, objectLimit)

  if (inputs.length < 2) {
    throw new Error(`At least two CelesTrak GP orbit-element sets at or before ${windowStart.toISOString()} are required; found ${inputs.length}.`)
  }

  const datasetVersion = createHash('sha256')
    .update(inputs.map(({ satellite, orbitElementSet }) =>
      `${satellite.noradId}:${orbitElementSet.id}:${orbitElementSet.responseSha256}`,
    ).join('\n'))
    .digest('hex')

  const run = await prisma.$transaction(async transaction => {
    const screeningRun = await transaction.screeningRun.create({
      data: {
        datasetVersion,
        windowStart,
        windowEnd,
        distanceThresholdKm: thresholdKm,
        propagator: PROPAGATOR,
        propagatorSettings: {
          algorithm: 'all-pairs uniform-time scan with golden-section TCA refinement',
          coordinateFrame: 'TEME',
          inputObjectLimit: objectLimit,
          inputObjectCount: inputs.length,
          sampleStepSeconds: stepSeconds,
          windowHours,
          source: CELESTRAK_GP_SOURCE,
        },
      },
      select: { id: true },
    })

    await transaction.screeningRunOrbitElementSet.createMany({
      data: inputs.map(({ orbitElementSet }) => ({
        screeningRunId: screeningRun.id,
        orbitElementSetId: orbitElementSet.id,
      })),
    })
    return screeningRun
  })

  try {
    const targets = inputs.map(({ satellite, orbitElementSet }) => {
      const elements = parseCelesTrakOmmElements(orbitElementSet.elements)
      if (Math.abs(new Date(elements.EPOCH).getTime() - orbitElementSet.epoch.getTime()) > 1) {
        throw new Error(`Stored OMM epoch does not match orbit-element set ${orbitElementSet.id}.`)
      }

      return {
        noradId: satellite.noradId,
        name: satellite.name,
        orbitElementSetId: orbitElementSet.id,
        inputEpochUtc: orbitElementSet.epoch.toISOString(),
        source: orbitElementSet.source,
        sourceUrl: orbitElementSet.sourceUrl,
        responseSha256: orbitElementSet.responseSha256,
        propagateAt: createCelesTrakPropagator(elements, satellite),
      }
    })

    const candidates = screenConjunctions(targets, {
      windowStart,
      windowEnd,
      stepSeconds,
      thresholdKm,
    })

    const candidateRows = candidates.map(candidate => {
      const provenance: Prisma.InputJsonObject = {
        ...candidate.provenance,
        primarySource: candidate.primary.source,
        secondarySource: candidate.secondary.source,
      }
      return {
        screeningRunId: run.id,
        primarySatelliteId: candidate.primary.noradId,
        secondarySatelliteId: candidate.secondary.noradId,
        tca: candidate.tca,
        missDistanceKm: candidate.missDistanceKm,
        relativePositionXKm: candidate.relativePositionXKm,
        relativePositionYKm: candidate.relativePositionYKm,
        relativePositionZKm: candidate.relativePositionZKm,
        relativeVelocityXKmS: candidate.relativeVelocityXKmS,
        relativeVelocityYKmS: candidate.relativeVelocityYKmS,
        relativeVelocityZKmS: candidate.relativeVelocityZKmS,
        relativeSpeedKmS: candidate.relativeSpeedKmS,
        provenance,
      }
    })

    await prisma.$transaction(async transaction => {
      if (candidateRows.length > 0) {
        await transaction.conjunctionCandidate.createMany({ data: candidateRows })
      }
      await transaction.screeningRun.update({
        where: { id: run.id },
        data: { status: 'COMPLETED', finishedAt: new Date() },
      })
    })

    console.info(`Completed screening run ${run.id}: ${inputs.length} objects, ${candidates.length} candidate close approaches.`)
    console.info(`Window: ${windowStart.toISOString()} to ${windowEnd.toISOString()}; threshold: ${thresholdKm} km; step: ${stepSeconds} seconds.`)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown screening failure.'
    try {
      await prisma.screeningRun.update({
        where: { id: run.id },
        data: {
          status: 'FAILED',
          finishedAt: new Date(),
          failureMessage: message.slice(0, 2_000),
        },
      })
    } catch (recordingError) {
      throw new AggregateError([error, recordingError], 'Screening failed and its failure status could not be saved.')
    }
    throw error
  }
}

main()
  .catch(error => {
    console.error('Conjunction screening failed:', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
