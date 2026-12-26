import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { rememberReturnPath } from '@/lib/returnPath'
import { useAuthStore } from '@/store/authStore'
import { toast } from '@/store/toastStore'

/**
 * For buttons a visitor can see but not use. Returns true when signed in;
 * otherwise asks them to sign in, and brings them back to this screen after.
 */
export function useAccountGate() {
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn)
  const navigate = useNavigate()
  const { pathname, search } = useLocation()

  return useCallback(() => {
    if (isLoggedIn) return true
    rememberReturnPath(pathname + search)
    toast.info('Sign in or create an account to do that.')
    navigate('/welcome')
    return false
  }, [isLoggedIn, navigate, pathname, search])
}
