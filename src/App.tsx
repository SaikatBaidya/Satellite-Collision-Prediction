'use client'

import { usePathname } from 'next/navigation'
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { date, DAY, events, method, objects, sci, screeningRun, source, tcaLabel, utc } from './analysis'
import type { Encounter } from './analysis'
import { heroPoster, heroVideoUrl } from './hero-media'
import { calculatePc2d, estimatePcMonteCarlo } from './lib/conjunction-probability'
import type { Pc2dInput } from './lib/conjunction-probability'

const icons = {
  orbit: 'M21 12a9 9 0 1 1-9-9m9 9a9 9 0 0 0-9-9m9 9h-4m-5-9v4m7 10-3-3m-9 5 3-3M3 12h4m5 9v-4m-6-11 3 3m5 3a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  grid: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  list: 'M8 5h13M8 12h13M8 19h13M3 5h.01M3 12h.01M3 19h.01',
  flask: 'M9 3h6m-5 0v7l-6 9a1 1 0 0 0 1 2h14a1 1 0 0 0 1-2l-6-9V3M7 15h10',
  satellite: 'm13 7 4 4-6 6-4-4zm-2 2L7 5 3 9l4 4m6 4 4 4 4-4-4-4m0-6 3-3m-3 0h3v3',
  book: 'M4 4h6a2 2 0 0 1 2 2v15a4 4 0 0 0-4-3H4zm16 0h-6a2 2 0 0 0-2 2v15a4 4 0 0 1 4-3h4z',
  info: 'M12 11v5m0-8h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  alert: 'M12 9v4m0 4h.01M10.3 4 2 18a1.4 1.4 0 0 0 1.2 2h17.6a1.4 1.4 0 0 0 1.2-2L13.7 4a2 2 0 0 0-3.4 0Z',
  target: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Zm-5 0a5 5 0 1 1-10 0 5 5 0 0 1 10 0Zm-5 0h.01',
  clock: 'M12 7v5l3 2m7-2a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  database: 'M21 5c0 2-4 4-9 4S3 7 3 5s4-3 9-3 9 1 9 3ZM3 5v14c0 2 4 3 9 3s9-1 9-3V5M3 12c0 2 4 3 9 3s9-1 9-3',
  trend: 'M3 19V5m0 14h18M6 15l5-5 4 2 6-6m-4 0h4v4',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  chevron: 'm9 6 6 6-6 6',
  back: 'M20 12H5m6 6-6-6 6-6',
  check: 'm5 12 4 4L19 6',
  search: 'm20 20-4-4m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'm6 6 12 12M18 6 6 18',
  layers: 'm12 3 9 5-9 5-9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5',
  refresh: 'M20 7v5h-5M4 17v-5h5m-4 0a7 7 0 0 1 12-5l3 5m-16 0 3 5a7 7 0 0 0 12-5',
  pause: 'M9 5H6v14h3zm9 0h-3v14h3z',
  play: 'm8 5 12 7-12 7z',
}
type IconName = keyof typeof icons
function Icon({ name, size = 18, className = '' }: { name: IconName; size?: number; className?: string }) {
  return <svg aria-hidden="true" className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]} /></svg>
}

const nav = [
  { id: 'overview', label: 'Overview', icon: 'grid' },
  { id: 'events', label: 'Conjunction events', icon: 'list' },
  { id: 'lab', label: 'Scenario lab', icon: 'flask' },
  { id: 'catalogue', label: 'Satellite catalogue', icon: 'satellite' },
  { id: 'methodology', label: 'Methodology', icon: 'book' },
] as const
type View = 'home' | typeof nav[number]['id']
const viewLink = (view: View) => view === 'home' ? '/' : `/${view}/`
const eventLink = (id: string) => `${viewLink('events')}${id}/`
const headerNav = [
  { id: 'overview', label: 'Overview', href: viewLink('overview') },
  { id: 'events', label: 'Events', href: viewLink('events') },
  { id: 'example', label: 'Example encounter', href: eventLink(events[0].id) },
  { id: 'lab', label: 'Scenario lab', href: viewLink('lab') },
  { id: 'catalogue', label: 'Catalogue', href: viewLink('catalogue') },
  { id: 'methodology', label: 'Methodology', href: viewLink('methodology') },
] as const

const defaultFilters = { query: '', level: 'All assessments', sort: 'Earliest TCA' }
const WorkspaceContext = createContext<{
  snapshot: number | null
  now: number | null
  filters: typeof defaultFilters
  setFilters: (filters: typeof defaultFilters) => void
  showRun: () => void
} | null>(null)

function useWorkspace() {
  const workspace = useContext(WorkspaceContext)
  if (!workspace) throw new Error('Expected a workspace layout')
  return workspace
}
const panel = 'rounded-lg border border-edge bg-panel min-w-0'
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-edge bg-panel px-3.5 text-sm font-medium whitespace-nowrap hover:border-muted hover:bg-raised'
const input = 'min-h-11 rounded-md border border-edge bg-base px-3 text-sm text-ink'
const muted = 'text-sm text-muted'
const chartText = 'fill-muted font-mono text-[12px]'

function Badge({ level }: { level: string }) {
  const styles = level === 'Elevated' ? 'text-[#ff9fa8] bg-[#382431] border-[#65404d]' : level === 'Monitor' ? 'text-[#f8ce80] bg-[#352d22] border-[#574832]' : level === 'Nominal' || level === 'Completed' ? 'text-accent bg-accent-soft border-accent-edge' : 'text-muted bg-raised border-edge'
  return <span className={`inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded border px-2 py-0.5 text-xs font-medium ${styles}`}><span aria-hidden="true">{level === 'Elevated' ? '▲' : level === 'Monitor' ? '◆' : level === 'Completed' ? '✓' : level === 'Nominal' ? '●' : '–'}</span>{level}</span>
}

function Header({ eyebrow, title, desc, action }: { eyebrow: string; title: string; desc: string; action?: ReactNode }) {
  return <div className="flex flex-wrap items-end justify-between gap-4">
    <div><p className="mb-2 font-mono text-sm font-medium tracking-[.13em] text-accent uppercase">{eyebrow}</p><h1 tabIndex={-1} className="text-[clamp(1.8rem,3vw,2.35rem)] leading-tight font-semibold tracking-[-.045em]">{title}</h1><p className="mt-2 text-sm leading-6 text-muted">{desc}</p></div>{action}
  </div>
}

function Banner({ synthetic = false }: { synthetic?: boolean }) {
  return <div className="flex items-start gap-3 rounded-md border border-accent-edge bg-accent-soft px-4 py-3 text-sm leading-6 text-muted"><Icon name="info" className="mt-0.5 shrink-0 text-accent" /><p><strong className="font-semibold text-ink">{synthetic ? 'Synthetic scenario · illustrative / not operational.' : 'Educational prototype · Not for operational use.'}</strong> {synthetic ? 'Inputs and covariance are user-defined and are not tied to catalog objects.' : 'Sample catalog-screening results are illustrative and are not live collision warnings.'}</p></div>
}

function Pc({ event }: { event: Encounter }) {
  return event.pcAssessment === null
    ? <><span className="font-mono text-muted">—</span><span className="block text-sm text-muted">No covariance</span></>
    : <><span className="font-mono text-ink">{sci(event.pcAssessment.probability)}</span><span className="block whitespace-nowrap text-sm text-muted">{event.pcAssessment.method} · {event.pcAssessment.provenance}</span></>
}

function TermHelp({ label, text }: { label: string; text: string }) {
  const [open, setOpen] = useState(false)
  return <span className="relative inline-flex items-center">
    <button type="button" aria-label={`About ${label}`} aria-expanded={open} className="peer grid size-11 shrink-0 place-items-center rounded text-muted hover:text-accent" onClick={() => setOpen(v => !v)} onBlur={() => setOpen(false)} onKeyDown={e => { if (e.key === 'Escape') { setOpen(false); e.currentTarget.blur() } }}><Icon name="info" size={16} /></button>
    <span role="tooltip" className={`${open ? 'block' : 'hidden'} absolute top-full right-0 z-10 w-56 max-w-[65vw] rounded-md border border-edge bg-raised p-3 text-left text-sm font-normal text-ink shadow-lg peer-hover:block`}>{text}</span>
  </span>
}

