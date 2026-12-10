export const DAY = 86_400_000
export const hour = 3_600_000
export const utc = (time: number) => new Date(time).toISOString().slice(11, 16)
export const date = (time: number) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short' }).format(time)
export const sci = (value: number) => value.toExponential(2).replace('e-', 'e−').replace('e+', 'e+')

export type SatelliteObjectType = 'Payload' | 'Debris' | 'Rocket body'
export type AssessmentLevel = 'Elevated' | 'Monitor' | 'Nominal' | 'Not assessed'

export interface SatelliteFixture {
  id: string
  name: string
  type: SatelliteObjectType
  orbit: string
  altitudeKm: number
  inclinationDeg: number
  periodMin: number
  epochUtc: string
  provenance: 'Illustrative fixture'
}

export interface PcAssessmentFixture {
  id: string
  candidateId: string
  probability: number
  method: '2D Gaussian'
  covariance: {
    frame: 'Encounter plane'
    sigmaXM: number
    sigmaYM: number
    correlation: 0
    provenance: 'Mock CDM fixture'
  }
  hardBodyRadiusM: number
  provenance: 'Mock CDM fixture'
}

export interface ConjunctionCandidateFixture {
  id: string
  day: number
  a: SatelliteFixture
  b: SatelliteFixture
  miss: number
  speed: number
  offset: number
  pcAssessment: PcAssessmentFixture | null
  level: AssessmentLevel
  radius: number
  provenance: 'Illustrative screening fixture'
}

export interface ScreeningRunFixture {
  id: string
  status: 'Completed'
  startedAtUtc: string
  durationSeconds: number
  horizonDays: number
  catalogObjectCount: number
  candidateCount: number
  assessedCandidateCount: number
  screeningThresholdKm: number
  orbitDataProvenance: 'Illustrative fixture'
  resultProvenance: 'Illustrative screening fixture'
}

// Names and identifiers are examples. All orbital values, encounters, and covariance inputs are fixtures.
export const objects: SatelliteFixture[] = [
  { id: '25544', name: 'ISS (ZARYA)', type: 'Payload', orbit: 'LEO', altitudeKm: 420, inclinationDeg: 51.6, periodMin: 92.9, epochUtc: '2026-12-10T00:00:00Z', provenance: 'Illustrative fixture' },
  { id: '40697', name: 'SENTINEL-2A', type: 'Payload', orbit: 'LEO', altitudeKm: 786, inclinationDeg: 98.6, periodMin: 100.6, epochUtc: '2026-12-10T00:00:00Z', provenance: 'Illustrative fixture' },
  { id: '56711', name: 'STARLINK-6221', type: 'Payload', orbit: 'LEO', altitudeKm: 550, inclinationDeg: 53.0, periodMin: 95.6, epochUtc: '2026-12-10T00:00:00Z', provenance: 'Illustrative fixture' },
  { id: '43013', name: 'NOAA 20', type: 'Payload', orbit: 'LEO', altitudeKm: 824, inclinationDeg: 98.7, periodMin: 101.2, epochUtc: '2026-12-10T00:00:00Z', provenance: 'Illustrative fixture' },
  { id: '43476', name: 'GRACE-FO 1', type: 'Payload', orbit: 'LEO', altitudeKm: 500, inclinationDeg: 89.0, periodMin: 94.6, epochUtc: '2026-12-10T00:00:00Z', provenance: 'Illustrative fixture' },
  { id: '39084', name: 'LANDSAT 8', type: 'Payload', orbit: 'LEO', altitudeKm: 705, inclinationDeg: 98.2, periodMin: 98.9, epochUtc: '2026-12-10T00:00:00Z', provenance: 'Illustrative fixture' },
  { id: '34362', name: 'COSMOS 2251 DEB', type: 'Debris', orbit: 'LEO', altitudeKm: 790, inclinationDeg: 74.0, periodMin: 100.7, epochUtc: '2026-12-10T00:00:00Z', provenance: 'Illustrative fixture' },
  { id: '30672', name: 'FENGYUN 1C DEB', type: 'Debris', orbit: 'LEO', altitudeKm: 850, inclinationDeg: 99.0, periodMin: 101.7, epochUtc: '2026-12-10T00:00:00Z', provenance: 'Illustrative fixture' },
  { id: '45100', name: 'SL-16 R/B', type: 'Rocket body', orbit: 'LEO', altitudeKm: 835, inclinationDeg: 71.0, periodMin: 101.4, epochUtc: '2026-12-10T00:00:00Z', provenance: 'Illustrative fixture' },
  { id: '33835', name: 'IRIDIUM 33 DEB', type: 'Debris', orbit: 'LEO', altitudeKm: 780, inclinationDeg: 86.4, periodMin: 100.5, epochUtc: '2026-12-10T00:00:00Z', provenance: 'Illustrative fixture' },
  { id: '37219', name: 'CZ-4B R/B', type: 'Rocket body', orbit: 'LEO', altitudeKm: 650, inclinationDeg: 98.0, periodMin: 97.7, epochUtc: '2026-12-10T00:00:00Z', provenance: 'Illustrative fixture' },
  { id: '39742', name: 'METEOR-M 2 DEB', type: 'Debris', orbit: 'LEO', altitudeKm: 825, inclinationDeg: 98.6, periodMin: 101.2, epochUtc: '2026-12-10T00:00:00Z', provenance: 'Illustrative fixture' },
]

