export type Vector3 = readonly [number, number, number]
export type Matrix2 = readonly [readonly [number, number], readonly [number, number]]
export type Matrix3 = readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
]

export interface StateAtTca {
  position: Vector3
  velocity: Vector3
  positionCovariance: Matrix3
}

export interface EncounterPlaneDistribution {
  mean: readonly [number, number]
  covariance: Matrix2
}

export interface Pc2dInput extends EncounterPlaneDistribution {
  hardBodyRadius: number
}

export interface MonteCarloPcResult {
  probability: number
  hits: number
  trials: number
  confidenceInterval95: readonly [number, number]
}

const SQRT_TWO = Math.sqrt(2)
const TWO_PI = 2 * Math.PI

function dot(a: Vector3, b: Vector3) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function subtract(a: Vector3, b: Vector3): Vector3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

function cross(a: Vector3, b: Vector3): Vector3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
}

function unit(vector: Vector3, label: string): Vector3 {
  const magnitude = Math.hypot(...vector)
  if (!Number.isFinite(magnitude) || magnitude === 0) {
    throw new Error(`${label} must have nonzero magnitude.`)
  }
  return [vector[0] / magnitude, vector[1] / magnitude, vector[2] / magnitude]
}

function validatePositionCovariance(matrix: Matrix3, label: string) {
  if (matrix.length !== 3 || matrix.some(row => row.length !== 3)) {
    throw new Error(`${label} must be a 3 × 3 position covariance matrix.`)
  }
  const scale = Math.max(...matrix.flat().map(Math.abs))
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3; column++) {
      const value = matrix[row][column]
      if (!Number.isFinite(value)) throw new Error(`${label} must contain only finite values.`)
      const mirror = matrix[column][row]
      const tolerance = 1e-10 * scale
      if (Math.abs(value - mirror) > tolerance) throw new Error(`${label} must be symmetric.`)
    }
  }
}

export function projectTcaStatesToEncounterPlane(primary: StateAtTca, secondary: StateAtTca): EncounterPlaneDistribution {
  validatePositionCovariance(primary.positionCovariance, 'Primary position covariance')
  validatePositionCovariance(secondary.positionCovariance, 'Secondary position covariance')

  const relativePosition = subtract(primary.position, secondary.position)
  const relativeVelocity = subtract(primary.velocity, secondary.velocity)
  const alongTrack = unit(relativeVelocity, 'Relative velocity')
  const planeNormal = unit(cross(relativePosition, relativeVelocity), 'Relative position cross relative velocity')
  const missAxis = unit(cross(alongTrack, planeNormal), 'Encounter-plane miss axis')

  const mean: [number, number] = [dot(relativePosition, missAxis), dot(relativePosition, planeNormal)]
  const combinedPositionCovariance = Array.from({ length: 3 }, (_, row) =>
    Array.from({ length: 3 }, (_, column) =>
      primary.positionCovariance[row][column] + secondary.positionCovariance[row][column],
    ),
  )
  const project = (left: Vector3, right: Vector3) => {
    let value = 0
    for (let row = 0; row < 3; row++) {
      for (let column = 0; column < 3; column++) {
        value += left[row] * combinedPositionCovariance[row][column] * right[column]
      }
    }
    return value
  }
  const covariance: Matrix2 = [
    [project(missAxis, missAxis), project(missAxis, planeNormal)],
    [project(planeNormal, missAxis), project(planeNormal, planeNormal)],
  ]

  return { mean, covariance }
}

function validatePcInput(input: Pc2dInput) {
  if (!Number.isFinite(input.hardBodyRadius) || input.hardBodyRadius < 0) {
    throw new Error('Hard-body radius must be a finite, non-negative value.')
  }
  if (!Array.isArray(input.mean) || input.mean.length !== 2 || input.mean.some(value => !Number.isFinite(value))) {
    throw new Error('Encounter-plane mean must contain two finite values.')
  }
  if (!Array.isArray(input.covariance) || input.covariance.length !== 2 || input.covariance.some(row => row.length !== 2)) {
    throw new Error('Encounter-plane covariance must be a 2 × 2 matrix.')
  }
  const [[xx, xy], [yx, yy]] = input.covariance
  if (![xx, xy, yx, yy].every(Number.isFinite)) {
    throw new Error('Encounter-plane covariance must contain only finite values.')
  }
  const symmetryTolerance = 1e-10 * Math.max(Math.abs(xx), Math.abs(xy), Math.abs(yx), Math.abs(yy))
  if (Math.abs(xy - yx) > symmetryTolerance) {
    throw new Error('Encounter-plane covariance must be symmetric.')
  }
  const determinant = xx * yy - xy * xy
  if (xx <= 0 || yy <= 0 || determinant <= 0 || !Number.isFinite(determinant)) {
    throw new Error('Encounter-plane covariance must be positive definite.')
  }
}

function complementaryErrorFunction(value: number) {
  const absolute = Math.abs(value)
  const t = 1 / (1 + 0.5 * absolute)
  const tail = t * Math.exp(
    -absolute * absolute - 1.26551223
      + t * (1.00002368
      + t * (0.37409196
      + t * (0.09678418
      + t * (-0.18628806
      + t * (0.27886807
      + t * (-1.13520398
      + t * (1.48851587
      + t * (-0.82215223
      + t * 0.17087277)))))))),
  )
  return value >= 0 ? tail : 2 - tail
}

