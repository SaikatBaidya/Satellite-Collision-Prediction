import { auth } from '@clerk/nextjs/server'
import { prisma } from '@/lib/db'
import { AddSatellite, RemoveSatellite, SignInPrompt } from './forms'

export const metadata = { title: 'My watchlist' }
export const dynamic = 'force-dynamic'

export default async function Page() {
  const { userId } = await auth()

  if (!userId) {
    return <section className="rounded-lg border border-edge bg-panel p-5">
      <h1 tabIndex={-1} className="text-2xl font-semibold">My watchlist</h1>
      <p className="mt-2 text-sm text-muted">Sign in to manage your private satellite watchlist.</p>
      <SignInPrompt />
    </section>
  }

  const entries = await prisma.watchlistEntry.findMany({
    where: { userId },
    orderBy: [{ createdAt: 'desc' }, { satelliteId: 'asc' }],
    select: { satelliteId: true, satellite: { select: { name: true, objectType: true } } },
  })

  return <>
    <div>
      <p className="mb-2 font-mono text-sm tracking-wider text-accent uppercase">Personal workspace</p>
      <h1 tabIndex={-1} className="text-2xl font-semibold">My watchlist</h1>
      <p className="mt-2 text-sm text-muted">Save catalogue satellites by NORAD ID. Watchlists do not generate alerts or run screening.</p>
    </div>
    <section className="rounded-lg border border-edge bg-panel p-5">
      <h2 className="mb-3 font-semibold">Add a satellite</h2>
      <p className="mb-4 text-sm text-muted">Use an ID from the <a href="/catalogue/" className="text-accent hover:underline">satellite catalogue</a>.</p>
      <AddSatellite />
    </section>
    <section className="rounded-lg border border-edge bg-panel p-5">
      <h2 className="mb-3 font-semibold">Saved satellites</h2>
      {entries.length === 0 ? <p className="text-sm text-muted">Your watchlist is empty.</p> :
        <ul className="divide-y divide-edge">{entries.map(entry =>
          <li key={entry.satelliteId} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div><p className="font-medium">{entry.satellite.name}</p><p className="text-sm text-muted">NORAD {entry.satelliteId} · {entry.satellite.objectType ?? 'Type unknown'}</p></div>
            <RemoveSatellite satelliteId={entry.satelliteId} name={entry.satellite.name} />
          </li>,
        )}</ul>}
    </section>
  </>
}
