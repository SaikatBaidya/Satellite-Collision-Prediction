import { json2satrec, propagate, SatRecError, type OMMJsonObject } from 'satellite.js'
import { parseCelesTrakOmmElements } from './celestrak'

export interface Vector3 {
  x: number
  y: number
  z: number
}

export interface PropagatedState {
  position: Vector3
  velocity: Vector3
}

export interface ScreeningTarget {
  noradId: number
  name: string
  orbitElementSetId: string
  inputEpochUtc: string
  source: string
  sourceUrl: string
  responseSha256: string
  propagateAt: (time: Date) => PropagatedState
}

export interface ScreeningOptions {
  windowStart: Date
  windowEnd: Date
  stepSeconds: number
  thresholdKm: number
}

export interface ScreenedConjunction {
  primary: ScreeningTarget
  secondary: ScreeningTarget
  tca: Date
  missDistanceKm: number
  relativePositionXKm: number
  relativePositionYKm: number
  relativePositionZKm: number
  relativeVelocityXKmS: number
  relativeVelocityYKmS: number
  relativeVelocityZKmS: number
  relativeSpeedKmS: number
  provenance: {
    algorithm: string
    coordinateFrame: 'TEME'
    relativePositionConvention: 'secondary minus primary'
    relativeVelocityConvention: 'secondary minus primary'
    relativePositionUnit: 'km'
    relativeVelocityUnit: 'km/s'
    missDistanceUnit: 'km'
    sampleStepSeconds: number
    boundaryMinimum: boolean
    inputOrbitElementSetIds: string[]
    inputOrbitElementEpochsUtc: string[]
    sourceUrls: string[]
    responseSha256: string[]
  }
}

const algorithm = 'All-pairs uniform-time SGP4 scan with golden-section TCA refinement'

export function createCelesTrakPropagator(
  value: unknown,
  satellite: { noradId: number; name: string },
): (time: Date) => PropagatedState {
  const elements = parseCelesTrakOmmElements(value)
  if (elements.NORAD_CAT_ID !== satellite.noradId) {
    throw new Error(`Stored OMM NORAD ID ${elements.NORAD_CAT_ID} does not match satellite ${satellite.noradId}.`)
  }

  const omm: OMMJsonObject = {
    OBJECT_NAME: elements.OBJECT_NAME || satellite.name,
    OBJECT_ID: elements.OBJECT_ID ?? `NORAD-${satellite.noradId}`,
    EPOCH: elements.EPOCH,
    MEAN_MOTION: elements.MEAN_MOTION,
    ECCENTRICITY: elements.ECCENTRICITY,
    INCLINATION: elements.INCLINATION,
    RA_OF_ASC_NODE: elements.RA_OF_ASC_NODE,
    ARG_OF_PERICENTER: elements.ARG_OF_PERICENTER,
    MEAN_ANOMALY: elements.MEAN_ANOMALY,
    EPHEMERIS_TYPE: 0,
    CLASSIFICATION_TYPE: elements.CLASSIFICATION_TYPE ?? 'U',
    NORAD_CAT_ID: elements.NORAD_CAT_ID,
    ELEMENT_SET_NO: elements.ELEMENT_SET_NO ?? 0,
    REV_AT_EPOCH: elements.REV_AT_EPOCH ?? 0,
    BSTAR: elements.BSTAR ?? 0,
    MEAN_MOTION_DOT: elements.MEAN_MOTION_DOT ?? 0,
    MEAN_MOTION_DDOT: elements.MEAN_MOTION_DDOT ?? 0,
  }
  const satrec = json2satrec(omm)

  return (time: Date) => {
    const state = propagate(satrec, time)
    if (!state) {
      const errorName = SatRecError[satrec.error] ?? String(satrec.error)
      throw new Error(`SGP4 could not propagate NORAD ${satellite.noradId} at ${time.toISOString()} (${errorName}).`)
    }
    if (![state.position.x, state.position.y, state.position.z, state.velocity.x, state.velocity.y, state.velocity.z].every(Number.isFinite)) {
      throw new Error(`SGP4 returned a non-finite state for NORAD ${satellite.noradId} at ${time.toISOString()}.`)
    }

    return { position: state.position, velocity: state.velocity }
  }
}

