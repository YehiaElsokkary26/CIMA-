import { Link, NavLink, useLocation } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import { useFilms, useMyVoteThisWeek } from '@/hooks/useFilms'
import { rememberReturnPath } from '@/lib/returnPath'
import { showsVoteStrip } from '@/lib/voteStrip'
import { getWeekCountdown } from '@/lib/votingUtils'
import { mainNav } from './navLinks'

/** This week's vote, resting on top of the bar. */
function VoteStrip() {
  const { pathname } = useLocation()
  const { data: ballot } = useFilms({ week: 'current', sort: 'votes' })
  const { data: myVote } = useMyVoteThisWeek()
  if (!showsVoteStrip({ pathname, entries: ballot?.length ?? 0, voted: !!myVote?.filmId })) return null

  return (
    <Link
      to="/events"
      className="pointer-events-auto press mx-4 flex items-center justify-between gap-3 min-h-[44px] px-4 rounded-t-2xl bg-k-red text-k-paper text-[13px]"
    >
      <span>Film of the week closes in {getWeekCountdown()}</span>
      <b className="text-[14px]">Vote</b>
    </Link>
  )
}

// A floating ink bar in both themes: the page you're on opens into a paper pill
// with its name, the others stay as icons, and Upload is the red dot.
export default function TabBar() {
  const role = useAuthStore((s) => s.role)
  const location = useLocation()
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn)
  const links = mainNav(role === 'filmmaker', isLoggedIn)

  return (
    <div
      className="fixed bottom-0 inset-x-0 z-40 px-3 pb-2.5 pointer-events-none"
      style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="mx-auto max-w-[520px]">
        <VoteStrip />
        <nav
          aria-label="Main"
          className="pointer-events-auto flex items-center gap-1 h-[68px] px-2.5 rounded-3xl bg-bar text-k-paper border-[1.5px] border-rule shadow-[0_6px_18px_rgba(21,18,14,0.28)]"
        >
          {links.map((link) => {
            const active = location.pathname.startsWith(link.to)
            const Icon = link.icon
            if (link.isUpload) {
              return (
                <NavLink
                  key={link.to}
                  to={link.to}
                  aria-label="Upload a film"
                  className="press shrink-0 w-[52px] h-[52px] rounded-full bg-k-red text-k-paper flex items-center justify-center"
                >
                  <Icon size={24} strokeWidth={2.6} aria-hidden="true" />
                </NavLink>
              )
            }
            return (
              <NavLink
                key={link.to}
                to={link.to}
                aria-label={link.label}
                aria-current={active ? 'page' : undefined}
                // Signing in brings them back to the screen they were on.
                onClick={link.to === '/welcome' ? () => rememberReturnPath(location.pathname + location.search) : undefined}
                className={cn(
                  'press flex items-center justify-center gap-2 h-12 min-w-0 rounded-full transition-[flex-grow] duration-200 motion-reduce:transition-none',
                  active ? 'grow-[2.2] basis-0 bg-k-paper text-k-ink' : 'grow basis-0 hover:text-k-mustard',
                )}
              >
                <Icon size={21} strokeWidth={2.1} aria-hidden="true" />
                {active && <span className="k-label text-[14px] font-bold truncate">{link.label}</span>}
              </NavLink>
            )
          })}
        </nav>
      </div>
    </div>
  )
}
