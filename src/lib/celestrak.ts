import { z } from 'zod'

export const CELESTRAK_GP_SOURCE = 'CelesTrak GP'

const optionalText = z.preprocess(value => value === '' || value === null ? null : value, z.string().nullable().optional())
const optionalNumber = z.preprocess(value => value === '' || value === null ? undefined : value, z.coerce.number().finite().optional())
const finiteNumber = z.coerce.number().finite()
const ommEpoch = z.string()
  .transform(value => /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : `${value}Z`)
  .pipe(z.iso.datetime({ offset: true }))

const ommRecordSchema = z.object({
  NORAD_CAT_ID: z.coerce.number().int().positive().max(999_999_999),
  OBJECT_NAME: z.string().trim().min(1),
  OBJECT_ID: optionalText,
  OBJECT_TYPE: optionalText,
  EPOCH: ommEpoch,
  MEAN_MOTION: finiteNumber.positive(),
  ECCENTRICITY: finiteNumber.min(0).max(1),
  INCLINATION: finiteNumber.min(0).max(180),
  RA_OF_ASC_NODE: finiteNumber,
  ARG_OF_PERICENTER: finiteNumber,
  MEAN_ANOMALY: finiteNumber,
  MEAN_MOTION_DOT: optionalNumber,
  MEAN_MOTION_DDOT: optionalNumber,
  BSTAR: optionalNumber,
  EPHEMERIS_TYPE: optionalNumber,
  ELEMENT_SET_NO: optionalNumber,
  REV_AT_EPOCH: optionalNumber,
  CLASSIFICATION_TYPE: z.preprocess(value => value === '' ? undefined : value, z.enum(['U', 'C']).optional()),
}).passthrough()

export type CelesTrakOmmElements = z.infer<typeof ommRecordSchema>

export interface CelesTrakRecord {
  noradId: number
  name: string
  objectType: string | null
  internationalDesignator: string | null
  epoch: Date
  elements: CelesTrakOmmElements
  rawRecord: Record<string, string | null>
}

export function parseCelesTrakOmmElements(value: unknown): CelesTrakOmmElements {
  const parsed = ommRecordSchema.safeParse(value)
  if (!parsed.success) {
    throw new Error(`Stored CelesTrak OMM elements are invalid: ${z.prettifyError(parsed.error)}`)
  }
  return parsed.data
}

function parseCsvRows(csv: string): string[][] {
  const text = csv.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  let closedQuote = false

  const finishField = () => {
    row.push(field.trim())
    field = ''
    closedQuote = false
  }
  const finishRow = () => {
    finishField()
    if (row.some(value => value !== '')) rows.push(row)
    row = []
  }

  for (let i = 0; i < text.length; i++) {
    const character = text[i]
    if (quoted) {
      if (character === '"' && text[i + 1] === '"') {
        field += '"'
        i++
      } else if (character === '"') {
        quoted = false
        closedQuote = true
      } else {
        field += character
      }
      continue
    }

    if (closedQuote && character !== ',' && character !== '\r' && character !== '\n' && character.trim() !== '') {
      throw new Error(`Malformed CSV: unexpected character after a quoted field at offset ${i}.`)
    }
    if (character === '"' && field === '') {
      quoted = true
    } else if (character === ',') {
      finishField()
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[i + 1] === '\n') i++
      finishRow()
    } else if (!closedQuote) {
      field += character
    }
  }

  if (quoted) throw new Error('Malformed CSV: an opening quote was not closed.')
  if (field !== '' || row.length > 0) finishRow()
  return rows
}

export function parseCelesTrakCsv(csv: string): CelesTrakRecord[] {
  const [headerRow, ...dataRows] = parseCsvRows(csv)
  if (!headerRow?.length) throw new Error('CelesTrak returned an empty CSV response.')

  const headers = headerRow.map(header => header.trim())
  if (new Set(headers).size !== headers.length) throw new Error('CelesTrak CSV contains duplicate column names.')
  const records = dataRows.map((values, index) => {
    if (values.length !== headers.length) {
      throw new Error(`CelesTrak CSV row ${index + 2} has ${values.length} values; expected ${headers.length}.`)
    }

    const rawRecord = Object.fromEntries(headers.map((header, column) => [header, values[column] === '' ? null : values[column]]))
    const parsed = ommRecordSchema.safeParse(rawRecord)
    if (!parsed.success) {
      throw new Error(`Invalid CelesTrak record on CSV row ${index + 2}: ${z.prettifyError(parsed.error)}`)
    }

    const omm = parsed.data
    return {
      noradId: omm.NORAD_CAT_ID,
      name: omm.OBJECT_NAME,
      objectType: omm.OBJECT_TYPE ?? null,
      internationalDesignator: omm.OBJECT_ID ?? null,
      epoch: new Date(omm.EPOCH),
      elements: omm,
      rawRecord,
    }
  })

  if (records.length === 0) throw new Error('CelesTrak returned no GP records for this group.')
  return records
}
