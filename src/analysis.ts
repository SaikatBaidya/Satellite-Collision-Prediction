export const DAY = 86_400_000
export const hour = 3_600_000
export const utc = (time: number) => new Date(time).toISOString().slice(11, 16)
export const date = (time: number) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short' }).format(time)
export const sci = (value: number) => value.toExponential(2).replace('e-', 'e−').replace('e+', 'e+')

export const objects = [
  { id: '25544', name: 'ISS (ZARYA)', type: 'Payload', orbit: 'LEO' },
  { id: '40697', name: 'SENTINEL-2A', type: 'Payload', orbit: 'LEO' },
  { id: '56711', name: 'STARLINK-6221', type: 'Payload', orbit: 'LEO' },
  { id: '43013', name: 'NOAA 20', type: 'Payload', orbit: 'LEO' },
  { id: '43476', name: 'GRACE-FO 1', type: 'Payload', orbit: 'LEO' },
  { id: '39084', name: 'LANDSAT 8', type: 'Payload', orbit: 'LEO' },
  { id: '34362', name: 'COSMOS 2251 DEB', type: 'Debris', orbit: 'LEO' },
  { id: '30672', name: 'FENGYUN 1C DEB', type: 'Debris', orbit: 'LEO' },
  { id: '45100', name: 'SL-16 R/B', type: 'Rocket body', orbit: 'LEO' },
  { id: '33835', name: 'IRIDIUM 33 DEB', type: 'Debris', orbit: 'LEO' },
  { id: '37219', name: 'CZ-4B R/B', type: 'Rocket body', orbit: 'LEO' },
  { id: '39742', name: 'METEOR-M 2 DEB', type: 'Debris', orbit: 'LEO' },
]
// Fictional encounter and covariance fixtures; object labels are examples, not live orbit data.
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
export const events = rows.map(([a, b, day, miss, speed, pc], index) => ({
  id: `CJ-${1042 + index}`, day, a: objects[a], b: objects[b], miss, speed, pc,
  offset: day * DAY + (2 + (index % 3) * 5) * hour + (18 + index * 3) * 60_000,
  level: pc === null ? 'Not assessed' : pc >= 0.0001 ? 'Elevated' : pc >= 0.00001 ? 'Monitor' : 'Nominal',
  radius: index === 0 ? 20 : 10,
})).sort((a, b) => a.offset - b.offset)
export type Encounter = typeof events[number]
export function tcaLabel(event: Encounter, snapshot: number | null) {
  if (snapshot !== null) return [date(snapshot + event.offset), `${utc(snapshot + event.offset)} UTC`]
  const hours = Math.floor(event.offset / hour)
  const minutes = Math.floor(event.offset % hour / 60_000)
  return [`+${hours}h ${minutes}m`, 'From session start']
}
export const method = '2D Gaussian'
export const source = 'Mock CDM'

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
