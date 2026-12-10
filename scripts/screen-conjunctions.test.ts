import assert from 'node:assert/strict'
import test from 'node:test'
import { createCelesTrakPropagator, screenConjunctions } from '../src/lib/conjunction-screening'

const omm = {
  OBJECT_NAME: 'TEST SATELLITE',
  OBJECT_ID: '2004-049A',
  EPOCH: '2025-03-26T05:19:34.116960Z',
  MEAN_MOTION: 15.00555103,
  ECCENTRICITY: 0.000583,
  INCLINATION: 98.3164,
  RA_OF_ASC_NODE: 103.8411,
  ARG_OF_PERICENTER: 20.5667,
  MEAN_ANOMALY: 339.5789,
  EPHEMERIS_TYPE: 0,
  CLASSIFICATION_TYPE: 'U',
  NORAD_CAT_ID: 28492,
  ELEMENT_SET_NO: 999,
  REV_AT_EPOCH: 8655,
  BSTAR: 0.00048021,
  MEAN_MOTION_DOT: 0.00005995,
  MEAN_MOTION_DDOT: 0,
}

function makeTarget(
  noradId: number,
  propagateAt: (time: Date) => { position: { x: number; y: number; z: number }; velocity: { x: number; y: number; z: number } },
) {
  return {
    noradId,
    name: `TEST ${noradId}`,
    orbitElementSetId: `element-${noradId}`,
    inputEpochUtc: '2025-12-31T23:59:00.000Z',
    source: 'CelesTrak GP',
    sourceUrl: 'https://celestrak.org/test.csv',
    responseSha256: `hash-${noradId}`,
    propagateAt,
  }
}

test('propagates a validated CelesTrak OMM record through satellite.js SGP4', () => {
  const propagateAt = createCelesTrakPropagator(omm, { noradId: 28492, name: 'TEST SATELLITE' })
  const state = propagateAt(new Date('2025-03-26T05:20:00Z'))
  const radiusKm = Math.hypot(state.position.x, state.position.y, state.position.z)
  const speedKmS = Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z)

  assert.ok(radiusKm > 6_000 && radiusKm < 8_000)
  assert.ok(speedKmS > 6 && speedKmS < 9)
})

test('supplies safe defaults for optional OMM fields omitted by the source', () => {
  const sparseOmm = {
    ...omm,
    OBJECT_ID: null,
    CLASSIFICATION_TYPE: undefined,
    ELEMENT_SET_NO: undefined,
    REV_AT_EPOCH: undefined,
    BSTAR: undefined,
    MEAN_MOTION_DOT: undefined,
    MEAN_MOTION_DDOT: undefined,
  }
  const propagateAt = createCelesTrakPropagator(sparseOmm, { noradId: 28492, name: 'TEST SATELLITE' })
  const state = propagateAt(new Date('2025-03-26T05:20:00Z'))

  assert.ok(Number.isFinite(state.position.x))
  assert.ok(Number.isFinite(state.velocity.x))
})

test('finds and refines a close approach using the full pairwise scan', () => {
  const start = new Date('2026-01-01T00:00:00Z')
  const secondsFromStart = (time: Date) => (time.getTime() - start.getTime()) / 1_000
  const primary = makeTarget(100, () => ({
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
  }))
  const secondary = makeTarget(200, time => ({
    position: { x: 10 - 2 * secondsFromStart(time), y: 0.25, z: 0 },
    velocity: { x: -2, y: 0, z: 0 },
  }))

  const [candidate] = screenConjunctions([secondary, primary], {
    windowStart: start,
    windowEnd: new Date(start.getTime() + 10_000),
    stepSeconds: 5,
    thresholdKm: 0.5,
  })

  assert.ok(candidate)
  assert.equal(candidate.primary.noradId, 100)
  assert.equal(candidate.secondary.noradId, 200)
  assert.ok(Math.abs(candidate.tca.getTime() - (start.getTime() + 5_000)) < 10)
  assert.ok(Math.abs(candidate.relativePositionXKm) < 0.001)
  assert.equal(candidate.relativePositionYKm, 0.25)
  assert.equal(candidate.relativePositionZKm, 0)
  assert.equal(candidate.missDistanceKm, 0.25)
  assert.equal(candidate.relativeVelocityXKmS, -2)
  assert.equal(candidate.relativeSpeedKmS, 2)
  assert.deepEqual(candidate.provenance.inputOrbitElementSetIds, ['element-100', 'element-200'])
  assert.deepEqual(candidate.provenance.inputOrbitElementEpochsUtc, [
    '2025-12-31T23:59:00.000Z',
    '2025-12-31T23:59:00.000Z',
  ])
  assert.equal(candidate.provenance.relativePositionConvention, 'secondary minus primary')
})

test('preserves exact TCA when the closest approach is at a screening-window boundary', () => {
  const start = new Date('2026-01-01T00:00:00Z')
  const primary = makeTarget(100, () => ({
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
  }))
  const secondary = makeTarget(200, time => ({
    position: { x: time.getTime() - start.getTime(), y: 0, z: 0 },
    velocity: { x: 1, y: 0, z: 0 },
  }))

  const [candidate] = screenConjunctions([primary, secondary], {
    windowStart: start,
    windowEnd: new Date(start.getTime() + 10_000),
    stepSeconds: 5,
    thresholdKm: 1,
  })

  assert.ok(candidate)
  assert.equal(candidate.tca.toISOString(), start.toISOString())
  assert.equal(candidate.provenance.boundaryMinimum, true)
})

test('records multiple local minima and excludes passes above the distance threshold', () => {
  const start = new Date('2026-01-01T00:00:00Z')
  const secondsFromStart = (time: Date) => (time.getTime() - start.getTime()) / 1_000
  const primary = makeTarget(100, () => ({
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
  }))
  const secondary = makeTarget(200, time => {
    const seconds = secondsFromStart(time)
    return {
      position: { x: (seconds - 2.5) * (seconds - 7.5), y: 0, z: 0 },
      velocity: { x: 2 * seconds - 10, y: 0, z: 0 },
    }
  })
  const options = {
    windowStart: start,
    windowEnd: new Date(start.getTime() + 10_000),
    stepSeconds: 2.5,
    thresholdKm: 0.1,
  }

  const candidates = screenConjunctions([primary, secondary], options)
  const excluded = screenConjunctions([
    primary,
    makeTarget(300, time => ({
      position: { x: 10 - 2 * secondsFromStart(time), y: 2, z: 0 },
      velocity: { x: -2, y: 0, z: 0 },
    })),
  ], { ...options, thresholdKm: 1 })

  assert.equal(candidates.length, 2)
  assert.ok(Math.abs(candidates[0].tca.getTime() - (start.getTime() + 2_500)) < 10)
  assert.ok(Math.abs(candidates[1].tca.getTime() - (start.getTime() + 7_500)) < 10)
  assert.equal(excluded.length, 0)
})

test('rejects mismatched catalog IDs and invalid screening windows', () => {
  assert.throws(() => createCelesTrakPropagator(omm, { noradId: 1, name: 'WRONG ID' }), /does not match satellite/)
  assert.throws(() => screenConjunctions([], {
    windowStart: new Date('2026-01-01T00:00:00Z'),
    windowEnd: new Date('2026-01-01T01:00:00Z'),
    stepSeconds: 60,
    thresholdKm: 10,
  }), /At least two satellites/)
})
