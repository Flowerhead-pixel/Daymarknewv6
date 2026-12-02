import { useRef, useState } from 'react'
import { addDays, addMonths, endOfMonth, formatMonthYear, fromISODate, startOfMonth, startOfWeek } from '../lib/dates'
import { useWeekStartsOn } from '../lib/settings'

/**
 * One dot per day of a month. Swipe left/right (or use the arrows) to see other months.
 * Dark = you tracked time that day. Orange = today. Pale = nothing tracked. Outline = still to come.
 * Nothing here is a score: a pale dot is just a day without a logged session.
 */
export function MonthDots({ today, trackedDates }: { today: string; trackedDates: Set<string> }) {
  const weekStartsOn = useWeekStartsOn()
  const [offset, setOffset] = useState(0) // 0 = this month, -1 = last month, ...
  const touchX = useRef<number | null>(null)

  const thisMonth = startOfMonth(today)
  const earliest = trackedDates.size > 0 ? startOfMonth([...trackedDates].sort()[0]) : thisMonth
  const first = addMonths(thisMonth, offset)
  const last = endOfMonth(first)
  const canPrev = first > earliest
  const canNext = offset < 0

  const go = (delta: number) => {
    if (delta < 0 && !canPrev) return
    if (delta > 0 && !canNext) return
    setOffset((o) => o + delta)
  }

  const gridStart = startOfWeek(first, weekStartsOn)
  const days: string[] = []
  for (let d = gridStart; d <= last || days.length % 7 !== 0; d = addDays(d, 1)) days.push(d)

  const heads = weekStartsOn === 1 ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'] : ['S', 'M', 'T', 'W', 'T', 'F', 'S']
  const tracked = days.filter((d) => d >= first && d <= last && d <= today && trackedDates.has(d)).length

  const arrow = (label: string, dir: -1 | 1, enabled: boolean) => (
    <button
      type="button"
      aria-label={label}
      disabled={!enabled}
      onClick={() => go(dir)}
      className="flex h-9 w-9 items-center justify-center rounded-full bg-wash text-lg leading-none disabled:opacity-30"
    >
      {dir < 0 ? '‹' : '›'}
    </button>
  )

  return (
    <div
      onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX.current === null) return
        const dx = e.changedTouches[0].clientX - touchX.current
        touchX.current = null
        if (Math.abs(dx) > 50) go(dx > 0 ? -1 : 1) // swipe right = earlier month
      }}
    >
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-lg font-bold">{formatMonthYear(first)}</h3>
        <div className="flex gap-2">
          {arrow('Previous month', -1, canPrev)}
          {arrow('Next month', 1, canNext)}
        </div>
      </div>
      <div className="grid grid-cols-7 gap-2 text-center text-[10px] font-semibold text-mute">
        {heads.map((h, i) => (
          <span key={i}>{h}</span>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-7 gap-2" role="img" aria-label={`Days with tracked time in ${formatMonthYear(first)}: ${tracked}`}>
        {days.map((d) => {
          if (d < first || d > last) return <span key={d} className="aspect-square" />
          const isToday = d === today
          const future = d > today
          const on = trackedDates.has(d)
          const cls = isToday ? 'bg-accent' : future ? 'border border-line bg-transparent' : on ? 'bg-ink' : 'bg-wash'
          return <span key={d} title={fromISODate(d).toDateString()} className={`aspect-square rounded-full ${cls}`} />
        })}
      </div>
      <p className="mt-3 text-xs text-mute">
        {tracked} {tracked === 1 ? 'day' : 'days'} with time tracked · swipe to change month
      </p>
    </div>
  )
}
