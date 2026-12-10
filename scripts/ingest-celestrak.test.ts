import assert from 'node:assert/strict'
import test from 'node:test'
import { parseCelesTrakCsv } from '../src/lib/celestrak'

const header = 'NORAD_CAT_ID,OBJECT_NAME,OBJECT_ID,OBJECT_TYPE,EPOCH,MEAN_MOTION,ECCENTRICITY,INCLINATION,RA_OF_ASC_NODE,ARG_OF_PERICENTER,MEAN_ANOMALY'

test('parses CSV quotes, embedded commas, OMM values, and six-digit catalog IDs', () => {
  const csv = `\uFEFF${header}\r\n100001,"TEST, SATELLITE",2024-001A,PAYLOAD,2026-12-10T00:00:00.000Z,15.5,0.001,51.6,100,20,30\r\n`
  const [record] = parseCelesTrakCsv(csv)

  assert.equal(record.noradId, 100001)
  assert.equal(record.name, 'TEST, SATELLITE')
  assert.equal(record.internationalDesignator, '2024-001A')
  assert.equal(record.epoch.toISOString(), '2026-12-10T00:00:00.000Z')
  assert.equal(record.elements.MEAN_MOTION, 15.5)
  assert.equal(record.rawRecord.NORAD_CAT_ID, '100001')
})

test('interprets timezone-less OMM epochs as UTC while preserving the original row', () => {
  const csv = `${header}\n100001,TEST,2024-001A,PAYLOAD,2026-12-10T00:00:00.123456,15.5,0.001,51.6,100,20,30`
  const [record] = parseCelesTrakCsv(csv)

  assert.equal(record.epoch.toISOString(), '2026-12-10T00:00:00.123Z')
  assert.equal(record.elements.EPOCH, '2026-12-10T00:00:00.123456Z')
  assert.equal(record.rawRecord.EPOCH, '2026-12-10T00:00:00.123456')
})

test('rejects malformed or invalid source records instead of skipping them', () => {
  assert.throws(() => parseCelesTrakCsv(`${header}\n100001,"UNFINISHED`), /opening quote was not closed/)
  assert.throws(
    () => parseCelesTrakCsv(`${header}\n100001,INVALID,2024-001A,PAYLOAD,not-a-date,15.5,0.001,51.6,100,20,30`),
    /Invalid CelesTrak record on CSV row 2/,
  )
})

test('rejects an empty feed and duplicate headers', () => {
  assert.throws(() => parseCelesTrakCsv(''), /empty CSV response/)
  assert.throws(() => parseCelesTrakCsv(`${header},NORAD_CAT_ID\n`), /duplicate column names/)
})