function normalCdfDifference(lower: number, upper: number) {
  if (lower >= upper) return 0
  if (lower >= 0) {
    return 0.5 * (complementaryErrorFunction(lower / SQRT_TWO) - complementaryErrorFunction(upper / SQRT_TWO))
  }
  if (upper <= 0) {
    return 0.5 * (complementaryErrorFunction(-upper / SQRT_TWO) - complementaryErrorFunction(-lower / SQRT_TWO))
  }
  return 1 - 0.5 * complementaryErrorFunction(upper / SQRT_TWO) - 0.5 * complementaryErrorFunction(-lower / SQRT_TWO)
}

function adaptiveSimpson(
  fn: (x: number) => number,
  left: number,
  right: number,
  leftValue: number,
  middleValue: number,
  rightValue: number,
  whole: number,
  tolerance: number,
  depth: number,
): number {
  const middle = (left + right) / 2
  const leftMiddle = (left + middle) / 2
  const rightMiddle = (middle + right) / 2
  const leftMiddleValue = fn(leftMiddle)
  const rightMiddleValue = fn(rightMiddle)
  const leftArea = (middle - left) * (leftValue + 4 * leftMiddleValue + middleValue) / 6
  const rightArea = (right - middle) * (middleValue + 4 * rightMiddleValue + rightValue) / 6
  const difference = leftArea + rightArea - whole
  if (depth === 0 || Math.abs(difference) <= 15 * tolerance) {
    return leftArea + rightArea + difference / 15
  }
  return adaptiveSimpson(fn, left, middle, leftValue, leftMiddleValue, middleValue, leftArea, tolerance / 2, depth - 1)
    + adaptiveSimpson(fn, middle, right, middleValue, rightMiddleValue, rightValue, rightArea, tolerance / 2, depth - 1)
}

export function calculatePc2d(input: Pc2dInput): number {
  validatePcInput(input)
  if (input.hardBodyRadius === 0) return 0

  const [[varianceX, covarianceXY], [, varianceY]] = input.covariance
  const sigmaX = Math.sqrt(varianceX)
  const conditionalVariance = varianceY - covarianceXY * covarianceXY / varianceX
  const conditionalSigma = Math.sqrt(conditionalVariance)
  const conditionalSlope = covarianceXY / varianceX
  const [meanX, meanY] = input.mean
  const marginalNormalization = 1 / (Math.sqrt(TWO_PI) * sigmaX)
  const radius = input.hardBodyRadius

  const integrand = (angle: number) => {
    const cosine = Math.cos(angle)
    if (cosine <= 0) return 0
    const x = radius * Math.sin(angle)
    const halfHeight = radius * cosine
    const standardizedX = (x - meanX) / sigmaX
    const marginalDensity = marginalNormalization * Math.exp(-0.5 * standardizedX * standardizedX)
    const conditionalMean = meanY + conditionalSlope * (x - meanX)
    const conditionalProbability = normalCdfDifference(
      (-halfHeight - conditionalMean) / conditionalSigma,
      (halfHeight - conditionalMean) / conditionalSigma,
    )
    return radius * cosine * marginalDensity * conditionalProbability
  }

  const left = -Math.PI / 2
  const right = Math.PI / 2
  const middle = 0
  const leftValue = integrand(left)
  const middleValue = integrand(middle)
  const rightValue = integrand(right)
  const initialArea = (right - left) * (leftValue + 4 * middleValue + rightValue) / 6
  const probability = adaptiveSimpson(integrand, left, right, leftValue, middleValue, rightValue, initialArea, 1e-13, 24)
  return Math.min(1, Math.max(0, probability))
}

function seededRandom(seed: number) {
  let state = seed >>> 0
  if (state === 0) state = 0x9e3779b9
  return () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 0x1_0000_0000
  }
}

function wilsonInterval(hits: number, trials: number): readonly [number, number] {
  const z = 1.959963984540054
  const probability = hits / trials
  const denominator = 1 + z * z / trials
  const center = (probability + z * z / (2 * trials)) / denominator
  const halfWidth = z * Math.sqrt((probability * (1 - probability) + z * z / (4 * trials)) / trials) / denominator
  return [Math.max(0, center - halfWidth), Math.min(1, center + halfWidth)]
}

export function estimatePcMonteCarlo(input: Pc2dInput, trials = 100_000, seed = 7021): MonteCarloPcResult {
  validatePcInput(input)
  if (!Number.isSafeInteger(trials) || trials < 1 || trials > 2_000_000) {
    throw new Error('Monte Carlo trials must be an integer from 1 to 2,000,000.')
  }
  if (!Number.isSafeInteger(seed)) throw new Error('Monte Carlo seed must be a safe integer.')

  const [[varianceX, covarianceXY], [, varianceY]] = input.covariance
  const lowerXX = Math.sqrt(varianceX)
  const lowerYX = covarianceXY / lowerXX
  const lowerYY = Math.sqrt(varianceY - lowerYX * lowerYX)
  const random = seededRandom(seed)
  let spareNormal: number | null = null
  const standardNormal = () => {
    if (spareNormal !== null) {
      const value = spareNormal
      spareNormal = null
      return value
    }
    const radius = Math.sqrt(-2 * Math.log(Math.max(Number.MIN_VALUE, random())))
    const angle = TWO_PI * random()
    spareNormal = radius * Math.sin(angle)
    return radius * Math.cos(angle)
  }

  let hits = 0
  const [meanX, meanY] = input.mean
  for (let index = 0; index < trials; index++) {
    const normalX = standardNormal()
    const normalY = standardNormal()
    const x = meanX + lowerXX * normalX
    const y = meanY + lowerYX * normalX + lowerYY * normalY
    if (x * x + y * y <= input.hardBodyRadius * input.hardBodyRadius) hits++
  }

  return {
    probability: hits / trials,
    hits,
    trials,
    confidenceInterval95: wilsonInterval(hits, trials),
  }
}
