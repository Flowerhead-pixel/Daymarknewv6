import { useEffect } from 'react'
import { Capacitor } from '@capacitor/core'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { elapsedMs, pauseTimer, resumeTimer, stopTimer, useTimer } from './timer'
import { formatDuration } from './time'

/**
 * In the Android app, a running timer is also shown as a notification in the phone's notification shade.
 * It cannot be swiped away, so you can see your timer while using other apps, and it has Pause / Stop buttons.
 * On the website this does nothing.
 */
const ID = 4242
const CHANNEL = 'timer'
const native = () => Capacitor.isNativePlatform()

let ready: Promise<void> | null = null

async function setup() {
  const { LocalNotifications } = await import('@capacitor/local-notifications')
  await LocalNotifications.createChannel({
    id: CHANNEL,
    name: 'Running timer',
    description: 'Shows your timer while it is running',
    importance: 2, // low: no sound or pop-up
    visibility: 1,
  })
  await LocalNotifications.registerActionTypes({
    types: [
      { id: 'timer-running', actions: [{ id: 'pause', title: 'Pause', foreground: true }, { id: 'stop', title: 'Stop', foreground: true }] },
      { id: 'timer-paused', actions: [{ id: 'resume', title: 'Resume', foreground: true }, { id: 'stop', title: 'Stop', foreground: true }] },
    ],
  })
  await LocalNotifications.addListener('localNotificationActionPerformed', async (e) => {
    if (e.actionId === 'pause') await pauseTimer()
    else if (e.actionId === 'resume') await resumeTimer()
    else if (e.actionId === 'stop') await stopTimer()
  })
}

async function ensurePermission(): Promise<boolean> {
  const { LocalNotifications } = await import('@capacitor/local-notifications')
  let status = await LocalNotifications.checkPermissions()
  if (status.display === 'prompt' || status.display === 'prompt-with-rationale') status = await LocalNotifications.requestPermissions()
  return status.display === 'granted'
}

const clockTime = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true })

/** Keeps the notification in step with the timer. Mount once, near the top of the app. */
export function useTimerNotification() {
  const { timer } = useTimer()
  const activity = useLiveQuery(() => (timer ? db.activities.get(timer.activityId) : undefined), [timer?.activityId])
  const goal = useLiveQuery(() => (timer?.goalId ? db.goals.get(timer.goalId) : undefined), [timer?.goalId])

  useEffect(() => {
    if (!native()) return
    ready ??= setup().catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!native()) return
    let cancelled = false
    ;(async () => {
      try {
        await ready
        const { LocalNotifications } = await import('@capacitor/local-notifications')
        if (cancelled) return
        if (!timer) {
          await LocalNotifications.cancel({ notifications: [{ id: ID }] })
          return
        }
        if (!(await ensurePermission())) return
        const running = timer.state === 'running'
        const name = activity?.name ?? 'Activity'
        const elapsed = elapsedMs(timer, Date.now())
        await LocalNotifications.schedule({
          notifications: [
            {
              id: ID,
              channelId: CHANNEL,
              title: `${running ? 'Timing' : 'Paused'} · ${name}${goal ? ` · ${goal.title}` : ''}`,
              body: running
                ? `Running since ${clockTime(Date.now() - elapsed)}. Open Daymark to see the time.`
                : `Paused at ${formatDuration(Math.floor(elapsed / 1000))}.`,
              ongoing: true,
              autoCancel: false,
              actionTypeId: running ? 'timer-running' : 'timer-paused',
            },
          ],
        })
      } catch {
        /* the notification is a convenience: never let it break the timer */
      }
    })()
    return () => {
      cancelled = true
    }
  }, [timer?.state, timer?.activityId, timer?.goalId, timer?.resumedAt, timer?.accumulatedMs, activity?.name, goal?.title, !timer])
}
