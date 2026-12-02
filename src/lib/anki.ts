import { unzipSync } from 'fflate'
import { decompress } from 'fzstd'
import initSqlJs from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { db } from '../db/db'

/** Anki counts a "day" from 4 am, so a late-night review belongs to the day before. */
export const ROLLOVER_HOURS = 4

export interface AnkiDay {
  date: string // local YYYY-MM-DD
  seconds: number
  reviews: number
}

export interface AnkiReview {
  id: number // epoch ms when the answer was given
  time: number // ms spent on the card
  deck: string // full deck name, e.g. "Japanese::N3 Vocab"
}

export const UNKNOWN_DECK = 'Unknown deck'

/** Top-level part of a deck name: "Japanese::N3 Vocab" becomes "Japanese". */
export const topDeck = (name: string) => name.split('::')[0]

/** Review time per deck (optionally merging sub-decks into their top deck), each with its days. */
export function groupByDeck(rows: AnkiReview[], mergeSubdecks: boolean): { deck: string; days: AnkiDay[]; seconds: number }[] {
  const by = new Map<string, AnkiReview[]>()
  for (const r of rows) {
    const key = mergeSubdecks ? topDeck(r.deck) : r.deck
    by.set(key, [...(by.get(key) ?? []), r])
  }
  return [...by.entries()]
    .map(([deck, list]) => {
      const days = groupReviewsByDay(list)
      return { deck, days, seconds: days.reduce((t, d) => t + d.seconds, 0) }
    })
    .filter((d) => d.seconds > 0)
    .sort((a, b) => b.seconds - a.seconds)
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Adds up review time per Anki day. Pure, so it is easy to test. */
export function groupReviewsByDay(rows: Pick<AnkiReview, 'id' | 'time'>[], rolloverHours = ROLLOVER_HOURS): AnkiDay[] {
  const map = new Map<string, { ms: number; n: number }>()
  for (const r of rows) {
    if (!(r.time > 0)) continue
    const d = new Date(r.id - rolloverHours * 3600_000)
    const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    const cur = map.get(key) ?? { ms: 0, n: 0 }
    cur.ms += r.time
    cur.n += 1
    map.set(key, cur)
  }
  return [...map.entries()]
    .map(([date, v]) => ({ date, seconds: Math.round(v.ms / 1000), reviews: v.n }))
    .filter((d) => d.seconds > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
}

const isSqlite = (b: Uint8Array) => String.fromCharCode(...b.slice(0, 15)) === 'SQLite format 3'
const isZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b

/** Finds the SQLite database inside an Anki export (.colpkg / .apkg) or accepts a raw collection file. */
export function extractCollection(bytes: Uint8Array): Uint8Array {
  if (isSqlite(bytes)) return bytes
  if (!isZip(bytes)) throw new Error('This does not look like an Anki file.')
  const files = unzipSync(bytes, { filter: (f) => /^collection\.anki2(1b|1)?$/.test(f.name) })
  const pick = files['collection.anki21b'] ?? files['collection.anki21'] ?? files['collection.anki2']
  if (!pick) throw new Error('No Anki collection was found in this file. Export "Collection" from Anki, not a single deck.')
  const db = files['collection.anki21b'] ? decompress(pick) : pick
  if (!isSqlite(db)) throw new Error('The Anki collection inside this file could not be read.')
  return db
}

type SqlDb = InstanceType<Awaited<ReturnType<typeof initSqlJs>>['Database']>

/** Deck id -> name, from either the newer "decks" table or the older JSON stored in "col". */
function readDeckNames(sqlDb: SqlDb): Map<number, string> {
  const out = new Map<number, string>()
  const clean = (n: string) => n.replace(/\x1f/g, '::')
  try {
    for (const [id, name] of sqlDb.exec('SELECT id, name FROM decks')[0]?.values ?? []) out.set(Number(id), clean(String(name)))
    if (out.size > 0) return out
  } catch {
    /* older format: fall through */
  }
  try {
    const json = sqlDb.exec('SELECT decks FROM col')[0]?.values?.[0]?.[0]
    if (typeof json === 'string') {
      for (const [id, d] of Object.entries(JSON.parse(json) as Record<string, { name?: string }>)) {
        if (d?.name) out.set(Number(id), clean(d.name))
      }
    }
  } catch {
    /* no names available: everything becomes "Unknown deck" */
  }
  return out
}

/** Reads every review (time, moment and deck) from an Anki export. Runs fully on this device. */
export async function readAnkiReviews(file: File): Promise<AnkiReview[]> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const collection = extractCollection(bytes)
  const SQL = await initSqlJs({ locateFile: () => wasmUrl })
  const sqlDb = new SQL.Database(collection)
  try {
    const deckNames = readDeckNames(sqlDb)
    let result
    try {
      // A card sitting in a temporary "filtered" deck keeps its real deck in odid.
      result = sqlDb.exec(
        'SELECT r.id, r.time, CASE WHEN c.odid IS NOT NULL AND c.odid != 0 THEN c.odid ELSE c.did END FROM revlog r LEFT JOIN cards c ON c.id = r.cid WHERE r.time > 0',
      )
    } catch {
      throw new Error('This Anki file has no review history. Export the whole collection, with scheduling information.')
    }
    const rows = result[0]?.values ?? []
    return rows.map(([id, time, did]) => ({
      id: Number(id),
      time: Number(time),
      deck: deckNames.get(Number(did)) ?? UNKNOWN_DECK,
    }))
  } finally {
    sqlDb.close()
  }
}

export interface AnkiPlanItem {
  deck: string
  days: AnkiDay[]
  activityId: number
  goalId?: number
}

/**
 * Adds one entry per deck per day, or updates it if that deck and day were imported before.
 * Never double counts. (Entries from the very first all-decks import are replaced.)
 */
export async function applyAnkiPlan(plan: AnkiPlanItem[]): Promise<{ added: number; updated: number }> {
  let added = 0
  let updated = 0
  await db.transaction('rw', db.timeEntries, async () => {
    const existing = await db.timeEntries.filter((e) => e.source === 'anki').toArray()
    const legacy = existing.filter((e) => !e.ankiDeck).map((e) => e.id!)
    if (legacy.length > 0) await db.timeEntries.bulkDelete(legacy)
    const byKey = new Map(existing.filter((e) => e.ankiDeck).map((e) => [`${e.ankiDeck}|${e.date}`, e]))
    for (const item of plan) {
      for (const d of item.days) {
        const old = byKey.get(`${item.deck}|${d.date}`)
        if (old) {
          await db.timeEntries.update(old.id!, { durationSeconds: d.seconds, activityId: item.activityId, goalId: item.goalId })
          updated++
        } else {
          await db.timeEntries.add({
            activityId: item.activityId,
            goalId: item.goalId,
            date: d.date,
            durationSeconds: d.seconds,
            notes: `Anki: ${item.deck} (${d.reviews} reviews)`,
            createdAt: Date.now(),
            source: 'anki',
            ankiDeck: item.deck,
          })
          added++
        }
      }
    }
  })
  return { added, updated }
}

/** An activity such as "Anki · German", created the first time it is needed. */
export async function ensureAnkiActivity(deck: string): Promise<number> {
  const name = deck === UNKNOWN_DECK || !deck ? 'Anki' : `Anki · ${deck}`
  const found = await db.activities.filter((a) => a.name.trim().toLowerCase() === name.toLowerCase()).first()
  if (found) {
    if (found.archived) await db.activities.update(found.id!, { archived: false })
    return found.id!
  }
  const language = await db.categories.filter((c) => c.name.toLowerCase() === 'language').first()
  return (await db.activities.add({ name, categoryId: language?.id, archived: false })) as number
}