function EventTable({ rows }: { rows: Encounter[] }) {
  const { snapshot } = useWorkspace()
  return <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Conjunction events table">
    <table className="w-full text-left text-sm"><thead className="border-y border-edge bg-raised text-muted"><tr>{['Object pair', 'TCA (UTC)', 'Miss distance', 'Rel. speed', 'Pc / provenance', 'Assessment', ''].map((h, i) => <th scope="col" className="whitespace-nowrap px-3 py-3 font-medium first:pl-4 last:pr-4" key={i}>{h || <span className="sr-only">Open detail</span>}</th>)}</tr></thead>
      <tbody>{rows.map(e => {
        const [day, time] = tcaLabel(e, snapshot)
        return <tr key={e.id} className="border-b border-edge last:border-b-0 hover:bg-raised">
        <td className="min-w-[150px] px-3 py-3 pl-4"><span className="block font-semibold">{e.a.name}</span><span className="mt-1 block text-muted">{e.b.name}</span></td>
        <td className="whitespace-nowrap px-3 py-3 font-mono">{day}<span className="mt-1 block text-muted">{time}</span></td>
        <td className="whitespace-nowrap px-3 py-3 font-mono">{e.miss.toFixed(3)} <span className="text-muted">km</span></td>
        <td className="whitespace-nowrap px-3 py-3 font-mono">{e.speed.toFixed(2)} <span className="text-muted">km/s</span></td>
        <td className="px-3 py-3"><Pc event={e} /></td>
        <td className="px-3 py-3"><Badge level={e.level} /></td>
        <td className="pr-2"><a href={eventLink(e.id)} className="grid size-11 place-items-center rounded text-muted hover:bg-base hover:text-accent" aria-label={`Open ${e.id}: ${e.a.name} and ${e.b.name}`}><Icon name="chevron" size={16} /></a></td>
      </tr>})}</tbody>
    </table>
    {!rows.length && <p className="p-6 text-sm text-muted">No events match these filters.</p>}
  </div>
}

function Activity() {
  const [active, setActive] = useState<number | null>(null)
  const bins = Array.from({ length: 7 }, (_, i) => events.filter(e => e.day === i).length)
  return <section className={`${panel} p-4 xl:p-5`}>
    <h2 className="text-base font-semibold">Screening timeline</h2><p className="mt-1 text-sm text-muted">Candidates by time to TCA</p>
    <div className="relative mt-5 pl-6">
      <div aria-hidden="true" className="absolute inset-y-0 left-0 right-0 mb-8 flex flex-col justify-between">{[4, 3, 2, 1, 0].map(n => <div key={n} className="flex h-0 items-center gap-2"><span className="w-4 font-mono text-xs text-muted">{n}</span><span className="h-px flex-1 bg-edge" /></div>)}</div>
      <div className="relative grid h-[150px] grid-cols-7 gap-0.5">
        {bins.map((n, i) => <button key={i} className="group relative flex min-h-11 min-w-0 flex-col items-center justify-end rounded-sm" aria-pressed={active === i} aria-label={`Day ${i + 1}: ${n} candidates`} onClick={() => setActive(active === i ? null : i)}><span className="relative flex h-[118px] w-full items-end justify-center"><span style={{ height: `${n * 25}%` }} className={`w-[64%] max-w-8 rounded-t-sm border border-b-0 ${active === i || i === 0 ? 'border-accent bg-accent-strong' : 'border-[#63ae57] bg-[#285a23] group-hover:bg-accent-strong'}`} /></span><span className="grid h-8 place-items-center font-mono text-xs text-muted">D{i + 1}</span></button>)}
      </div>
    </div>
    <p aria-live="polite" className="mt-1 flex items-center gap-2 text-sm text-muted"><span className="size-2 rounded-sm bg-accent" />{active === null ? 'Candidate close approaches' : `Day ${active + 1} · ${bins[active]} candidates`}</p>
  </section>
}

