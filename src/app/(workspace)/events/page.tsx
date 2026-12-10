import { Events } from '@/App'
import { prisma } from '@/lib/db'
import type { Prisma } from '@/generated/prisma/client'

export const metadata = { title: 'Conjunction events' }
export const dynamic = 'force-dynamic'

function sampleStepSeconds(settings: Prisma.JsonValue) {
  if (typeof settings !== 'object' || settings === null || Array.isArray(settings)) return null
  const value = settings.sampleStepSeconds
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function settingString(settings: Prisma.JsonValue, key: string) {
  if (typeof settings !== 'object' || settings === null || Array.isArray(settings)) return null
  const value = settings[key]
  return typeof value === 'string' ? value : null
}

export default async function Page() {
  const run = await prisma.screeningRun.findFirst({
    where: { status: 'COMPLETED' },
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    select: {
      id: true,
      windowStart: true,
      windowEnd: true,
      distanceThresholdKm: true,
      propagator: true,
      propagatorSettings: true,
      _count: { select: { candidates: true, inputElementSets: true } },
      candidates: {
        orderBy: [{ tca: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          tca: true,
          missDistanceKm: true,
          relativePositionXKm: true,
          relativePositionYKm: true,
          relativePositionZKm: true,
          relativeVelocityXKmS: true,
          relativeVelocityYKmS: true,
          relativeVelocityZKmS: true,
          relativeSpeedKmS: true,
          primarySatellite: { select: { noradId: true, name: true, objectType: true } },
          secondarySatellite: { select: { noradId: true, name: true, objectType: true } },
        },
      },
    },
  })

  return <Events run={run ? {
    id: run.id,
    windowStartUtc: run.windowStart.toISOString(),
    windowEndUtc: run.windowEnd.toISOString(),
    distanceThresholdKm: run.distanceThresholdKm,
    propagator: run.propagator,
    method: settingString(run.propagatorSettings, 'algorithm'),
    sampleStepSeconds: sampleStepSeconds(run.propagatorSettings),
    candidateCount: run._count.candidates,
    inputElementSetCount: run._count.inputElementSets,
    candidates: run.candidates.map(candidate => ({
      id: candidate.id,
      tcaUtc: candidate.tca.toISOString(),
      missDistanceKm: candidate.missDistanceKm,
      relativePositionXKm: candidate.relativePositionXKm,
      relativePositionYKm: candidate.relativePositionYKm,
      relativePositionZKm: candidate.relativePositionZKm,
      relativeVelocityXKmS: candidate.relativeVelocityXKmS,
      relativeVelocityYKmS: candidate.relativeVelocityYKmS,
      relativeVelocityZKmS: candidate.relativeVelocityZKmS,
      relativeSpeedKmS: candidate.relativeSpeedKmS,
      primarySatellite: candidate.primarySatellite,
      secondarySatellite: candidate.secondarySatellite,
    })),
  } : null} />
}
