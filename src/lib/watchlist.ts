export type WatchlistResult = { message: string }

export type WatchlistStore = {
  satelliteExists: (satelliteId: number) => Promise<boolean>
  add: (userId: string, satelliteId: number) => Promise<boolean>
  remove: (userId: string, satelliteId: number) => Promise<boolean>
}

export async function changeWatchlist(
  userId: string | null,
  operation: 'add' | 'remove',
  value: FormDataEntryValue | null,
  store: WatchlistStore,
): Promise<WatchlistResult> {
  if (!userId) return { message: 'Please sign in before changing your watchlist.' }
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value) || Number(value) > 2147483647) {
    return { message: 'Enter a valid NORAD ID.' }
  }
  const satelliteId = Number(value)

  if (operation === 'add') {
    if (!await store.satelliteExists(satelliteId)) {
      return { message: 'That NORAD ID is not in the catalogue. Ingest its data first.' }
    }
    const added = await store.add(userId, satelliteId)
    return { message: added ? 'Satellite added to your watchlist.' : 'This satellite is already on your watchlist.' }
  }

  const removed = await store.remove(userId, satelliteId)
  return { message: removed ? 'Satellite removed from your watchlist.' : 'This satellite is not on your watchlist.' }
}
