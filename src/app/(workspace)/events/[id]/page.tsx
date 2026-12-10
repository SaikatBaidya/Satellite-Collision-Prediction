import { notFound } from 'next/navigation'
import { Detail, PersistedCandidateDetail } from '@/App'
import type { Prisma } from '@/generated/prisma/client'
import { events } from '@/analysis'
import { prisma } from '@/lib/db'

export const dynamic = 'force-dynamic'

export function generateStaticParams() {
  return events.map(({ id }) => ({ id }))
}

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

export async function generateMetadata({ params }: PageProps<'/events/[id]'>) {
  const { id } = await params
  return { title: `Encounter ${id}` }
}

export default async function Page({ params }: PageProps<'/events/[id]'>) {
  const { id } = await params
  const fixture = events.find(event => event.id === id)
  if (fixture) return <Detail event={fixture} />

  const candidate = await prisma.conjunctionCandidate.findUnique({
    where: { id },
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
      screeningRun: {
        select: {
          id: true,
          windowStart: true,
          windowEnd: true,
          distanceThresholdKm: true,
          propagator: true,
          propagatorSettings: true,
          inputElementSets: {
            select: {
              orbitElementSet: {
                select: {
                  id: true,
                  satelliteId: true,
                  epoch: true,
                  source: true,
                  sourceUrl: true,
                  retrievedAt: true,
                  responseSha256: true,
                },
              },
            },
          },
        },
      },
    },
  })

  if (!candidate) notFound()

  const targetIds = new Set([candidate.primarySatellite.noradId, candidate.secondarySatellite.noradId])
  const inputElementSets = candidate.screeningRun.inputElementSets
    .map(input => input.orbitElementSet)
    .filter(input => targetIds.has(input.satelliteId))
    .map(input => ({
      id: input.id,
      satelliteId: input.satelliteId,
      epochUtc: input.epoch.toISOString(),
      source: input.source,
      sourceUrl: input.sourceUrl,
      retrievedAtUtc: input.retrievedAt.toISOString(),
      responseSha256: input.responseSha256,
    }))

  return <PersistedCandidateDetail candidate={{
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
    screeningRun: {
      id: candidate.screeningRun.id,
      windowStartUtc: candidate.screeningRun.windowStart.toISOString(),
      windowEndUtc: candidate.screeningRun.windowEnd.toISOString(),
      distanceThresholdKm: candidate.screeningRun.distanceThresholdKm,
      propagator: candidate.screeningRun.propagator,
      method: settingString(candidate.screeningRun.propagatorSettings, 'algorithm'),
      sampleStepSeconds: sampleStepSeconds(candidate.screeningRun.propagatorSettings),
    },
    inputElementSets,
  }} />
}