export function screenConjunctions(
  targets: ScreeningTarget[],
  options: ScreeningOptions,
): ScreenedConjunction[] {
  const startMs = options.windowStart.getTime()
  const endMs = options.windowEnd.getTime()
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    throw new Error('The screening window must have a valid start and an end after the start.')
  }
  if (!Number.isFinite(options.stepSeconds) || options.stepSeconds <= 0) {
    throw new Error('The sample step must be a positive number of seconds.')
  }
  if (!Number.isFinite(options.thresholdKm) || options.thresholdKm <= 0) {
    throw new Error('The screening threshold must be a positive number of kilometres.')
  }
  if (targets.length < 2) throw new Error('At least two satellites are required for conjunction screening.')

  const sortedTargets = [...targets].sort((a, b) => a.noradId - b.noradId)
  if (new Set(sortedTargets.map(target => target.noradId)).size !== sortedTargets.length) {
    throw new Error('Screening targets must have unique NORAD IDs.')
  }

  const times = createSampleTimes(options.windowStart, options.windowEnd, options.stepSeconds)
  const states = sortedTargets.map(target => times.map(time => target.propagateAt(time)))
  const candidates: ScreenedConjunction[] = []

  for (let primaryIndex = 0; primaryIndex < sortedTargets.length - 1; primaryIndex++) {
    const primary = sortedTargets[primaryIndex]
    const primaryStates = states[primaryIndex]

    for (let secondaryIndex = primaryIndex + 1; secondaryIndex < sortedTargets.length; secondaryIndex++) {
      const secondary = sortedTargets[secondaryIndex]
      const secondaryStates = states[secondaryIndex]
      const distancesSquared = times.map((_, sampleIndex) =>
        distanceSquared(primaryStates[sampleIndex].position, secondaryStates[sampleIndex].position),
      )

      for (const sampleIndex of findLocalMinimumIndices(distancesSquared)) {
        const leftIndex = Math.max(0, sampleIndex - 1)
        const rightIndex = Math.min(times.length - 1, sampleIndex + 1)
        const leftMs = times[leftIndex].getTime()
        const rightMs = times[rightIndex].getTime()
        const distanceAt = (timeMs: number) => distanceSquared(
          primary.propagateAt(new Date(timeMs)).position,
          secondary.propagateAt(new Date(timeMs)).position,
        )
        const isBoundaryMinimum = sampleIndex === 0 || sampleIndex === times.length - 1
        const tcaMs = isBoundaryMinimum ? times[sampleIndex].getTime() : minimize(distanceAt, leftMs, rightMs)
        const tca = new Date(tcaMs)
        const primaryState = primary.propagateAt(tca)
        const secondaryState = secondary.propagateAt(tca)
        const relativePosition = subtract(secondaryState.position, primaryState.position)
        const relativeVelocity = subtract(secondaryState.velocity, primaryState.velocity)
        const missDistanceKm = magnitude(relativePosition)

        if (missDistanceKm > options.thresholdKm) continue

        candidates.push({
          primary,
          secondary,
          tca,
          missDistanceKm,
          relativePositionXKm: relativePosition.x,
          relativePositionYKm: relativePosition.y,
          relativePositionZKm: relativePosition.z,
          relativeVelocityXKmS: relativeVelocity.x,
          relativeVelocityYKmS: relativeVelocity.y,
          relativeVelocityZKmS: relativeVelocity.z,
          relativeSpeedKmS: magnitude(relativeVelocity),
          provenance: {
            algorithm,
            coordinateFrame: 'TEME',
            relativePositionConvention: 'secondary minus primary',
            relativeVelocityConvention: 'secondary minus primary',
            relativePositionUnit: 'km',
            relativeVelocityUnit: 'km/s',
            missDistanceUnit: 'km',
            sampleStepSeconds: options.stepSeconds,
            boundaryMinimum: isBoundaryMinimum,
            inputOrbitElementSetIds: [primary.orbitElementSetId, secondary.orbitElementSetId],
            inputOrbitElementEpochsUtc: [primary.inputEpochUtc, secondary.inputEpochUtc],
            sourceUrls: [primary.sourceUrl, secondary.sourceUrl],
            responseSha256: [primary.responseSha256, secondary.responseSha256],
          },
        })
      }
    }
  }

  return candidates.sort((a, b) =>
    a.tca.getTime() - b.tca.getTime() || a.primary.noradId - b.primary.noradId || a.secondary.noradId - b.secondary.noradId,
  )
}

function createSampleTimes(start: Date, end: Date, stepSeconds: number) {
  const startMs = start.getTime()
  const endMs = end.getTime()
  const stepMs = stepSeconds * 1_000
  const times = [new Date(startMs)]
  for (let timeMs = startMs + stepMs; timeMs < endMs; timeMs += stepMs) {
    times.push(new Date(timeMs))
  }
  if (times[times.length - 1].getTime() !== endMs) times.push(new Date(endMs))
  return times
}

function findLocalMinimumIndices(values: number[]) {
  const indices: number[] = []
  for (let index = 0; index < values.length; index++) {
    const isMinimum = index === 0
      ? values[index] < values[index + 1]
      : index === values.length - 1
        ? values[index] < values[index - 1]
        : values[index] <= values[index - 1] && values[index] < values[index + 1]
    if (isMinimum) indices.push(index)
  }
  return indices
}

function minimize(fn: (timeMs: number) => number, lower: number, upper: number) {
  if (lower === upper) return lower
  const ratio = (Math.sqrt(5) - 1) / 2
  let left = lower
  let right = upper
  let x1 = right - ratio * (right - left)
  let x2 = left + ratio * (right - left)
  let f1 = fn(x1)
  let f2 = fn(x2)

  for (let iteration = 0; iteration < 32; iteration++) {
    if (f1 <= f2) {
      right = x2
      x2 = x1
      f2 = f1
      x1 = right - ratio * (right - left)
      f1 = fn(x1)
    } else {
      left = x1
      x1 = x2
      f1 = f2
      x2 = left + ratio * (right - left)
      f2 = fn(x2)
    }
  }

  return (left + right) / 2
}

function subtract(a: Vector3, b: Vector3): Vector3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }
}

function distanceSquared(a: Vector3, b: Vector3) {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2
}

function magnitude(vector: Vector3) {
  return Math.sqrt(vector.x ** 2 + vector.y ** 2 + vector.z ** 2)
}
