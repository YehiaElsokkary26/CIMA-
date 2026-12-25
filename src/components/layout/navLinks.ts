import { Clapperboard, Home, Plus, Ticket, User, type LucideIcon } from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  isUpload?: boolean
}

/** Main destinations. Upload only appears for filmmakers; your crew lives in Profile. */
export function mainNav(isFilmmaker: boolean): NavItem[] {
  const items: NavItem[] = [
    { to: '/home', label: 'Home', icon: Home },
    { to: '/explore', label: 'Explore', icon: Clapperboard },
  ]
  if (isFilmmaker) items.push({ to: '/upload', label: 'Upload', icon: Plus, isUpload: true })
  items.push(
    { to: '/events', label: 'Events', icon: Ticket },
    { to: '/profile/me', label: 'Profile', icon: User },
  )
  return items
}
