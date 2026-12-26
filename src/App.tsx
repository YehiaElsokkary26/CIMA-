import { Routes, Route, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useEffect } from 'react'
import { useUIStore } from '@/store/uiStore'
import { useAuthStore } from '@/store/authStore'
import { toast } from '@/store/toastStore'
import { supabase } from '@/lib/supabase'
import { usersApi } from '@/lib/api'
import { useAuthReturn } from '@/lib/authReturn'
import { arrivedSignedIn, rememberReturnPath, returnPath } from '@/lib/returnPath'
import { needsAccount } from '@/lib/access'
import ConsentPage from '@/pages/ConsentPage'
import ToastContainer from '@/components/ui/Toast'
import AppShell from '@/components/layout/AppShell'
import WelcomePage from '@/pages/WelcomePage'
import LoginPage from '@/pages/LoginPage'
import RegisterPage from '@/pages/RegisterPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import OnboardingPage from '@/pages/OnboardingPage'
import HomePage from '@/pages/HomePage'
import EventsPage from '@/pages/EventsPage'
import FilmDetailPage from '@/pages/FilmDetailPage'
import UploadPage from '@/pages/UploadPage'
import ProfilePage from '@/pages/ProfilePage'
import EditProfilePage from '@/pages/EditProfilePage'
import ExplorePage from '@/pages/ExplorePage'
import NotificationsPage from '@/pages/NotificationsPage'
import RevealPage from '@/pages/RevealPage'
import SettingsPage from '@/pages/SettingsPage'
import AdminPage from '@/pages/AdminPage'
import LegalPage from '@/pages/LegalPage'
import NotFoundPage from '@/pages/NotFoundPage'

// ─── Route guards ────────────────────────────────────────────────────────────

// Signing in lands here too: it opens the link they came for, or Home.
function PublicOnlyRoute({ children }: { children: React.ReactNode }) {
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn)
  if (isLoggedIn) return <Navigate to={returnPath()} replace />
  return <>{children}</>
}

/** /discover became Explore: keep the tab and search it was opened with. */
function OldDiscover() {
  const [params] = useSearchParams()
  const next = new URLSearchParams({ tab: params.get('tab') === 'people' ? 'people' : 'posters' })
  const q = params.get('q')
  if (q) next.set('q', q)
  return <Navigate to={`/explore?${next}`} replace />
}

function OnboardingRoute({ children }: { children: React.ReactNode }) {
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn)
  const hasSelectedRole = useAuthStore((s) => s.hasSelectedRole)
  const needsConsent = useAuthStore((s) => s.needsConsent)
  if (!isLoggedIn) return <Navigate to="/welcome" replace />
  if (needsConsent) return <Navigate to="/consent" replace />
  if (hasSelectedRole) return <Navigate to={returnPath()} replace />
  return <>{children}</>
}

function ConsentRoute() {
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn)
  const needsConsent = useAuthStore((s) => s.needsConsent)
  if (!isLoggedIn) return <Navigate to="/welcome" replace />
  if (!needsConsent) return <Navigate to={returnPath()} replace />
  return <ConsentPage />
}

/** The app's screens. Visitors can look around; the rest needs an account that has agreed to the terms. */
function AppRoute({ children }: { children: React.ReactNode }) {
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn)
  const hasSelectedRole = useAuthStore((s) => s.hasSelectedRole)
  const needsConsent = useAuthStore((s) => s.needsConsent)
  const { pathname, search } = useLocation()
  const ready = isLoggedIn && hasSelectedRole && !needsConsent
  useEffect(() => { if (ready) arrivedSignedIn() }, [ready])
  if (!isLoggedIn) {
    if (!needsAccount(pathname)) return <>{children}</>
    rememberReturnPath(pathname + search)
    return <Navigate to="/welcome" replace />
  }
  if (needsConsent) {
    rememberReturnPath(pathname + search)
    return <Navigate to="/consent" replace />
  }
  if (!hasSelectedRole) return <Navigate to="/onboarding" replace />
  return <>{children}</>
}

/** The bare address: Home for members, the welcome screen for everyone else. */
function Start() {
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn)
  return <Navigate to={isLoggedIn ? '/home' : '/welcome'} replace />
}

