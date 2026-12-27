import { Outlet, useLocation } from 'react-router-dom'
import { useEffect, useRef } from 'react'
import TabBar from './TabBar'
import Sidebar from './Sidebar'
import NavBar from './NavBar'
import { useLiveNotifications } from '@/hooks/useNotifications'

// Screens that bring their own top bar (full-bleed player, step flows).
const OWN_HEADER = [/^\/film\//, /^\/upload/, /^\/reveal/, /^\/notifications/, /^\/events/, /^\/profile\/me\/edit/]

export default function AppShell() {
  const { pathname, search } = useLocation()
  const scrollRef = useRef<HTMLDivElement>(null)
  // Explore's clips fill the phone screen; its other tabs keep the usual bar.
  const clips = pathname === '/explore' && !/[?&]tab=(posters|people)/.test(search)
  const ownHeader = clips || OWN_HEADER.some((r) => r.test(pathname))
  // New notifications update the bell badge on every screen.
  useLiveNotifications()

  // Each screen starts at the top, like a new reel.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [pathname])

  return (
    <div className="flex w-full h-full bg-background overflow-hidden">
      <Sidebar />
      <main className="flex-1 flex flex-col overflow-hidden relative min-w-0">
        {!ownHeader && <NavBar />}
        {/* The reveal is a dark screen all the way down, tab bar space included. */}
        <div ref={scrollRef} className={`flex-1 scroll-container pb-[calc(var(--tabbar)+env(safe-area-inset-bottom)+56px)] lg:pb-10 ${pathname === '/reveal' || clips ? 'bg-k-ink' : ''}`}>
          <Outlet />
        </div>
        <div className="lg:hidden">
          <TabBar />
        </div>
      </main>
    </div>
  )
}
