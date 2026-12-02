import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { formatDuration } from '../lib/time'
import type { AnkiReview } from '../lib/anki'
import { Button } from './ui/Button'
import { Card, SectionTitle } from './ui/Card'

const MAP_KEY = 'ankiDeckGoals'

/** Brings the time you studied in Anki into Daymark, one entry per deck per day. */
export function AnkiImport() {
  const fileRef = useRef<HTMLInputElement>(null)
  const goals = useLiveQuery(() => db.goals.filter((g) => g.status === 'active' && !g.archived).toArray(), [])
  const saved = useLiveQuery(() => db.settings.get(MAP_KEY), [])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [reviews, setReviews] = useState<AnkiReview[] | null>(null)
  const [merge, setMerge] = useState(true) // treat "Japanese::N3" and "Japanese::Kanji" as one deck "Japanese"
  const [include, setInclude] = useState<Record<string, boolean>>({})
  const [goalOf, setGoalOf] = useState<Record<string, string>>({})
  const [from, setFrom] = useState('')
  const [open, setOpen] = useState(false)
  const [decks, setDecks] = useState<{ deck: string; days: { date: string; seconds: number; reviews: number }[]; seconds: number }[]>([])

  // Recompute the deck list whenever the file or the merge choice changes.
  useEffect(() => {
    if (!reviews) return setDecks([])
    let alive = true
    import('../lib/anki').then((lib) => {
      if (!alive) return
      const list = lib.groupByDeck(reviews, merge)
      setDecks(list)
      const remembered = (saved?.value ?? {}) as Record<string, string>
      setInclude((prev) => Object.fromEntries(list.map((d) => [d.deck, prev[d.deck] ?? true])))
      setGoalOf((prev) => Object.fromEntries(list.map((d) => [d.deck, prev[d.deck] ?? remembered[d.deck] ?? ''])))
    })
    return () => {
      alive = false
    }
  }, [reviews, merge, saved])

  async function onPick(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setMessage('Reading the file. This can take a few seconds…')
    setReviews(null)
    try {
      const lib = await import('../lib/anki')
      const rows = await lib.readAnkiReviews(file)
      if (rows.length === 0) setMessage('No study time was found in this file.')
      else {
        setReviews(rows)
        setMessage('')
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not read that file.')
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const chosen = useMemo(
    () =>
      decks
        .filter((d) => include[d.deck])
        .map((d) => ({ ...d, days: d.days.filter((x) => !from || x.date >= from) }))
        .filter((d) => d.days.length > 0),
    [decks, include, from],
  )
  const chosenTotal = chosen.reduce((s, d) => s + d.days.reduce((t, x) => t + x.seconds, 0), 0)

  async function confirm() {
    if (chosen.length === 0) return
    setBusy(true)
    try {
      const lib = await import('../lib/anki')
      const plan = []
      for (const d of chosen) {
        plan.push({
          deck: d.deck,
          days: d.days,
          activityId: await lib.ensureAnkiActivity(d.deck),
          goalId: goalOf[d.deck] ? Number(goalOf[d.deck]) : undefined,
        })
      }
      const r = await lib.applyAnkiPlan(plan)
      await db.settings.put({ key: MAP_KEY, value: { ...((saved?.value ?? {}) as object), ...goalOf } })
      setMessage(`Done. ${r.added} new entries added, ${r.updated} updated, ${formatDuration(chosenTotal)} in total.`)
      setReviews(null)
    } catch {
      setMessage('Import failed. Nothing was changed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <SectionTitle>Anki study time</SectionTitle>
      <p className="mb-3 text-sm text-mute">
        Count your Anki reviews as study time, deck by deck. Each deck becomes its own activity, such as "Anki · German", and you
        can link it to a goal, so German decks count towards German and Japanese decks towards JLPT.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={busy} onClick={() => fileRef.current?.click()}>
          Choose Anki file
        </Button>
        <Button variant="ghost" onClick={() => setOpen((o) => !o)}>
          {open ? 'Hide steps' : 'How do I get the file?'}
        </Button>
        <input ref={fileRef} type="file" className="hidden" onChange={(e) => onPick(e.target.files?.[0])} />
      </div>

      {open && (
        <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm text-mute">
          <li>Open AnkiDroid and go to the deck list.</li>
          <li>Open the menu (three dots) and choose Export collection. The wording can differ slightly between versions.</li>
          <li>Leave "Include media" off, then save the file or share it to your phone's Files.</li>
          <li>Come back here, tap Choose Anki file and pick it.</li>
        </ol>
      )}

      {reviews && decks.length > 0 && (
        <div className="mt-4 rounded-2xl bg-wash p-4 text-sm">
          <p className="font-semibold">
            {decks.length} deck{decks.length === 1 ? '' : 's'} found. Choose which to import and which goal each belongs to.
          </p>
          <label className="mt-3 flex items-center gap-2">
            <input type="checkbox" className="h-4 w-4" checked={merge} onChange={(e) => setMerge(e.target.checked)} />
            Combine sub-decks into their main deck
          </label>

          <ul className="mt-3 space-y-3">
            {decks.map((d) => (
              <li key={d.deck} className="rounded-2xl bg-white p-3">
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4"
                    checked={include[d.deck] ?? true}
                    onChange={(e) => setInclude((p) => ({ ...p, [d.deck]: e.target.checked }))}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{d.deck}</span>
                    <span className="text-mute">
                      {formatDuration(d.seconds)} over {d.days.length} days
                    </span>
                  </span>
                </label>
                <select
                  className="mt-2 w-full"
                  aria-label={`Goal for ${d.deck}`}
                  value={goalOf[d.deck] ?? ''}
                  onChange={(e) => setGoalOf((p) => ({ ...p, [d.deck]: e.target.value }))}
                >
                  <option value="">No goal</option>
                  {goals?.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>

          <label className="mt-3 block">
            <span className="label-caps">Only from this date (optional)</span>
            <input className="mt-1 w-full" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <p className="mt-3 text-mute">
            This will import {formatDuration(chosenTotal)} from {chosen.length} deck{chosen.length === 1 ? '' : 's'}. Importing again
            later only updates days that changed, so nothing is counted twice. If you logged Anki time by hand for the same days, use
            the date box to start after them.
          </p>
          <div className="mt-3 flex gap-2">
            <Button variant="primary" disabled={busy || chosen.length === 0} onClick={confirm}>
              Import
            </Button>
            <Button variant="ghost" onClick={() => setReviews(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {message && <p className="mt-3 text-sm">{message}</p>}
    </Card>
  )
}