function Facts({ items }: { items: [string, ReactNode][] }) {
  return <dl className="divide-y divide-edge">{items.map(([label, value]) => <div key={label} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5 text-sm"><dt className="text-muted">{label}</dt><dd className="text-right">{value}</dd></div>)}</dl>
}

export function Dashboard() {
  const { snapshot, showRun } = useWorkspace()
  const stats: { label: string; icon: IconName; value: ReactNode; sub: string }[] = [
    { label: 'Candidate events', icon: 'layers', value: screeningRun.candidateCount.toString().padStart(2, '0'), sub: `${screeningRun.horizonDays}-day illustrative screening` },
    { label: 'Pc assessments', icon: 'alert', value: <span className="text-[#ff9fa8]">{screeningRun.assessedCandidateCount.toString().padStart(2, '0')}</span>, sub: `${method} · ${source}` },
    { label: 'Closest approach', icon: 'target', value: <>{Math.min(...events.map(e => e.miss)).toFixed(3)} <small className="text-sm font-medium text-muted">km</small></>, sub: 'Minimum predicted miss distance' },
    { label: 'Dataset', icon: 'database', value: 'FIXTURE', sub: `${screeningRun.catalogObjectCount} illustrative objects · no live feed` },
  ]
  return <>
    <Header eyebrow="Analysis workspace" title="Conjunction overview" desc="Review upcoming close approaches, probability estimates, and screening status." action={<button className={button} onClick={showRun}><Icon name="clock" size={16} /> Screening run</button>} />
    <Banner />
    <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-4">{stats.map(s => <section key={s.label} className={`${panel} px-4 py-3.5`}><div className="flex items-center justify-between gap-2"><h2 className="text-sm font-medium text-muted">{s.label}</h2><span className={`grid size-8 shrink-0 place-items-center rounded-md border border-edge bg-raised ${s.icon === 'alert' ? 'text-[#ff9fa8]' : 'text-accent'}`}><Icon name={s.icon} size={16} /></span></div><p className="mt-2 font-mono text-[28px] leading-tight font-semibold tracking-tight">{s.value}</p><p className="mt-2 text-sm leading-5 text-muted">{s.sub}</p></section>)}</div>
    <div className="grid items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_280px] min-[1530px]:grid-cols-[minmax(0,1fr)_320px]">
      <section className={panel}><div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5"><div><h2 className="font-semibold">Upcoming close approaches</h2><p className="mt-1 text-sm text-muted">Illustrative screening fixtures · sorted by TCA</p></div><a href={viewLink('events')} className="inline-flex min-h-11 items-center gap-2 rounded px-1 text-sm font-medium text-accent hover:underline">View all events <Icon name="arrow" size={16} /></a></div><EventTable rows={events.slice(0, 6)} /><p className="border-t border-edge px-4 py-3 text-sm text-muted">Showing 6 of {events.length} candidates</p></section>
      <div className="grid gap-4 sm:grid-cols-2 min-[1200px]:grid-cols-1"><Activity /><section className={`${panel} p-4 xl:p-5`}><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Screening status</h2><Badge level={screeningRun.status} /></div><Facts items={[['Run ID', <span className="font-mono">{screeningRun.id}</span>], ['Dataset', screeningRun.orbitDataProvenance], ['Horizon', `${screeningRun.horizonDays} days`], ['Started (UTC)', screeningRun.startedAtUtc], ['Duration', `${screeningRun.durationSeconds} s`]]} /><button className="inline-flex min-h-11 items-center gap-2 rounded text-sm font-medium text-accent hover:underline" onClick={showRun}>Run details <Icon name="arrow" size={16} /></button></section></div>
    </div>
  </>
}

export interface PersistedScreeningCandidate {
  id: string
  tcaUtc: string
  missDistanceKm: number
  relativePositionXKm: number | null
  relativePositionYKm: number | null
  relativePositionZKm: number | null
  relativeVelocityXKmS: number
  relativeVelocityYKmS: number
  relativeVelocityZKmS: number
  relativeSpeedKmS: number
  primarySatellite: { noradId: number; name: string; objectType: string | null }
  secondarySatellite: { noradId: number; name: string; objectType: string | null }
}

export interface PersistedScreeningRun {
  id: string
  windowStartUtc: string
  windowEndUtc: string
  distanceThresholdKm: number
  propagator: string
  method: string | null
  sampleStepSeconds: number | null
  candidateCount: number
  inputElementSetCount: number
  candidates: PersistedScreeningCandidate[]
}

function utcTimestamp(value: string) {
  const timestamp = new Date(value)
  if (!Number.isFinite(timestamp.getTime())) return 'Invalid date'
  return `${new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(timestamp)} UTC`
}

function PersistedEventTable({ rows }: { rows: PersistedScreeningCandidate[] }) {
  return <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Persisted conjunction candidates table">
    <table className="w-full text-left text-sm">
      <thead className="border-y border-edge bg-raised text-muted">
        <tr>{['Object pair', 'TCA (UTC)', 'Miss distance', 'Rel. speed', 'Pc assessment', ''].map((heading, index) => <th key={index} scope="col" className="whitespace-nowrap px-3 py-3 font-medium first:pl-4 last:pr-4">{heading || <span className="sr-only">Open detail</span>}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map(candidate => <tr key={candidate.id} className="border-b border-edge last:border-b-0 hover:bg-raised">
          <td className="min-w-[170px] px-3 py-3 pl-4">
            <span className="block font-semibold">{candidate.primarySatellite.name}</span>
            <span className="mt-1 block text-muted">{candidate.secondarySatellite.name}</span>
            <span className="mt-1 block font-mono text-xs text-muted">{candidate.primarySatellite.noradId} × {candidate.secondarySatellite.noradId}</span>
          </td>
          <td className="whitespace-nowrap px-3 py-3 font-mono">{utcTimestamp(candidate.tcaUtc)}</td>
          <td className="whitespace-nowrap px-3 py-3 font-mono">{candidate.missDistanceKm.toFixed(3)} <span className="text-muted">km</span></td>
          <td className="whitespace-nowrap px-3 py-3 font-mono">{candidate.relativeSpeedKmS.toFixed(4)} <span className="text-muted">km/s</span></td>
          <td className="px-3 py-3"><span className="font-mono text-muted">Not assessed</span><span className="block text-sm text-muted">No covariance</span></td>
          <td className="pr-2"><a href={eventLink(candidate.id)} className="grid size-11 place-items-center rounded text-muted hover:bg-base hover:text-accent" aria-label={`Open ${candidate.id}: ${candidate.primarySatellite.name} and ${candidate.secondarySatellite.name}`}><Icon name="chevron" size={16} /></a></td>
        </tr>)}
      </tbody>
    </table>
    {!rows.length && <p className="p-6 text-sm text-muted">This completed screening run found no candidates within its configured threshold.</p>}
  </div>
}

export function Events({ run }: { run: PersistedScreeningRun | null }) {
  const { filters, setFilters } = useWorkspace()
  const { query, level, sort } = filters
  const selectedLevel = level === 'Not assessed' ? level : 'All assessments'
  const selectedSort = sort === 'Miss distance' ? sort : 'Earliest TCA'
  const rows = (run?.candidates ?? [])
    .filter(candidate => (selectedLevel === 'All assessments' || selectedLevel === 'Not assessed')
      && `${candidate.id} ${candidate.primarySatellite.name} ${candidate.secondarySatellite.name} ${candidate.primarySatellite.noradId} ${candidate.secondarySatellite.noradId}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => selectedSort === 'Miss distance'
      ? a.missDistanceKm - b.missDistanceKm
      : a.tcaUtc.localeCompare(b.tcaUtc))

  return <>
    <Header eyebrow="Persisted SGP4 screening" title="Conjunction events" desc="Inspect close-approach candidates from the latest completed database screening run." />
    <div className="flex items-start gap-3 rounded-md border border-accent-edge bg-accent-soft px-4 py-3 text-sm leading-6 text-muted">
      <Icon name="info" className="mt-0.5 shrink-0 text-accent" />
      <p><strong className="font-semibold text-ink">Modeled close-approach candidates · not operational warnings.</strong> Public GP elements do not provide covariance; probability of collision is not assessed.</p>
    </div>
    {!run
      ? <section className={`${panel} p-5`}><h2 className="font-semibold">No completed screening run</h2><p className="mt-2 text-sm leading-6 text-muted">Ingest orbit elements and complete a screening run to show persisted candidates here. Illustrative fixtures are not substituted for database results.</p></section>
      : <>
        <section className={`${panel} p-4 sm:p-5`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="font-semibold">Latest screening run</h2><p className="mt-1 break-all font-mono text-sm text-muted">{run.id}</p></div>
            <Badge level="Completed" />
          </div>
          <dl className="mt-3 grid gap-x-5 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ['Screening window', `${utcTimestamp(run.windowStartUtc)} – ${utcTimestamp(run.windowEndUtc)}`],
              ['Distance threshold', `${run.distanceThresholdKm} km`],
              ['Objects screened', String(run.inputElementSetCount)],
              ['Candidates found', String(run.candidateCount)],
              ['Propagator', run.propagator],
              ['Screening method', run.method ?? 'Not recorded'],
              ['Sample step', run.sampleStepSeconds === null ? 'Not recorded' : `${run.sampleStepSeconds} s`],
            ].map(([label, value]) => <div key={label} className="border-t border-edge py-2.5"><dt className="text-sm text-muted">{label}</dt><dd className="mt-1 break-words text-sm font-medium">{value}</dd></div>)}
          </dl>
        </section>
        <section className={panel}>
          <div className="flex flex-wrap items-end gap-3 p-4">
            <Search label="Search candidates" value={query} setValue={value => setFilters({ ...filters, query: value })} placeholder="Object name, NORAD ID, or event ID" />
            <Select label="Pc assessment" value={selectedLevel} setValue={value => setFilters({ ...filters, level: value })} options={['All assessments', 'Not assessed']} />
            <Select label="Sort by" value={selectedSort} setValue={value => setFilters({ ...filters, sort: value })} options={['Earliest TCA', 'Miss distance']} />
            <button className={button} onClick={() => setFilters(defaultFilters)}>Reset filters</button>
          </div>
          <p className="px-4 pb-3 text-sm text-muted" aria-live="polite">{rows.length} of {run.candidateCount} persisted candidates</p>
          <PersistedEventTable rows={rows} />
        </section>
      </>}
  </>
}
function Search({ label, value, setValue, placeholder }: { label: string; value: string; setValue: (s: string) => void; placeholder: string }) {
  return <label className="flex min-w-0 flex-1 basis-64 flex-col gap-1.5 text-sm text-muted">{label}<span className="relative"><Icon name="search" size={17} className="pointer-events-none absolute top-3.5 left-3" /><input className={`${input} w-full pl-9 placeholder:text-muted`} type="search" value={value} onChange={e => setValue(e.target.value)} placeholder={placeholder} /></span></label>
}
function Select({ label, value, setValue, options }: { label: string; value: string; setValue: (s: string) => void; options: string[] }) {
  return <label className="flex flex-col gap-1.5 text-sm text-muted">{label}<select className={input} value={value} onChange={e => setValue(e.target.value)}>{options.map(o => <option key={o}>{o}</option>)}</select></label>
}

const chartRanges = [
  { seconds: 10, label: '±10 s' },
  { seconds: 60, label: '±1 min' },
  { seconds: 300, label: '±5 min' },
] as const
type ChartRange = typeof chartRanges[number]['seconds']
type ChartMetric = 'Total separation' | 'Along-track offset'

function Separation({ event }: { event: Encounter }) {
  const [range, setRange] = useState<ChartRange>(60)
  const [metric, setMetric] = useState<ChartMetric>('Total separation')
  const values = Array.from({ length: 41 }, (_, i) => {
    const timeSeconds = -range + i * (range * 2 / 40)
    const alongTrackKm = timeSeconds * event.speed / 1000
    return metric === 'Total separation' ? Math.hypot(event.miss, alongTrackKm) : alongTrackKm
  })
  const yMin = metric === 'Total separation' ? 0 : -range * event.speed / 1000 * 1.1
  const yMax = metric === 'Total separation' ? Math.max(event.miss * 1.15, values[0] * 1.05) : range * event.speed / 1000 * 1.1
  const yPosition = (value: number) => 160 - 138 * (value - yMin) / (yMax - yMin)
  const points = values.map((value, i) => [52 + 10.8 * i, yPosition(value)])
  const formatTime = (seconds: number) => {
    if (seconds === 0) return 'TCA'
    const absSeconds = Math.abs(seconds)
    const label = absSeconds >= 60 ? `${absSeconds / 60} min` : `${absSeconds} s`
    return `${seconds < 0 ? '−' : '+'}${label}`
  }
  const unit = metric === 'Total separation' ? 'km' : 'km'
  return <section className={`${panel} p-4 sm:p-5`}>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">Relative motion near TCA</h2><p className="mt-1 text-sm text-muted">Illustrative straight-line model · not an ephemeris</p></div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Chart range">
        {chartRanges.map(option => <button key={option.seconds} type="button" aria-pressed={range === option.seconds} className={`min-h-10 rounded-md border px-3 text-sm ${range === option.seconds ? 'border-accent-edge bg-accent-soft text-accent' : 'border-edge text-muted hover:bg-raised'}`} onClick={() => setRange(option.seconds)}>{option.label}</button>)}
      </div>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Chart metric">
      {(['Total separation', 'Along-track offset'] as const).map(option => <button key={option} type="button" aria-pressed={metric === option} className={`min-h-10 rounded-md border px-3 text-sm ${metric === option ? 'border-accent-edge bg-accent-soft text-accent' : 'border-edge text-muted hover:bg-raised'}`} onClick={() => setMetric(option)}>{option}</button>)}
    </div>
    <svg className="mt-3 w-full" viewBox="0 0 510 205" role="img" aria-label={`${metric} over a plus or minus ${range} second window around time of closest approach.`}>
      {[0, 1, 2, 3, 4].map(i => {
        const value = yMin + (yMax - yMin) * i / 4
        return <g key={i}><line x1="52" x2="484" y1={160 - i * 34.5} y2={160 - i * 34.5} className="stroke-edge" /><text x="42" y={164 - i * 34.5} textAnchor="end" className={chartText}>{value.toFixed(2)}</text></g>
      })}
      <text x="12" y="15" className={chartText}>{unit}</text>
      <line x1="268" x2="268" y1="22" y2="160" className="stroke-muted" strokeDasharray="4 5" />
      <polyline points={points.map(point => point.join(',')).join(' ')} fill="none" className="stroke-accent" strokeWidth="2.5" />
      <circle cx="268" cy={yPosition(values[20])} r="4" className="fill-accent" />
      {[0, 10, 20, 30, 40].map(i => <text key={i} x={52 + 10.8 * i} y="184" textAnchor="middle" className={chartText}>{formatTime(-range + i * range / 20)}</text>)}
    </svg>
  </section>
}

export function Detail({ event }: { event: Encounter }) {
  const { snapshot } = useWorkspace()
  const tca = tcaLabel(event, snapshot).join(' · ')
  return <><div><a href={viewLink('events')} className="inline-flex min-h-11 items-center gap-2 rounded text-sm text-accent hover:underline"><Icon name="back" size={16} /> Back to conjunction events</a></div>
    <Header eyebrow={`Catalog screening / ${event.id}`} title={`${event.a.name} × ${event.b.name}`} desc={`Predicted time of closest approach: ${tca}`} action={<Badge level={event.level} />} /><Banner />
    <div className="grid gap-4 lg:grid-cols-[1.45fr_1fr]"><Separation event={event} /><section className={`${panel} p-4 sm:p-5`}><h2 className="mb-2 font-semibold">Encounter geometry</h2><Facts items={[['Miss distance', `${event.miss.toFixed(3)} km`], ['Relative speed', `${event.speed.toFixed(2)} km/s`], ['Relative position at TCA', `(${(event.miss * 1000).toFixed(0)}, 0) m in encounter plane`], ['Combined hard-body radius', `${event.radius} m (assumed)`], ['Covariance source', event.pcAssessment?.covariance.provenance ?? 'Unavailable'], ['Position uncertainty', event.pcAssessment ? `σₓ ${event.pcAssessment.covariance.sigmaXM} m · σᵧ ${event.pcAssessment.covariance.sigmaYM} m` : 'Unavailable'], ['Probability method', event.pcAssessment?.method ?? 'Not assessed'], ['Probability of collision', <Pc event={event} />]]} /></section></div>
    <div className="grid gap-4 sm:grid-cols-2">{[event.a, event.b].map((o, i) => <section key={o.id} className={`${panel} p-4 sm:p-5`}><p className="mb-1 font-mono text-sm text-accent">OBJECT {i === 0 ? 'A' : 'B'}</p><h2 className="font-semibold">{o.name}</h2><Facts items={[['Sample NORAD ID', o.id], ['Object type', o.type], ['Orbit regime', o.orbit]]} /></section>)}</div>
    <section className={`${panel} p-4 sm:p-5`}><h2 className="font-semibold">How to read Pc</h2><p className="mt-2 text-sm leading-6 text-muted">The 2D Gaussian method integrates the relative position density over the combined hard-body disk at TCA. It depends on both the predicted miss vector and the uncertainty model; a smaller miss does not always mean a higher Pc. {event.pcAssessment === null ? 'This candidate has no covariance, so Pc is not assessed. That is not a zero probability.' : `This sample value is a fixture paired with ${event.pcAssessment.provenance}, not a validated probability.`}</p></section>
  </>
}

export interface PersistedCandidateDetailData {
  id: string
  tcaUtc: string
  missDistanceKm: number
  relativePositionXKm: number | null
  relativePositionYKm: number | null
  relativePositionZKm: number | null
  relativeVelocityXKmS: number
  relativeVelocityYKmS: number
  relativeVelocityZKmS: number
  relativeSpeedKmS: number
  primarySatellite: { noradId: number; name: string; objectType: string | null }
  secondarySatellite: { noradId: number; name: string; objectType: string | null }
  screeningRun: {
    id: string
    windowStartUtc: string
    windowEndUtc: string
    distanceThresholdKm: number
    propagator: string
    method: string | null
    sampleStepSeconds: number | null
  }
  inputElementSets: {
    id: string
    satelliteId: number
    epochUtc: string
    source: string
    sourceUrl: string
    retrievedAtUtc: string
    responseSha256: string
  }[]
}

export function PersistedCandidateDetail({ candidate }: { candidate: PersistedCandidateDetailData }) {
  const position = candidate.relativePositionXKm === null
    || candidate.relativePositionYKm === null
    || candidate.relativePositionZKm === null
    ? 'Not stored for this screening run'
    : `(${candidate.relativePositionXKm.toFixed(6)}, ${candidate.relativePositionYKm.toFixed(6)}, ${candidate.relativePositionZKm.toFixed(6)}) km`
  const velocity = `(${candidate.relativeVelocityXKmS.toFixed(4)}, ${candidate.relativeVelocityYKmS.toFixed(4)}, ${candidate.relativeVelocityZKmS.toFixed(4)}) km/s`

  return <>
    <div><a href={viewLink('events')} className="inline-flex min-h-11 items-center gap-2 rounded text-sm text-accent hover:underline"><Icon name="back" size={16} /> Back to conjunction events</a></div>
    <Header
      eyebrow={`Persisted screening candidate / ${candidate.id}`}
      title={`${candidate.primarySatellite.name} × ${candidate.secondarySatellite.name}`}
      desc={`Modeled time of closest approach: ${utcTimestamp(candidate.tcaUtc)}`}
      action={<Badge level="Not assessed" />}
    />
    <div className="flex items-start gap-3 rounded-md border border-accent-edge bg-accent-soft px-4 py-3 text-sm leading-6 text-muted">
      <Icon name="info" className="mt-0.5 shrink-0 text-accent" />
      <p><strong className="font-semibold text-ink">Modeled close-approach candidate · not an operational warning.</strong> Pc is not assessed because the source orbital elements do not include covariance.</p>
    </div>
    <section className={`${panel} p-4 sm:p-5`}>
      <h2 className="mb-2 font-semibold">Encounter results</h2>
      <Facts items={[
        ['Time of closest approach (UTC)', utcTimestamp(candidate.tcaUtc)],
        ['Miss distance', `${candidate.missDistanceKm.toFixed(6)} km`],
        ['Relative position (secondary − primary, TEME)', position],
        ['Relative velocity (secondary − primary)', velocity],
        ['Relative speed', `${candidate.relativeSpeedKmS.toFixed(6)} km/s`],
        ['Probability of collision', 'Not assessed — covariance unavailable'],
        ['Coordinate frame', 'TEME'],
        ['Screening run', <span className="font-mono">{candidate.screeningRun.id}</span>],
        ['Screening window', `${utcTimestamp(candidate.screeningRun.windowStartUtc)} – ${utcTimestamp(candidate.screeningRun.windowEndUtc)}`],
        ['Candidate threshold', `${candidate.screeningRun.distanceThresholdKm} km`],
        ['Propagator', candidate.screeningRun.propagator],
        ['Screening method', candidate.screeningRun.method ?? 'Not recorded'],
        ['Sample step', candidate.screeningRun.sampleStepSeconds === null ? 'Not recorded' : `${candidate.screeningRun.sampleStepSeconds} s`],
      ]} />
    </section>
    <section className={`${panel} p-4 sm:p-5`}>
      <h2 className="font-semibold">Input orbit-element provenance</h2>
      <p className="mt-1 text-sm leading-6 text-muted">The screening run pins the element sets used for each object. Their source and response hash link this candidate to its ingested input data.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {candidate.inputElementSets.map(inputSet => {
          const satellite = inputSet.satelliteId === candidate.primarySatellite.noradId ? candidate.primarySatellite : candidate.secondarySatellite
          return <article key={inputSet.id} className="min-w-0 rounded-md border border-edge bg-base p-3">
            <p className="font-semibold">{satellite.name}</p>
            <p className="mt-1 font-mono text-sm text-muted">NORAD {inputSet.satelliteId}</p>
            <dl className="mt-3 divide-y divide-edge text-sm">
              <div className="py-2"><dt className="text-muted">Element set</dt><dd className="mt-1 break-all font-mono">{inputSet.id}</dd></div>
              <div className="py-2"><dt className="text-muted">Epoch (UTC)</dt><dd className="mt-1">{utcTimestamp(inputSet.epochUtc)}</dd></div>
              <div className="py-2"><dt className="text-muted">Source</dt><dd className="mt-1"><a href={inputSet.sourceUrl} target="_blank" rel="noreferrer" className="text-accent hover:underline">{inputSet.source}<span className="sr-only"> (opens in a new tab)</span></a></dd></div>
              <div className="py-2"><dt className="text-muted">Retrieved (UTC)</dt><dd className="mt-1">{utcTimestamp(inputSet.retrievedAtUtc)}</dd></div>
              <div className="py-2"><dt className="text-muted">Response SHA-256</dt><dd className="mt-1 break-all font-mono text-xs">{inputSet.responseSha256}</dd></div>
            </dl>
          </article>
        })}
      </div>
    </section>
    <p className="text-sm leading-6 text-muted">This screening uses public GP elements and an educational SGP4 workflow. It does not provide collision probability, validated operational conjunction assessment, or maneuver advice.</p>
  </>
}

const labInputs = [
  { label: 'Mean relative position x', unit: 'm', min: -220, max: 220, step: 1, initial: 65 },
  { label: 'Mean relative position y', unit: 'm', min: -220, max: 220, step: 1, initial: 0 },
  { label: 'Position uncertainty σₓ', unit: 'm', min: 5, max: 160, step: 1, initial: 50 },
  { label: 'Position uncertainty σᵧ', unit: 'm', min: 5, max: 160, step: 1, initial: 32 },
  { label: 'Correlation ρₓᵧ', unit: '', min: -0.95, max: 0.95, step: 0.01, initial: 0 },
  { label: 'Combined hard-body radius', unit: 'm', min: 2, max: 40, step: 1, initial: 12 },
]
export function Lab() {
  const [values, setValues] = useState(() => labInputs.map(i => i.initial))
  const [drafts, setDrafts] = useState(() => labInputs.map(i => String(i.initial)))
  const [seed, setSeed] = useState(7021)
  const [meanX, meanY, sx, sy, correlation, radius] = values
  const errors = drafts.map((draft, index) => {
    const field = labInputs[index]
    if (draft.trim() === '') return 'Enter a value.'
    const value = Number(draft)
    if (!Number.isFinite(value)) return 'Enter a valid number.'
    if (value < field.min || value > field.max) return `Enter a value from ${field.min} to ${field.max}${field.unit ? ` ${field.unit}` : ''}.`
    return ''
  })
  const valid = errors.every(error => error === '')
  const covarianceXY = correlation * sx * sy
  const pcInput: Pc2dInput = {
    mean: [meanX, meanY],
    covariance: [[sx * sx, covarianceXY], [covarianceXY, sy * sy]],
    hardBodyRadius: radius,
  }
  const result = useMemo(() => valid ? {
    analytic: calculatePc2d(pcInput),
    monteCarlo: estimatePcMonteCarlo(pcInput, 100_000, seed),
  } : null, [meanX, meanY, sx, sy, correlation, radius, seed, valid])
  const scale = 75 / Math.max(3 * sx + Math.abs(meanX), 3 * sy + Math.abs(meanY), radius, 1)
  const centerX = 110 + meanX * scale
  const centerY = 100 - meanY * scale
  const covarianceDiscriminant = Math.sqrt((sx * sx - sy * sy) ** 2 + 4 * covarianceXY * covarianceXY)
  const sigmaMajor = Math.sqrt((sx * sx + sy * sy + covarianceDiscriminant) / 2)
  const sigmaMinor = Math.sqrt((sx * sx + sy * sy - covarianceDiscriminant) / 2)
  const ellipseRotation = -0.5 * Math.atan2(2 * covarianceXY, sx * sx - sy * sy) * 180 / Math.PI
  const updateDraft = (index: number, draft: string) => {
    setDrafts(current => current.map((value, i) => i === index ? draft : value))
    const value = Number(draft)
    const field = labInputs[index]
    if (draft.trim() === '' || !Number.isFinite(value) || value < field.min || value > field.max) return
    setValues(current => current.map((previous, i) => i === index ? value : previous))
  }
  const updateSlider = (index: number, value: number) => {
    setValues(current => current.map((previous, i) => i === index ? value : previous))
    setDrafts(current => current.map((previous, i) => i === index ? String(value) : previous))
  }
  const reset = () => {
    setSeed(7021)
    setValues(labInputs.map(i => i.initial))
    setDrafts(labInputs.map(i => String(i.initial)))
  }
  return <><Header eyebrow="Synthetic simulation" title="Probability of collision lab" desc="Compare a 2D Gaussian collision-probability integral with independent Monte Carlo sampling." /><Banner synthetic />
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(310px,.85fr)_minmax(0,1.15fr)]">
      <section className={`${panel} p-5`}><div className="-my-2 flex items-center justify-between gap-2"><h2 className="font-semibold">Synthetic TCA inputs</h2><TermHelp label="covariance" text="This scenario uses a user-defined 2D relative-position covariance already projected into the encounter plane. Real assessments require object state covariances propagated to TCA." /></div><p className="mt-1 text-sm leading-6 text-muted">Mean relative position and a correlated Gaussian position covariance in encounter-plane coordinates.</p>
        {labInputs.map((p, i) => {
          const errorId = `scenario-input-error-${i}`
          return <div key={p.label} className="mt-5 text-sm">
            <label htmlFor={`scenario-input-${i}`} className="flex items-center justify-between gap-3"><span>{p.label}{p.unit ? ` (${p.unit})` : ''}</span><span className="sr-only">Allowed range: {p.min} to {p.max} {p.unit}</span></label>
            <div className="mt-1 flex items-center gap-3"><input id={`scenario-input-${i}`} className={`${input} w-28 ${errors[i] ? 'border-[#ff9fa8]' : ''}`} type="number" inputMode="decimal" min={p.min} max={p.max} step={p.step} value={drafts[i]} aria-invalid={Boolean(errors[i])} aria-describedby={errors[i] ? errorId : undefined} onChange={e => updateDraft(i, e.target.value)} /><span className="font-mono text-accent">{values[i]}{p.unit ? ` ${p.unit}` : ''}</span></div>
            <input className="mt-1 h-11 w-full accent-accent" type="range" min={p.min} max={p.max} step={p.step} value={values[i]} aria-label={`${p.label} slider`} aria-valuetext={`${values[i]} ${p.unit}`} onChange={e => updateSlider(i, Number(e.target.value))} />
            <span className="flex justify-between font-mono text-sm text-muted"><span>{p.min}{p.unit ? ` ${p.unit}` : ''}</span><span>{p.max}{p.unit ? ` ${p.unit}` : ''}</span></span>
            {errors[i] && <p id={errorId} className="mt-1 text-sm text-[#ff9fa8]" role="alert">{errors[i]}</p>}
          </div>
        })}
        <div className="mt-5 flex flex-wrap gap-2"><button className={button} disabled={!valid} onClick={() => setSeed(s => s + 1)}><Icon name="refresh" size={16} /> Resample</button><button className={button} onClick={reset}>Reset defaults</button></div>
      </section>
      <div className="grid gap-4">
        <section className={`${panel} p-5`}><h2 className="font-semibold">Scenario Pc · synthetic inputs</h2>{result ? <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2" aria-live="polite">
            <div className="rounded-md border border-edge bg-base p-3"><p className="text-sm font-medium">Foster 2D Gaussian disk integral</p><p className="my-2 break-words font-mono text-xl text-accent">{sci(result.analytic)}</p><p className="text-sm leading-6 text-muted">Numerical integration of the bivariate Gaussian density within the hard-body disk.</p></div>
            <div className="rounded-md border border-edge bg-base p-3"><p className="text-sm font-medium">Monte Carlo comparison</p><p className="my-2 break-words font-mono text-xl text-accent">{result.monteCarlo.hits === 0 ? '0 observed' : sci(result.monteCarlo.probability)}</p><p className="text-sm leading-6 text-muted">{result.monteCarlo.hits.toLocaleString()} / {result.monteCarlo.trials.toLocaleString()} hits<br />95% Wilson interval: {sci(result.monteCarlo.confidenceInterval95[0])}–{sci(result.monteCarlo.confidenceInterval95[1])}</p></div>
          </div>
          <dl className="mt-4 grid gap-x-4 gap-y-2 border-t border-edge pt-4 text-sm sm:grid-cols-2">
            <div><dt className="text-muted">Mean relative position (x, y)</dt><dd className="mt-1 font-mono">{meanX}, {meanY} m</dd></div>
            <div><dt className="text-muted">Position standard deviations</dt><dd className="mt-1 font-mono">σₓ {sx} m · σᵧ {sy} m</dd></div>
            <div><dt className="text-muted">Position covariance</dt><dd className="mt-1 font-mono">ρₓᵧ {correlation} · σₓᵧ {covarianceXY.toFixed(2)} m²</dd></div>
            <div><dt className="text-muted">Combined hard-body radius</dt><dd className="mt-1 font-mono">{radius} m</dd></div>
          </dl>
          <p className="mt-3 text-xs leading-5 text-muted">Scenario Pc only: these are user-defined synthetic TCA inputs, not catalog or spacecraft covariance data.</p>
        </> : <p className="mt-3 rounded-md border border-[#65404d] bg-[#382431] p-3 text-sm text-[#ffb7be]" role="status">Correct the highlighted inputs to calculate a probability for this scenario.</p>}</section>
        <section className={`${panel} p-5`}><h2 className="font-semibold">Encounter plane</h2><p className="mt-1 text-sm text-muted">Illustrative geometry · schematic scale adapts to the inputs</p>{valid ? <><svg className="mx-auto mt-3 max-h-60 w-full" viewBox="0 0 240 200" role="img" aria-label="Two-sigma position uncertainty ellipse and nominal miss relative to the hard-body disk"><path d="M15 100h210M110 12v176" className="stroke-muted" strokeDasharray="4 4" /><ellipse cx={centerX} cy={centerY} rx={2 * sigmaMajor * scale} ry={2 * sigmaMinor * scale} transform={`rotate(${ellipseRotation} ${centerX} ${centerY})`} className="fill-accent-soft stroke-accent" /><circle cx="110" cy="100" r={radius * scale} fill="#544128" stroke="#f8ce80" /><path d={`M${centerX - 4} ${centerY}h8m-4-4v8`} className="stroke-ink" strokeWidth="1.5" /></svg><div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm text-muted"><span><span className="text-accent">◇</span> 2σ ellipse</span><span><span className="text-[#f8ce80]">●</span> Hard-body disk</span><span>+ Mean relative position</span></div></> : <p className="mt-4 text-sm text-muted">Geometry is hidden until all inputs are valid.</p>}</section>
      </div>
    </div>
  </>
}

export interface CatalogueSatellite {
  noradId: number
  name: string
  objectType: string | null
  epochUtc: string | null
  source: string | null
  sourceUrl: string | null
  retrievedAtUtc: string | null
}

function catalogueTypeLabel(type: string | null) {
  if (!type) return 'Unspecified'
  return type.split(/\s+/).map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join(' ')
}

function catalogueTimestamp(value: string | null) {
  if (!value) return '—'
  const timestamp = new Date(value)
  if (Number.isNaN(timestamp.getTime())) return '—'
  return `${new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(timestamp)} UTC`
}

export function Catalogue({ satellites }: { satellites: CatalogueSatellite[] }) {
  const [query, setQuery] = useState('')
  const [type, setType] = useState('All types')
  const typeOptions = [...new Set(satellites.map(satellite => catalogueTypeLabel(satellite.objectType)))].sort()
  const normalizedQuery = query.trim().toLowerCase()
  const results = satellites.filter(satellite => {
    const matchesType = type === 'All types' || catalogueTypeLabel(satellite.objectType) === type
    const matchesQuery = `${satellite.name} ${satellite.noradId} ${satellite.objectType ?? ''}`.toLowerCase().includes(normalizedQuery)
    return matchesType && matchesQuery
  })

  return <>
    <Header eyebrow="PostgreSQL catalogue" title="Satellite catalogue" desc="Search satellite records and their latest persisted orbit-element provenance." />
    <div className="flex items-start gap-3 rounded-md border border-accent-edge bg-accent-soft px-4 py-3 text-sm leading-6 text-muted">
      <Icon name="info" className="mt-0.5 shrink-0 text-accent" />
      <p><strong className="font-semibold text-ink">Source orbital data, not collision predictions.</strong> Catalog records and retrieval details come from PostgreSQL. They do not represent conjunction screening results or collision warnings.</p>
    </div>
    <section className={panel}>
      <div className="flex flex-wrap items-end gap-3 p-4">
        <Search label="Search catalogue" value={query} setValue={setQuery} placeholder="Object name or NORAD ID" />
        <Select label="Object type" value={type} setValue={setType} options={['All types', ...typeOptions]} />
      </div>
      <p className="px-4 pb-3 text-sm text-muted" aria-live="polite">{results.length} of {satellites.length} persisted objects</p>
      <div className="overflow-x-auto" tabIndex={0} aria-label="Scrollable persisted satellite catalogue">
        <table className="w-full whitespace-nowrap text-left text-sm">
          <thead className="border-y border-edge bg-raised text-muted">
            <tr>{['Object', 'NORAD catalog ID', 'Object type', 'Latest element epoch (UTC)', 'Element source', 'Retrieved (UTC)'].map(heading => <th key={heading} scope="col" className="p-3 font-medium first:pl-4">{heading}</th>)}</tr>
          </thead>
          <tbody>
            {results.map(satellite => <tr key={satellite.noradId} className="border-b border-edge last:border-0">
              <td className="py-3 pl-4 font-medium">{satellite.name}</td>
              <td className="p-3 font-mono">{satellite.noradId}</td>
              <td className="p-3">{catalogueTypeLabel(satellite.objectType)}</td>
              <td className="p-3 font-mono">{catalogueTimestamp(satellite.epochUtc)}</td>
              <td className="p-3">{satellite.source && satellite.sourceUrl
                ? <a href={satellite.sourceUrl} target="_blank" rel="noreferrer" className="text-accent hover:underline">{satellite.source}<span className="sr-only"> (opens in a new tab)</span></a>
                : satellite.source ?? '—'}</td>
              <td className="p-3 font-mono">{catalogueTimestamp(satellite.retrievedAtUtc)}</td>
            </tr>)}
          </tbody>
        </table>
        {!results.length && <p className="p-5 text-sm text-muted">{satellites.length ? 'No objects match this search.' : 'No satellite records are stored yet. A successful orbit-data ingestion will populate this catalogue.'}</p>}
      </div>
    </section>
  </>
}

export function Methodology() {
  const topics = [
    ['Catalog screening vs. synthetic analysis', 'The catalogue contains persisted public GP elements and the Events page can show screened close-approach candidates, but neither source supplies the covariance needed for Pc. Catalog candidates therefore remain Not assessed. The Scenario Lab calculates a separate scenario Pc from synthetic inputs and never attaches it to catalog objects.'],
    ['TCA, miss distance, and relative speed', 'Time of closest approach (TCA) is shown in UTC. Miss distance is the modeled center-to-center separation at TCA, and relative speed is the magnitude of the velocity difference. The detail chart uses a straight-line approximation around TCA; it is not an ephemeris.'],
    ['2D Gaussian Pc and covariance', 'The scenario calculator numerically integrates a bivariate Gaussian position density over a circular hard-body region using the Foster 2D-Pc formulation. For state-based inputs, the method combines the objects’ 3D position-covariance blocks at TCA, assumes their errors are independent, and projects them onto the encounter plane perpendicular to relative velocity. The lab accepts an already-projected synthetic 2D covariance, including cross-axis correlation.'],
    ['Independent Monte Carlo comparison', 'Monte Carlo draws from the same 2D Gaussian model using a separate seeded sampling path, counts samples inside the hard-body disk, and reports a 95% Wilson interval. A zero-hit result is shown as zero observed hits with its interval, not as proof that Pc is zero. Sampling uncertainty can be large for rare events.'],
    ['Assumptions and limitations', 'The planar method assumes independent object errors, a Gaussian position-error distribution, and a short, isolated encounter that is adequately represented by rectilinear relative motion at TCA. It does not model cross-object error correlation, time-varying covariance, maneuver uncertainty, non-Gaussian errors, uncertainty in hard-body radius, or all low-relative-speed cases. It is an educational calculation, not an operational assessment or maneuver recommendation.'],
    ['Provenance and assessment status', 'Synthetic scenario results display their user-defined mean position, covariance, correlation, and hard-body radius. Public GP screening candidates remain Not assessed because no real covariance is available. A distance threshold can select candidates for review but is never converted into Pc.'],
  ]
  return <><Header eyebrow="Reference" title="Methodology & data quality" desc="Understand what each number represents, where it comes from, and what it cannot tell you." /><Banner /><section className={`${panel} divide-y divide-edge`}>{topics.map(([title, copy], i) => <details key={title} open={i === 0} className="px-4 sm:px-5"><summary className="min-h-11 py-3 font-medium">{title}</summary><p className="pb-4 text-sm leading-7 text-muted">{copy}</p></details>)}</section><section className={`${panel} mt-4 p-4 sm:p-5`}><h2 className="font-semibold">NASA CARA references</h2><ul className="mt-2 list-inside list-disc space-y-2 text-sm leading-6 text-muted"><li><a className="text-accent hover:underline" href="https://www.nasa.gov/wp-content/uploads/2024/04/ca-handbook-rev-1-appendix-n-update-march-2024.pdf" target="_blank" rel="noreferrer">NASA Conjunction Assessment Handbook, Appendix N: Pc Calculation Approaches</a></li><li><a className="text-accent hover:underline" href="https://github.com/nasa/CARA_Analysis_Tools/blob/master/DistributedMatlab/ProbabilityOfCollision/Pc2D_Foster.m" target="_blank" rel="noreferrer">NASA CARA Analysis Tools: Foster 2D Pc reference implementation</a></li></ul></section></>
}

const landingLinks = [
  { href: viewLink('overview'), label: 'Overview' },
  { href: viewLink('events'), label: 'Events' },
  { href: eventLink('CJ-1042'), label: 'Example encounter' },
  { href: viewLink('lab'), label: 'Scenario lab' },
  { href: viewLink('catalogue'), label: 'Catalogue' },
  { href: viewLink('methodology'), label: 'Methodology' },
]

const landingModules = [
  { view: 'events', icon: 'target', label: 'Inspect close approaches', copy: 'Filter sample events by assessment, then examine the geometry and covariance behind each estimate.' },
  { view: 'lab', icon: 'flask', label: 'Test a synthetic scenario', copy: 'Change the uncertainty inputs and compare a Gaussian probability estimate with Monte Carlo sampling.' },
  { view: 'methodology', icon: 'book', label: 'Understand the methods', copy: 'Trace the data sources, model assumptions, and limits of each result before interpreting it.' },
] as const

function Brand({ onClick }: { onClick?: () => void }) {
  return <a href={viewLink('home')} onClick={onClick} aria-label="ConjunctionLab home" className="inline-flex min-h-11 min-w-0 items-center gap-2.5 rounded text-left">
    <span className="grid size-9 shrink-0 place-items-center rounded-md border border-accent-edge bg-accent-soft text-accent"><Icon name="orbit" size={22} /></span>
    <span className="block leading-tight font-semibold tracking-tight">Conjunction<span className="text-accent">Lab</span></span>
  </a>
}

export function Landing() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const [, view, id] = window.location.hash.split('/')
    const match = nav.find(item => item.id === view)
    if (match) window.location.replace(view === 'events' && events.some(e => e.id === id) ? eventLink(id) : viewLink(match.id))
  }, [])
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => {
      const element = video.current
      if (!element) return
      if (media.matches) {
        element.pause()
      } else {
        void element.play().catch(() => setPlaying(false))
      }
    }
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  return <div className="relative min-h-screen bg-base">
    <header className="absolute inset-x-0 top-3 z-20 px-3 sm:top-4 sm:px-5">
      <div className={`mx-auto flex min-h-14 max-w-[1440px] flex-wrap items-center justify-between gap-x-5 border border-white/15 bg-surface/80 px-3 py-1 shadow-[0_8px_28px_#0005] backdrop-blur-xl sm:px-4 ${menuOpen ? 'rounded-3xl' : 'rounded-full'} xl:rounded-full`}>
        <Brand onClick={() => setMenuOpen(false)} />
        <button type="button" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen} aria-controls="landing-navigation" className="grid size-11 place-items-center rounded-full border border-white/20 hover:bg-white/10 xl:hidden" onClick={() => setMenuOpen(v => !v)}><Icon name={menuOpen ? 'close' : 'menu'} /></button>
        <nav id="landing-navigation" aria-label="Main navigation" className={`${menuOpen ? 'flex' : 'hidden'} order-last w-full flex-col gap-1 border-t border-edge py-2 xl:order-none xl:flex xl:w-auto xl:flex-row xl:items-center xl:gap-0.5 xl:border-0 xl:py-0`}>
          {landingLinks.map(({ href, label }) => <a key={href} href={href} className="inline-flex min-h-11 items-center rounded-full px-2.5 text-sm font-medium text-ink hover:bg-white/10 hover:text-white">{label}</a>)}
        </nav>
        <span className="hidden items-center gap-2 rounded-md border border-accent-edge bg-accent-soft px-2.5 py-1 font-mono text-xs font-medium tracking-wide text-accent xl:inline-flex"><span className="size-1.5 rounded-full bg-accent" /> EDUCATIONAL MODE</span>
      </div>
    </header>
    <main>
      <section className="relative isolate flex min-h-[min(712px,100svh)] flex-col justify-center overflow-hidden border-b border-edge bg-[#090a09] pt-[72px]">
        <img src={heroPoster} alt="" aria-hidden="true" fetchPriority="high" onError={e => { e.currentTarget.hidden = true; e.currentTarget.style.display = 'none' }} className="pointer-events-none absolute inset-0 -z-30 size-full object-cover object-[64%_center] md:object-center" />
        {!failed && <video ref={video} autoPlay loop muted playsInline preload="auto" poster={heroPoster} aria-hidden="true" onCanPlay={event => { if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) void event.currentTarget.play().catch(() => setPlaying(false)) }} onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => setFailed(true)} className="pointer-events-none absolute inset-0 -z-20 size-full object-cover"><source src={heroVideoUrl} type="video/mp4" /></video>}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(90deg,#090a09f5_0%,#090a09d9_63%,#090a0980_100%),linear-gradient(0deg,#090a09_0%,transparent_30%)] md:bg-[linear-gradient(90deg,#090a09f5_0%,#090a09d9_42%,#090a0929_100%),linear-gradient(0deg,#090a09_0%,transparent_24%)]" />
        <div className="mx-auto w-full max-w-[1440px] px-5 pt-16 pb-20 sm:px-9 sm:pt-20 sm:pb-24 lg:px-12">
          <p className="mb-6 flex items-center gap-3 font-mono text-sm font-medium tracking-[.13em] text-accent uppercase"><span aria-hidden="true" className="h-px w-7 bg-accent" /> Orbital encounter analysis</p>
          <h1 tabIndex={-1} className="max-w-[850px] text-[clamp(2.65rem,6.5vw,5.75rem)] leading-[1.03] font-semibold tracking-[-.065em]">Understand orbital <span className="block text-accent">close approaches.</span></h1>
          <p className="mt-6 max-w-[500px] text-base leading-relaxed text-ink sm:text-lg">Explore sample satellite encounters and see how uncertainty shapes the probability of collision.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href={viewLink('overview')} className="inline-flex min-h-12 items-center justify-center gap-2.5 rounded-md bg-accent-strong px-4 text-sm font-semibold text-black hover:bg-accent-hover focus-visible:outline-accent sm:px-5">Conjunction overview <Icon name="arrow" size={17} /></a>
            <a href={viewLink('catalogue')} className="inline-flex min-h-12 items-center justify-center gap-2.5 rounded-md border border-[#5d635d] bg-surface px-4 text-sm font-medium text-ink hover:border-accent hover:text-accent sm:px-5"><Icon name="satellite" size={18} /> Satellite catalogue</a>
          </div>
          <p className="mt-8 flex items-center gap-2 text-sm text-muted"><Icon name="info" size={16} className="shrink-0 text-accent" /> Educational prototype · Not for operational use</p>
        </div>
        {!failed && <button type="button" aria-label={playing ? 'Pause background video' : 'Play background video'} className="absolute right-5 bottom-4 grid size-11 place-items-center rounded-md border border-edge bg-base hover:text-accent sm:right-9 lg:right-12" onClick={() => { const media = video.current; if (!media) return; if (media.paused) void media.play().catch(() => setPlaying(false)); else media.pause() }}><Icon name={playing ? 'pause' : 'play'} size={17} /></button>}
      </section>
      <section aria-labelledby="workspace-title" className="mx-auto max-w-[1440px] px-5 py-9 sm:px-9 lg:px-12">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2"><h2 id="workspace-title" className="text-xl font-semibold tracking-tight">Explore the workspace</h2><span className="font-mono text-sm text-muted">Sample data · No live feeds</span></div>
        <div className="grid gap-3 md:grid-cols-3">{landingModules.map(item => <a href={viewLink(item.view)} key={item.view} className={`${panel} group flex items-start gap-3.5 p-4 hover:border-accent-edge lg:p-5`}><span className="grid size-9 shrink-0 place-items-center rounded-md border border-edge bg-raised text-accent"><Icon name={item.icon} size={17} /></span><span className="min-w-0"><span className="block font-semibold group-hover:text-accent">{item.label}</span><span className="mt-1 block text-sm leading-6 text-muted">{item.copy}</span></span><Icon name="arrow" size={17} className="mt-1 ml-auto shrink-0 text-accent" /></a>)}</div>
      </section>
    </main>
  </div>
}

function snapshotLabel(snapshot: number | null) {
  if (snapshot === null) return '18 min before session start'
  const time = snapshot - 18 * 60_000
  return `${date(time)} ${utc(time)}`
}

export function Workspace({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const view = pathname.split('/')[1]
  const [mobile, setMobile] = useState(false)
  const [filters, setFilters] = useState(defaultFilters)
  const [snapshot, setSnapshot] = useState<number | null>(null)
  const [now, setNow] = useState<number | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const lastPath = useRef(pathname)
  useEffect(() => {
    const start = Date.now()
    setSnapshot(start)
    setNow(start)
    const timer = window.setInterval(() => setNow(Date.now()), 15_000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    if (lastPath.current !== pathname) {
      lastPath.current = pathname
      setMobile(false)
      document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true })
    }
  }, [pathname])
  const windowLabel = snapshot === null ? '7 days from session start' : `${date(snapshot)} ${utc(snapshot)} – ${date(snapshot + 7 * DAY)} ${utc(snapshot + 7 * DAY)} UTC`
  const currentPath = pathname.replace(/\/+$/, '') || '/'
  const examplePath = eventLink(events[0].id).replace(/\/+$/, '')
  return <div className="min-h-screen">
    <header className="flex min-h-[65px] flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-edge bg-surface px-4 py-2 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button className="grid size-11 shrink-0 place-items-center rounded border border-edge lg:hidden" aria-label={mobile ? 'Close navigation' : 'Open navigation'} aria-expanded={mobile} aria-controls="workspace-sidebar" onClick={() => setMobile(!mobile)}><Icon name={mobile ? 'close' : 'menu'} /></button>
        <Brand />
      </div>
      <nav aria-label="Primary navigation" className="order-3 -mx-4 flex w-[calc(100%+2rem)] min-w-0 items-center gap-1 overflow-x-auto border-t border-edge pt-2 sm:-mx-6 sm:w-[calc(100%+3rem)] lg:order-none lg:mx-0 lg:w-auto lg:flex-1 lg:border-0 lg:pt-0">
        {headerNav.map(item => {
          const href = item.href.replace(/\/+$/, '') || '/'
          const active = item.id === 'events'
            ? currentPath === href || (currentPath.startsWith(`${href}/`) && currentPath !== examplePath)
            : currentPath === href
          return <a key={item.id} href={item.href} aria-current={active ? 'page' : undefined} className={`inline-flex min-h-10 shrink-0 items-center rounded-md border px-3 text-sm font-medium whitespace-nowrap ${active ? 'border-accent-edge bg-accent-soft text-accent' : 'border-transparent text-muted hover:border-edge hover:bg-panel hover:text-ink'}`}>{item.label}</a>
        })}
      </nav>
      <div className="order-2 flex shrink-0 items-center gap-4 lg:order-none"><span className="hidden items-center gap-2 rounded-md border border-accent-edge bg-accent-soft px-2.5 py-1 font-mono text-xs font-medium tracking-wide text-accent sm:inline-flex"><span className="size-1.5 rounded-full bg-accent" /> EDUCATIONAL MODE</span><span className="hidden h-5 w-px bg-edge sm:block" /><span className="flex items-center gap-2 font-mono text-xs text-muted sm:text-sm"><Icon name="clock" size={15} className="hidden sm:block" />{now === null ? 'UTC' : `${utc(now)} UTC`}</span></div>
    </header>
    <div className="lg:grid lg:min-h-[calc(100vh-65px)] lg:grid-cols-[218px_minmax(0,1fr)]">
      <aside id="workspace-sidebar" className={`${mobile ? 'flex' : 'hidden'} flex-col justify-between gap-6 border-b border-edge bg-surface px-3.5 py-5 lg:flex lg:border-r lg:border-b-0`}>
        <nav aria-label="Workspace"><p className="px-3 pb-2 font-mono text-sm tracking-wider text-muted">WORKSPACE</p><div className="grid gap-1">{nav.map((n, i) => <div key={n.id}>{i === 4 && <p className="mt-5 mb-2 border-t border-edge px-3 pt-4 font-mono text-sm tracking-wider text-muted">REFERENCE</p>}<a href={viewLink(n.id)} aria-current={view === n.id ? 'page' : undefined} className={`flex min-h-11 w-full items-center gap-2.5 rounded-md border px-3 text-left text-sm font-medium ${view === n.id ? 'border-accent-edge bg-accent-soft text-accent' : 'border-transparent text-muted hover:bg-panel hover:text-ink'}`} onClick={() => setMobile(false)}><Icon name={n.icon} size={17} className="shrink-0" />{n.label}</a></div>)}</div></nav>
        <div className="rounded-md border border-edge bg-base p-3"><p className="flex items-center gap-2 text-sm font-medium"><Icon name="database" size={16} className="text-accent" />{view === 'catalogue' ? 'Persisted catalogue' : 'Sample dataset'}</p>        <p className="mt-2 text-sm leading-5 text-muted">{view === 'catalogue' || view === 'events' ? 'PostgreSQL · persisted source and screening data' : 'Static fixtures · no live feeds'}</p></div>
      </aside>
      <main className="mx-auto flex w-full max-w-[1700px] min-w-0 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-7 lg:py-7">
        <WorkspaceContext.Provider value={{ snapshot, now, filters, setFilters, showRun: () => dialog.current?.showModal() }}>{children}</WorkspaceContext.Provider>
      </main>
    </div>
    <dialog ref={dialog} aria-labelledby="run-title" className="m-auto w-[calc(100%_-_2rem)] max-w-lg rounded-lg border border-edge bg-panel p-5 text-ink backdrop:bg-black/70">
      <div className="flex items-center justify-between gap-3"><h2 id="run-title" className="text-lg font-semibold">Screening run {screeningRun.id}</h2><form method="dialog"><button aria-label="Close run details" className="grid size-11 place-items-center rounded border border-edge hover:bg-base"><Icon name="close" /></button></form></div><p className="mt-2 mb-3 text-sm leading-6 text-muted">Illustrative catalog-screening fixture. No jobs run and no external feeds are queried.</p><Facts items={[['Status', <Badge level={screeningRun.status} />], ['Started (fixture UTC)', screeningRun.startedAtUtc], ['Duration', `${screeningRun.durationSeconds} s`], ['Horizon', `${screeningRun.horizonDays} days`], ['Objects screened', screeningRun.catalogObjectCount], ['Candidate events', screeningRun.candidateCount], ['Candidates with Pc', screeningRun.assessedCandidateCount], ['Screening threshold', `${screeningRun.screeningThresholdKm} km`], ['Orbit data', screeningRun.orbitDataProvenance], ['Result provenance', screeningRun.resultProvenance], ['TCA display anchor', snapshotLabel(snapshot)], ['Covariance provenance', source]]} />
    </dialog>
  </div>
}
