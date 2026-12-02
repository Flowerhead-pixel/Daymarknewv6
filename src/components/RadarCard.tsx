import { useState } from 'react'
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip } from 'recharts'
import { formatDuration } from '../lib/time'
import { Card, SectionTitle } from './ui/Card'

export interface BalanceItem {
  name: string
  seconds: number
}
export interface CommitItem {
  name: string
  plannedSeconds: number
  actualSeconds: number
}

type View = 'commit' | 'balance'
const short = (s: string) => (s.length > 11 ? s.slice(0, 10) + '…' : s)
const tick = { fill: '#6B6B66', fontSize: 11 }

/**
 * Radar chart with two views:
 *  - Commitment: each axis is a goal with weekly hours. 100% (dashed ring) = the plan, the dark shape = what you did.
 *  - Balance: each axis is a category, showing hours so you can see which areas get your time and which get none.
 */
const PERIODS: { key: string; label: string }[] = [
  { key: 'thisWeek', label: 'This week' },
  { key: 'thisMonth', label: 'This month' },
  { key: 'lastMonth', label: 'Last month' },
]

export function RadarCard({
  commit,
  balance,
  preset,
  onPreset,
}: {
  commit: CommitItem[]
  balance: BalanceItem[]
  preset: string
  onPreset: (key: string) => void
}) {
  const canCommit = commit.length >= 3
  const canBalance = balance.length >= 3
  const [view, setView] = useState<View>(canCommit ? 'commit' : 'balance')
  const empty = !canCommit && !canBalance
  const active: View = view === 'commit' && !canCommit ? 'balance' : view === 'balance' && !canBalance ? 'commit' : view

  const data =
    active === 'commit'
      ? commit.map((c) => ({
          axis: short(c.name),
          full: c.name,
          plan: 100,
          value: c.plannedSeconds > 0 ? Math.round((c.actualSeconds / c.plannedSeconds) * 100) : 0,
          text: `${formatDuration(c.actualSeconds)} of ${formatDuration(c.plannedSeconds)}`,
        }))
      : balance.map((b) => ({
          axis: short(b.name),
          full: b.name,
          value: Math.round((b.seconds / 3600) * 10) / 10,
          text: formatDuration(b.seconds),
        }))
  const max = Math.max(...data.map((d) => d.value), active === 'commit' ? 100 : 1)
  const top = active === 'commit' ? Math.ceil(max / 50) * 50 : Math.ceil(max)

  const tab = (v: View, label: string, enabled: boolean) => (
    <button
      type="button"
      disabled={!enabled}
      onClick={() => setView(v)}
      className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors disabled:opacity-40 ${
        active === v ? 'bg-ink text-paper' : 'bg-wash text-ink'
      }`}
    >
      {label}
    </button>
  )

  return (
    <Card>
      <SectionTitle>Shape of your time</SectionTitle>
      <div className="mb-2 flex flex-wrap gap-2">
        {tab('commit', 'Commitments', canCommit)}
        {tab('balance', 'Balance', canBalance)}
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Radar period">
        {PERIODS.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => onPreset(p.key)}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${
              preset === p.key ? 'border-ink text-ink' : 'border-line text-mute'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      {empty ? (
        <p className="py-6 text-sm text-mute">
          Not enough to draw a shape for this period. A radar needs at least 3 goals with weekly hours, or 3 categories with tracked time.
        </p>
      ) : (
      <>
      <p className="text-sm text-mute">
        {active === 'commit'
          ? 'Each point is a goal. The dashed ring is 100% of its weekly hours; the dark shape is what you actually did.'
          : 'Each point is a category, in hours. A dent shows an area that got little time in this period.'}
      </p>
      <div className="h-72 w-full" role="img" aria-label="Radar chart">
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={data} outerRadius="58%">
            <PolarGrid stroke="#D8D5CD" />
            <PolarAngleAxis dataKey="axis" tick={tick} />
            <PolarRadiusAxis domain={[0, top]} tick={false} axisLine={false} />
            {active === 'commit' && (
              <Radar dataKey="plan" stroke="#6B6B66" strokeDasharray="4 4" fill="none" isAnimationActive={false} />
            )}
            <Radar dataKey="value" stroke="#111111" fill="#111111" fillOpacity={0.22} strokeWidth={2} dot={{ r: 3, fill: '#111111' }} isAnimationActive={false} />
            <Tooltip
              formatter={(_v, _n, item) => (item?.payload as { text: string }).text}
              labelFormatter={(_l, items) => (items?.[0]?.payload as { full: string } | undefined)?.full ?? ''}
              contentStyle={{ border: '1px solid #D8D5CD', borderRadius: 12, boxShadow: 'none', fontSize: 13 }}
            />
          </RadarChart>
        </ResponsiveContainer>
      </div>
      <p className="text-center text-xs text-mute">Outer edge = {active === 'commit' ? `${top}% of plan` : `${top}h`}. Tap a point for the exact number.</p>
      </>
      )}
    </Card>
  )
}
