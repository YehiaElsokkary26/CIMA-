import { useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useUIStore } from '@/store/uiStore'
import { useSearchStore } from '@/store/searchStore'
import { notificationsLabel } from '@/components/ui/UnreadBadge'
import { useUnreadCount } from '@/hooks/useNotifications'
import { useAuthStore } from '@/store/authStore'
import { alertStub } from '@/lib/alertStub'
import SearchField from './SearchField'

// Mobile header. The clapper stripes switch the lights, alerts hang from the top
// edge as a ticket stub, and on Home a question opens search.
export default function NavBar() {
  const { isDarkMode, toggleDarkMode } = useUIStore()
  const query = useSearchStore((s) => s.query)
  const [open, setOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const onHome = useLocation().pathname === '/home'
  const showSearch = onHome && (open || !!query)

  const unread = useUnreadCount()
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn)
  const stub = alertStub(unread)

  return (
    <header className="lg:hidden shrink-0 flex flex-col gap-2 px-4 pt-2 pb-3 bg-background safe-area-top">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex flex-col">
          <button
            type="button"
            onClick={toggleDarkMode}
            className="group self-start h-7 flex items-end pb-[3px]"
            aria-label={isDarkMode ? 'Switch to newsprint (light) theme' : 'Switch to screening room (dark) theme'}
          >
            <span className="clap block h-[9px] w-[86px] origin-left transition-transform group-hover:-rotate-3 group-active:-rotate-12" />
          </button>
          <Link to="/home" aria-label="Klaket home" className="min-h-[36px] flex items-start gap-2">
            <span className="k-display text-[20px] leading-none">KLAKET</span>
            <span lang="ar" className="k-poster text-[18px] leading-none text-hot">كلاكيت</span>
          </Link>
        </div>
        {isLoggedIn && (
          <Link
            to="/notifications"
            aria-label={notificationsLabel(unread)}
            className="press shrink-0 -mt-2 min-w-[52px] min-h-[52px] px-2 pt-2 pb-1.5 flex flex-col items-center justify-end rounded-b-xl bg-k-red text-k-paper leading-none"
          >
            {stub.count && <b className="k-display text-[20px] leading-none">{stub.count}</b>}
            <span className="text-[12px] font-semibold mt-0.5">{stub.word}</span>
          </Link>
        )}
      </div>
      {onHome &&
        (showSearch ? (
          <SearchField ref={inputRef} id="mobile-search" onClose={() => setOpen(false)} />
        ) : (
          <button
            type="button"
            onClick={() => {
              setOpen(true)
              requestAnimationFrame(() => inputRef.current?.focus())
            }}
            className="min-h-[44px] text-start text-[21px] leading-tight border-b-[1.5px] border-foreground press"
            aria-label="Search films"
          >
            What are you in the mood for?
          </button>
        ))}
    </header>
  )
}
