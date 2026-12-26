import {
  ArrowLeft, CalendarDays, ChartLine, ChartNoAxesColumn, Columns3, GraduationCap, House, ListChecks, NotebookPen, Route, Settings as Gear, Sigma, Undo2,
} from 'lucide-react'
import { useSettings, useTaskEditError, useToday } from '../api/hooks'
import { NavLink, Outlet, useLocation } from 'react-router'
import { SyncStatus } from './SyncStatus'

const NAV = [
  { to: '/', label: 'Home', icon: House },
  { to: '/today', label: 'Today', icon: ListChecks },
  { to: '/week', label: 'Week', icon: Columns3 },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/journal', label: 'Journal', icon: NotebookPen },
  { to: '/progress', label: 'Progress', icon: ChartNoAxesColumn },
  { to: '/roadmap', label: 'Roadmap', icon: Route },
  { to: '/settings', label: 'Settings', icon: Gear },
  { to: '/sat', label: 'SAT', icon: GraduationCap },
]

/** The SAT section swaps the whole menu for its own. */
const SAT_NAV = [
  { to: '/sat', label: 'Today', icon: ListChecks },
  { to: '/sat/plan', label: 'Plan', icon: Columns3 },
  { to: '/sat/math', label: 'Math', icon: Sigma },
  { to: '/sat/tests', label: 'Tests', icon: ChartLine },
  { to: '/sat/mistakes', label: 'Mistakes', icon: Undo2 },
  { to: '/', label: 'Home', icon: ArrowLeft },
]

const WIDE_ONLY = ['/journal', '/settings', '/sat']

export function Logo() {
  return <span className="font-serif text-3xl tracking-tight">lit</span>
}

/** Contest countdown and sync state, out of the way at the foot of the sidebar. */
function SideStatus() {
  const settings = useSettings()
  const connected = !!settings.data?.leetcode_username
  const today = useToday(false) // no plan needed here, and reading one would create it
  if (!settings.data || !today.data) return null
  const n = today.data.days_until_contest
  return (
    <div className="mt-auto hidden border-t border-line px-5 py-4 md:block">
      {n !== null && n >= 0 && (
        <p className="mb-3 text-sm text-muted">
          <span className="block font-serif text-3xl text-ink">{n === 0 ? 'Today' : `${n} day${n === 1 ? '' : 's'}`}</span>
          {n === 0 ? 'is the contest' : 'to the contest'}
        </p>
      )}
      {connected && <SyncStatus last={today.data.last_sync} />}
    </div>
  )
}

export function Layout() {
  const editError = useTaskEditError()
  const sat = /^\/sat(\/|$)/.test(useLocation().pathname)
  return (
    <div className="min-h-dvh md:pl-48">
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:inset-y-0 md:right-auto md:flex md:w-48 md:flex-col md:border-t-0 md:border-r md:bg-bg"
      >
        <div className="hidden px-5 pt-4 pb-5 md:block">
          <Logo />
          {sat && <span className="ml-2 text-sm font-medium text-muted">SAT</span>}
        </div>
        <ul className="flex md:flex-col">
          {(sat ? SAT_NAV : NAV).map(({ to, label, icon: Icon }) => (
            // Nine don't fit on a phone, so Home links to these three there.
            <li key={to} className={`min-w-0 flex-1 md:flex-none ${!sat && WIDE_ONLY.includes(to) ? 'max-md:hidden' : ''}`}>
              <NavLink
                to={to}
                end={to === '/' || to === '/sat'}
                className={({ isActive }) =>
                  `flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium md:flex-row md:gap-2.5 md:border-l-[3px] md:px-[17px] md:py-2 md:text-sm ${
                    isActive ? 'text-ink md:border-accent md:bg-band' : 'text-muted hover:text-ink md:border-transparent'
                  }`
                }
              >
                <Icon aria-hidden className="size-5 md:size-4" />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
        {!sat && <SideStatus />}
      </nav>
      <main className="flex min-h-dvh flex-col pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:pb-0">
        <Outlet />
      </main>
      {editError && (
        <p
          role="alert"
          className="fixed inset-x-4 bottom-20 z-30 mx-auto max-w-md rounded-md border border-line bg-surface px-4 py-3 text-sm shadow-lg md:bottom-6"
        >
          <strong className="font-medium">That change wasn’t saved.</strong> {editError.message}
        </p>
      )}
    </div>
  )
}