const rows = [
  [0, 6, 0, 0.128, 14.62, 0.000241],
  [1, 7, 0, 0.346, 12.18, 0.0000387],
  [2, 8, 0, 0.782, 9.44, null],
  [3, 9, 1, 1.214, 13.07, 0.00000219],
  [4, 10, 1, 1.582, 7.85, null],
  [5, 11, 1, 0.622, 11.38, 0.0000184],
  [0, 7, 2, 1.918, 10.27, null],
  [3, 6, 3, 2.875, 8.45, 0.000000721],
  [1, 8, 4, 0.543, 12.04, 0.0000141],
  [4, 11, 4, 2.077, 9.52, null],
  [5, 10, 5, 3.124, 8.77, 0.000000378],
  [2, 9, 6, 1.993, 11.65, null],
] as const

export const screeningRun: ScreeningRunFixture = {
  id: 'SCR-DEMO-0471',
  status: 'Completed',
  startedAtUtc: '2026-12-10T20:00:00Z',
  durationSeconds: 42,
  horizonDays: 7,
  catalogObjectCount: objects.length,
  candidateCount: rows.length,
  assessedCandidateCount: rows.filter(([, , , , , probability]) => probability !== null).length,
  screeningThresholdKm: 5,
  orbitDataProvenance: 'Illustrative fixture',
  resultProvenance: 'Illustrative screening fixture',
}

export const pcAssessments: PcAssessmentFixture[] = rows.flatMap(([, , , , , probability], index) => {
  if (probability === null) return []
  const candidateId = `CJ-${1042 + index}`
  return [{
    id: `PCA-${1042 + index}`,
    candidateId,
    probability,
    method: '2D Gaussian',
    covariance: {
      frame: 'Encounter plane',
      sigmaXM: 75 + (index % 4) * 18,
      sigmaYM: 44 + (index % 3) * 12,
      correlation: 0,
      provenance: 'Mock CDM fixture',
    },
    hardBodyRadiusM: index === 0 ? 20 : 10,
    provenance: 'Mock CDM fixture',
  }]
})

const assessmentByCandidate = new Map(pcAssessments.map(assessment => [assessment.candidateId, assessment]))
export const events: ConjunctionCandidateFixture[] = rows.map(([a, b, day, miss, speed], index) => {
  const id = `CJ-${1042 + index}`
  const pcAssessment = assessmentByCandidate.get(id) ?? null
  const probability = pcAssessment?.probability ?? null
  const level: AssessmentLevel = probability === null ? 'Not assessed' : probability >= 0.0001 ? 'Elevated' : probability >= 0.00001 ? 'Monitor' : 'Nominal'
  return {
    id,
    day,
    a: objects[a],
    b: objects[b],
    miss,
    speed,
    offset: day * DAY + (2 + (index % 3) * 5) * hour + (18 + index * 3) * 60_000,
    pcAssessment,
    level,
    radius: pcAssessment?.hardBodyRadiusM ?? (index === 0 ? 20 : 10),
    provenance: 'Illustrative screening fixture' as const,
  }
}).sort((a, b) => a.offset - b.offset)
export type Encounter = ConjunctionCandidateFixture

export function tcaLabel(event: Encounter, snapshot: number | null) {
  if (snapshot !== null) return [date(snapshot + event.offset), `${utc(snapshot + event.offset)} UTC`]
  const hours = Math.floor(event.offset / hour)
  const minutes = Math.floor(event.offset % hour / 60_000)
  return [`+${hours}h ${minutes}m`, 'From session start']
}
export const method = '2D Gaussian'
export const source = 'Mock CDM fixture'

export function compare(miss: number, sx: number, sy: number, radius: number, seed: number) {
  // Midpoint quadrature of the Gaussian density in polar coordinates inside the hard-body disk.
  let integral = 0
  const dr = radius / 48, dt = 2 * Math.PI / 96
  for (let i = 0; i < 48; i++) {
    const r = (i + .5) * dr
    for (let j = 0; j < 96; j++) {
      const t = (j + .5) * dt
      integral += r * Math.exp(-.5 * (((r * Math.cos(t) - miss) / sx) ** 2 + (r * Math.sin(t) / sy) ** 2))
    }
  }
  let state = seed >>> 0
  const rand = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return (state + 1) / 4294967297
  }
  const n = 50_000
  let hits = 0
  for (let i = 0; i < n; i++) {
    const s = Math.sqrt(-2 * Math.log(rand())), t = 2 * Math.PI * rand()
    const x = miss + sx * s * Math.cos(t), y = sy * s * Math.sin(t)
    if (x * x + y * y <= radius * radius) hits++
  }
  return { analytic: Math.min(1, integral * dr * dt / (2 * Math.PI * sx * sy)), monte: hits / n, hits, n, upper: hits === 0 ? 1 - .05 ** (1 / n) : null }
}
