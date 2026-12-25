import { CalendarDays, ChartNoAxesColumn, Columns3, ListChecks, Route, Settings as Gear } from 'lucide-react'
import { useTaskEditError } from '../api/hooks'
import { NavLink, Outlet } from 'react-router'

const NAV = [
  { to: '/', label: 'Today', icon: ListChecks },
  { to: '/week', label: 'Week', icon: Columns3 },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/progress', label: 'Progress', icon: ChartNoAxesColumn },
  { to: '/roadmap', label: 'Roadmap', icon: Route },
  { to: '/settings', label: 'Settings', icon: Gear },
]

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2 text-lg font-semibold tracking-tight">
      <span aria-hidden className="flex h-5 items-end gap-0.5">
        <span className="h-5 w-1.5 rounded-[2px]" style={{ background: 'var(--t-coding)' }} />
        <span className="h-3.5 w-1.5 rounded-[2px]" style={{ background: 'var(--t-probability)' }} />
        <span className="h-2.5 w-1.5 rounded-[2px]" style={{ background: 'var(--t-stats)' }} />
      </span>
      lit
    </span>
  )
}

export function Layout() {
  const editError = useTaskEditError()
  return (
    <div className="min-h-dvh md:pl-52">
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:inset-y-0 md:right-auto md:w-52 md:border-t-0 md:border-r md:p-3"
      >
        <div className="hidden px-3 pt-2 pb-5 md:block">
          <Logo />
        </div>
        <ul className="flex md:flex-col md:gap-0.5">
          {NAV.map(({ to, label, icon: Icon }) => (
            <li key={to} className="min-w-0 flex-1">
              <NavLink
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium md:flex-row md:gap-2.5 md:rounded-lg md:px-3 md:py-1.5 md:text-sm ${
                    isActive ? 'text-ink md:bg-sunken' : 'text-muted hover:text-ink'
                  }`
                }
              >
                <Icon aria-hidden className="size-5 md:size-4" />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <main className="mx-auto max-w-6xl px-4 pt-6 pb-28 md:px-8 md:pt-10 md:pb-16">
        <Outlet />
      </main>
      {editError && (
        <p
          role="alert"
          className="fixed inset-x-4 bottom-20 z-30 mx-auto max-w-md rounded-lg border border-line bg-surface px-4 py-3 text-sm shadow-lg md:bottom-6"
        >
          <strong className="font-medium">That change wasn’t saved.</strong> {editError.message}
        </p>
      )}
    </div>
  )
}
