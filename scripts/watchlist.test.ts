import assert from 'node:assert/strict'
import test from 'node:test'
import { changeWatchlist } from '../src/lib/watchlist'
import type { WatchlistStore } from '../src/lib/watchlist'

function createStore() {
  const entries = new Set<string>()
  const store: WatchlistStore = {
    async satelliteExists(id) { return id === 25544 },
    async add(userId, id) {
      const key = `${userId}:${id}`
      if (entries.has(key)) return false
      entries.add(key)
      return true
    },
    async remove(userId, id) { return entries.delete(`${userId}:${id}`) },
  }
  return { entries, store }
}

test('requires authentication and validates NORAD IDs before accessing data', async () => {
  const { entries, store } = createStore()
  assert.match((await changeWatchlist(null, 'add', '25544', store)).message, /sign in/i)
  for (const id of ['', '0', '-1', '1.5', '12abc', '2147483648']) {
    assert.match((await changeWatchlist('user-a', 'add', id, store)).message, /valid NORAD ID/)
  }
  assert.equal(entries.size, 0)
})

test('adds only catalogue satellites and handles duplicate additions', async () => {
  const { entries, store } = createStore()
  assert.match((await changeWatchlist('user-a', 'add', '999', store)).message, /not in the catalogue/)
  assert.match((await changeWatchlist('user-a', 'add', '25544', store)).message, /added/)
  assert.match((await changeWatchlist('user-a', 'add', '25544', store)).message, /already/)
  assert.equal(entries.size, 1)
})

test('removing a satellite does not affect another user’s watchlist', async () => {
  const { entries, store } = createStore()
  await changeWatchlist('user-a', 'add', '25544', store)
  await changeWatchlist('user-b', 'add', '25544', store)
  assert.match((await changeWatchlist('user-a', 'remove', '25544', store)).message, /removed/)
  assert.match((await changeWatchlist('user-a', 'remove', '25544', store)).message, /not on your watchlist/)
  assert.equal(entries.has('user-b:25544'), true)
})
