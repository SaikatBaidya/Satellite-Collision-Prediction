import assert from 'node:assert/strict'
import test from 'node:test'
import { events, screeningRun } from '../src/analysis.ts'
import {
  calculatePc2d,
  estimatePcMonteCarlo,
  projectTcaStatesToEncounterPlane,
} from '../src/lib/conjunction-probability.ts'
import type { Pc2dInput, StateAtTca } from '../src/lib/conjunction-probability.ts'

test('catalog screening fixtures do not invent Pc without covariance', () => {
  assert.equal(screeningRun.assessedCandidateCount, 0)
  assert.ok(events.every(event => event.pcAssessment === null && event.level === 'Not assessed'))
})

test('matches NASA CARA Foster 2D-Pc Omitron circular-HBR reference case', () => {
  const primary: StateAtTca = {
    position: [378.39559, 4305.721887, 5752.767554],
    velocity: [2.360800244, 5.580331936, -4.322349039],
    positionCovariance: [
      [44.5757544811362, 81.6751751052616, -67.8687662707124],
      [81.6751751052616, 158.453402956163, -128.616921644857],
      [-67.8687662707124, -128.616921644858, 105.490542562701],
    ],
  }
  const secondary: StateAtTca = {
    position: [374.5180598, 4307.560983, 5751.130418],
    velocity: [-5.388125081, -3.946827739, 3.322820358],
    positionCovariance: [
      [2.31067077720423, 1.69905293875632, -1.4170164577661],
      [1.69905293875632, 1.24957388457206, -1.04174164279599],
      [-1.4170164577661, -1.04174164279599, 0.869260558223714],
    ],
  }
  const expected = 2.70601573490125e-5
  const input = {
    ...projectTcaStatesToEncounterPlane(primary, secondary),
    hardBodyRadius: 0.020,
  }

  assert.ok(Math.abs(calculatePc2d(input) - expected) / expected < 0.001)
})

test('returns the exact centered isotropic Gaussian disk probability', () => {
  const sigma = 100
  const radius = 20
  const input: Pc2dInput = {
    mean: [0, 0],
    covariance: [[sigma * sigma, 0], [0, sigma * sigma]],
    hardBodyRadius: radius,
  }

  assert.ok(Math.abs(calculatePc2d(input) - (1 - Math.exp(-(radius * radius) / (2 * sigma * sigma)))) < 1e-9)
})

test('projects the combined position covariance onto the encounter plane', () => {
  const primary: StateAtTca = {
    position: [3, 0, 0],
    velocity: [0, 4, 0],
    positionCovariance: [[4, 0, 0], [0, 9, 0], [0, 0, 16]],
  }
  const secondary: StateAtTca = {
    position: [0, 0, 0],
    velocity: [0, 0, 0],
    positionCovariance: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  }

  assert.deepEqual(projectTcaStatesToEncounterPlane(primary, secondary), {
    mean: [3, 0],
    covariance: [[5, 0], [0, 17]],
  })
})

test('Monte Carlo is reproducible and agrees within its sampling interval', () => {
  const input: Pc2dInput = {
    mean: [20, -8],
    covariance: [[90 * 90, 0.35 * 90 * 60], [0.35 * 90 * 60, 60 * 60]],
    hardBodyRadius: 30,
  }
  const analytic = calculatePc2d(input)
  const first = estimatePcMonteCarlo(input, 250_000, 42)
  const second = estimatePcMonteCarlo(input, 250_000, 42)

  assert.deepEqual(first, second)
  assert.ok(analytic >= first.confidenceInterval95[0] && analytic <= first.confidenceInterval95[1])
})

test('rejects invalid covariance, zero relative speed, and invalid Monte Carlo trial counts', () => {
  assert.throws(() => calculatePc2d({
    mean: [0, 0],
    covariance: [[1, 2], [2, 1]],
    hardBodyRadius: 1,
  }), /positive definite/)

  const state: StateAtTca = {
    position: [1, 0, 0],
    velocity: [0, 0, 0],
    positionCovariance: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  }
  assert.throws(() => projectTcaStatesToEncounterPlane(state, { ...state, position: [0, 0, 0] }), /Relative velocity/)

  assert.throws(() => estimatePcMonteCarlo({
    mean: [0, 0],
    covariance: [[1, 0], [0, 1]],
    hardBodyRadius: 1,
  }, 0), /trials/)
})
