import { Catalogue } from '@/App'
import { prisma } from '@/lib/db'

export const metadata = { title: 'Satellite catalogue' }
export const dynamic = 'force-dynamic'

export default async function Page() {
  const satellites = await prisma.satellite.findMany({
    orderBy: { noradId: 'asc' },
    select: {
      noradId: true,
      name: true,
      objectType: true,
      orbitElementSets: {
        orderBy: [{ epoch: 'desc' }, { retrievedAt: 'desc' }],
        take: 1,
        select: {
          epoch: true,
          source: true,
          sourceUrl: true,
          retrievedAt: true,
        },
      },
    },
  })

  return <Catalogue satellites={satellites.map(satellite => {
    const latestElementSet = satellite.orbitElementSets[0]
    return {
      noradId: satellite.noradId,
      name: satellite.name,
      objectType: satellite.objectType,
      epochUtc: latestElementSet?.epoch.toISOString() ?? null,
      source: latestElementSet?.source ?? null,
      sourceUrl: latestElementSet?.sourceUrl ?? null,
      retrievedAtUtc: latestElementSet?.retrievedAt.toISOString() ?? null,
    }
  })} />
}