function FilmmakerRoute({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate()
  const role = useAuthStore((s) => s.role)

  useEffect(() => {
    if (role !== 'filmmaker') {
      toast.error('Only filmmakers can upload films. You can switch on your profile.')
      navigate('/home', { replace: true })
    }
  }, [role, navigate])

  if (role !== 'filmmaker') return null
  return <>{children}</>
}

// ─── App ─────────────────────────────────────────────────────────────────────

export default function App() {
  const { isDarkMode } = useUIStore()
  const { setAuth, logout } = useAuthStore()

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode)
  }, [isDarkMode])

  // Supabase session restoration + auth state sync
  useEffect(() => {
    // Back from Google or a confirmation email: if the last step fails, say so
    // on the sign-in page and don't leave a half-finished sign-in behind.
    const finishReturn = async (err?: any) => {
      const { pending, finish } = useAuthReturn.getState()
      if (!pending) return
      if (!err) return finish()
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
      finish(err.response?.data?.code === 'SUSPENDED'
        ? 'This account has been suspended for breaking the community rules.'
        : 'We couldn’t finish signing you in because Klaket isn’t responding. Try again in a minute.')
    }

    supabase.auth.getSession().then(async ({ data: { session }, error }) => {
      // The saved login is gone or no longer valid: show the app signed out, or
      // everything they try would fail. If Supabase just can't be reached, the
      // login may still be good, so leave it.
      if (!session) finishReturn(new Error('no session'))
      if (!session && error?.name !== 'AuthRetryableFetchError') {
        if (useAuthStore.getState().isLoggedIn) {
          logout()
          toast.error('You’ve been signed out. Sign in again to continue.')
        }
        return
      }
      if (session?.user) {
        try {
          const profile = (await usersApi.get(session.user.id)).data
          setAuth(session.access_token, profile)
          finishReturn()
        } catch (err) { finishReturn(err) }
      }
    })

    // Supabase holds its session lock while it runs this callback (for example
    // when the tab becomes visible again). Our API client asks Supabase for the
    // session on every request, so awaiting one here would wait on that same
    // lock forever and freeze every later request. Do the work after it returns.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        logout()
      } else if (session && (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN')) {
        setTimeout(async () => {
          try {
            const profile = (await usersApi.get(session.user.id)).data
            setAuth(session.access_token, profile)
            finishReturn()
          } catch (err) { finishReturn(err) }
        }, 0)
      }
    })

    return () => subscription.unsubscribe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <>
      <ToastContainer />
      <Routes>
        {/* Public */}
        <Route path="/welcome" element={<PublicOnlyRoute><WelcomePage /></PublicOnlyRoute>} />
        <Route path="/login" element={<PublicOnlyRoute><LoginPage /></PublicOnlyRoute>} />
        <Route path="/register" element={<PublicOnlyRoute><RegisterPage /></PublicOnlyRoute>} />
        <Route path="/forgot-password" element={<PublicOnlyRoute><ForgotPasswordPage /></PublicOnlyRoute>} />
        {/* Not guarded: the reset link signs you in, and the page must stay open. */}
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        {/* Open to everyone */}
        <Route path="/rules" element={<LegalPage doc="rules" />} />
        <Route path="/terms" element={<LegalPage doc="terms" />} />
        <Route path="/privacy" element={<LegalPage doc="privacy" />} />

        {/* Role selection: signed in, no role yet */}
        <Route path="/onboarding" element={<OnboardingRoute><OnboardingPage /></OnboardingRoute>} />
        <Route path="/consent" element={<ConsentRoute />} />

        <Route path="/" element={<Start />} />
        {/* Addresses from before Home, Explore and Events */}
        <Route path="/vote" element={<Navigate to="/events" replace />} />
        <Route path="/discover" element={<OldDiscover />} />
        {/* Old name for the crew screen */}
        <Route path="/cima" element={<Navigate to="/profile/me?tab=crew" replace />} />

        {/* App */}
        <Route element={<AppRoute><AppShell /></AppRoute>}>
          <Route path="/home" element={<HomePage />} />
          <Route path="/explore" element={<ExplorePage />} />
          <Route path="/events" element={<EventsPage />} />
          <Route path="/reveal" element={<RevealPage />} />
          <Route path="/film/:id" element={<FilmDetailPage />} />
          <Route path="/upload" element={<FilmmakerRoute><UploadPage /></FilmmakerRoute>} />
          <Route path="/profile/me/edit" element={<EditProfilePage />} />
          <Route path="/profile/:id" element={<ProfilePage />} />
          <Route path="/crew" element={<Navigate to="/profile/me?tab=crew" replace />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </>
  )
}
