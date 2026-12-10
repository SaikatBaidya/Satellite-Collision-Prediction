'use server'

import { auth } from '@clerk/nextjs/server'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import { changeWatchlist } from '@/lib/watchlist'
import type { WatchlistResult, WatchlistStore } from '@/lib/watchlist'

const store: WatchlistStore = {
  async satelliteExists(satelliteId) {
    return !!await prisma.satellite.findUnique({ where: { noradId: satelliteId }, select: { noradId: true } })
  },
  async add(userId, satelliteId) {
    const result = await prisma.watchlistEntry.createMany({ data: [{ userId, satelliteId }], skipDuplicates: true })
    return result.count > 0
  },
  async remove(userId, satelliteId) {
    const result = await prisma.watchlistEntry.deleteMany({ where: { userId, satelliteId } })
    return result.count > 0
  },
}

async function update(operation: 'add' | 'remove', formData: FormData) {
  const { userId } = await auth()
  const result = await changeWatchlist(userId, operation, formData.get('satelliteId'), store)
  if (userId) revalidatePath('/watchlist')
  return result
}

export async function addSatellite(_state: WatchlistResult, formData: FormData): Promise<WatchlistResult> {
  return update('add', formData)
}

export async function removeSatellite(_state: WatchlistResult, formData: FormData): Promise<WatchlistResult> {
  return update('remove', formData)
}
