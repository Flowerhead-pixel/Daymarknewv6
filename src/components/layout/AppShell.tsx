import { NavLink, Outlet } from 'react-router-dom'
import { useTimerNotification } from '../../lib/timerNotification'
import { TimerBar } from '../TimerBar'
import { UpdateBanner } from '../UpdateBanner'

const ICONS: Record<string, JSX.Element> = {
  '/': <path d="M3 11.5 12 4l9 7.5M5.5 10v9.5h4.5v-5.5h4v5.5h4.5V10" />,
  '/goals': (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="0.8" fill="currentColor" />
    </>
  ),
  '/time': (
    <>
      <circle cx="12" cy="12.5" r="8" />
      <path d="M12 8v4.8l3 1.7M9.5 2.5h5" />
    </>
  ),
  '/analytics': <path d="M5 20V12M12 20V5M19 20v-9M3 20.5h18" />,
  '/reviews': <path d="M5 4.5h11a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3v-12ZM5 16.5a3 3 0 0 1 3-3h11M9 8.5h6" />,
  '/settings': <path d="M4 7h9M17 7h3M4 17h3M11 17h9M13 4.5v5M7 14.5v5" />,
}

function NavIcon({ to }: { to: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="mx-auto h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[to]}
    </svg>
  )
}

const NAV = [
  { to: '/', label: 'Home' },
  { to: '/goals', label: 'Goals' },
  { to: '/time', label: 'Time' },
  { to: '/analytics', label: 'Analytics' },
  { to: '/reviews', label: 'Reviews' },
  { to: '/settings', label: 'Settings' },
]

export function AppShell() {
  useTimerNotification()
  return (
    <div className="min-h-screen md:flex">
      {/* Desktop: compact sidebar */}
      <aside className="hidden w-48 shrink-0 md:block">
        <div className="sticky top-0 flex h-screen flex-col px-5 py-8">
          <div className="mb-10 text-2xl font-bold tracking-tight">Daymark</div>
          <nav className="flex flex-col gap-1">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                    isActive ? 'bg-ink text-paper' : 'text-mute hover:text-ink'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </aside>

      <main
        className="mx-auto w-full max-w-3xl px-4 pb-32 md:px-10 md:pb-16 md:!pt-12"
        style={{ paddingTop: 'calc(max(env(safe-area-inset-top, 0px), 28px) + 16px)' }}
      >
        <TimerBar />
        <Outlet />
      </main>

      <UpdateBanner />

      {/* Mobile: floating bottom navigation */}
      <nav
        className="fixed inset-x-3 z-40 grid grid-cols-6 gap-0.5 rounded-full bg-ink p-1.5 shadow-xl md:hidden"
        style={{ bottom: 'calc(env(safe-area-inset-bottom) + 12px)' }}
      >
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 rounded-full py-2 text-center text-[10px] font-semibold transition-colors ${
                isActive ? 'bg-paper text-ink' : 'text-white/65'
              }`
            }
          >
            <NavIcon to={item.to} />
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
