import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { User, UserRole } from '@/types'

interface AuthStore {
  token: string | null
  user: User | null
  role: UserRole | null
  isLoggedIn: boolean
  hasSelectedRole: boolean
  /** Signed in, but hasn't yet ticked 18+ and accepted the terms. */
  needsConsent: boolean
  agreed: () => void

  // Supabase / server path
  setAuth: (token: string, user: User) => void
  setUser: (user: User) => void

  // Role selection (shown after first login when role is not yet set)
  setRole: (role: UserRole) => void

  // Update profile fields
  updateUser: (patch: Partial<User>) => void

  logout: () => void
}

export const useAuthStore = create<AuthStore>()(
  persist(
    (set, get) => ({
      token: null,
      user: null,
      role: null,
      isLoggedIn: false,
      hasSelectedRole: false,
      needsConsent: false,

      agreed: () => set({ needsConsent: false }),

      setAuth: (token, user) => {
        localStorage.setItem('klaket_token', token)
        const hasRole = !!user.role && !user.needsRole
        set({
          token,
          user,
          role: user.role ?? null,
          isLoggedIn: true,
          hasSelectedRole: hasRole,
          needsConsent: !!user.needsConsent,
        })
      },

      setUser: (user) => {
        set({ user, role: user.role ?? get().role })
      },

      setRole: (role) => {
        const user = get().user
        if (!user) return
        const updated = { ...user, role }
        set({ user: updated, role, hasSelectedRole: true })
      },

      updateUser: (patch) => {
        const user = get().user
        if (!user) return
        const updated = { ...user, ...patch }
        set({ user: updated, role: updated.role ?? get().role })
      },

      logout: () => {
        localStorage.removeItem('klaket_token')
        set({ token: null, user: null, role: null, isLoggedIn: false, hasSelectedRole: false, needsConsent: false })
      },
    }),
    {
      name: 'klaket-auth',
      partialize: (state) => ({
        token: state.token,
        user: state.user,
        role: state.role,
        isLoggedIn: state.isLoggedIn,
        hasSelectedRole: state.hasSelectedRole,
        needsConsent: state.needsConsent,
      }),
    }
  )
)
