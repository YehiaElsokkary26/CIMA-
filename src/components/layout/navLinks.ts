import { Clapperboard, Home, LogIn, Plus, Ticket, User, type LucideIcon } from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  isUpload?: boolean
}

/** Main destinations. Upload only appears for filmmakers; your crew lives in Profile. */
export function mainNav(isFilmmaker: boolean, signedIn = true): NavItem[] {
  const items: NavItem[] = [
    { to: '/home', label: 'Home', icon: Home },
    { to: '/explore', label: 'Explore', icon: Clapperboard },
  ]
  if (isFilmmaker) items.push({ to: '/upload', label: 'Upload', icon: Plus, isUpload: true })
  items.push(
    { to: '/events', label: 'Events', icon: Ticket },
    signedIn ? { to: '/profile/me', label: 'Profile', icon: User } : { to: '/welcome', label: 'Sign in', icon: LogIn },
  )
  return items
}
