import axios from 'axios'
import { useAuthStore } from '@/store/authStore'
import { toast } from '@/store/toastStore'
import type { ReportReason, ReportTarget } from './reportReasons'
import type { FestivalEvent, FestivalEventDetail } from './events'
import type { Film, PastWinner, User, Review, CimaRequest, CimaMember, SentCimaRequest, Notification, Board, BoardSummary } from '@/types'

const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
})

// Attach the Supabase access_token (auto-refreshed by the Supabase client) to
// every request. Supabase Auth is the single source of truth for identity —
// Express only ever trusts req.userId as derived from this verified JWT,
// never anything the client sends in a request body.
api.interceptors.request.use(async (config) => {
  const { supabase } = await import('./supabase')
  const { data: { session } } = await supabase.auth.getSession()
  if (session?.access_token) {
    config.headers.Authorization = `Bearer ${session.access_token}`
  }
  return config
})

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    if (err.response?.status === 403 && err.response.data?.code === 'SUSPENDED') {
      // Several requests can fail at once: sign out and say so only once.
      if (useAuthStore.getState().isLoggedIn) {
        useAuthStore.getState().logout()
        toast.error(err.response.data.message)
      }
      const { supabase } = await import('./supabase')
      supabase.auth.signOut({ scope: 'local' }).catch(() => {})
    }
    if (err.response?.status === 401) {
      // Try to refresh the Supabase session before giving up
      try {
        const { supabase } = await import('./supabase')
        const { data, error } = await supabase.auth.refreshSession()
        if (!error && data.session) {
          // Retry the failed request with the new token
          err.config.headers.Authorization = `Bearer ${data.session.access_token}`
          return axios(err.config)
        }
      } catch { /* ignore */ }
    }
    return Promise.reject(err)
  }
)

// ---- Films --------------------------------------------------------------------
/** Server-side filters and paging for GET /films (a page shorter than `limit` is the last). */
export interface FilmListParams {
  genre?: string
  sort?: 'newest' | 'top' | 'discussed' | 'votes' | 'mix' | 'foryou'
  q?: string
  week?: 'current'
  look?: string
  /** 1 = only films with a trailer. */
  trailer?: 1
  /** Keeps a 'mix' in the same order from page to page. */
  seed?: string
  limit?: number
  offset?: number
}

export const filmsApi = {
  list: (params?: FilmListParams) => api.get<Film[]>('/films', { params }),
  featured: () => api.get<Film>('/films/featured/week'),
  winners: () => api.get<PastWinner[]>('/films/winners'),
  get: (id: string) => api.get<Film>(`/films/${id}`),
  create: (data: {
    title: string; logline: string; rights: boolean; description?: string; genre: string[]; runtime?: number; year?: number
    thumbnailUrl?: string; videoUrl?: string; trailerUrl?: string; aspectRatio?: string
    uploaderRole?: string; clipStart?: number; looks?: string[]; shotNote?: string
  }) => api.post<Film>('/films', data),
  vote: (id: string) => api.post<{ ok: true; votes: number }>(`/films/${id}/vote`),
  myVoteThisWeek: () => api.get<{ filmId: string | null }>('/films/votes/mine'),
  saved: () => api.get<Film[]>('/films/saved'),
  save: (id: string) => api.put<{ saved: true }>(`/films/${id}/save`),
  unsave: (id: string) => api.delete<{ saved: false }>(`/films/${id}/save`),
  update: (id: string, data: { title?: string; description?: string; genre?: string[]; runtime?: number | null; year?: number | null; uploaderRole?: string
    trailerUrl?: string | null; clipStart?: number; looks?: string[]; shotNote?: string
    logline?: string; videoUrl?: string; rights?: boolean }) =>
    api.patch<Film>(`/films/${id}`, data),
  remove: (id: string) => api.delete<{ ok: true }>(`/films/${id}`),
  updateReview: (filmId: string, reviewId: string, data: { body: string; rating?: number | null }) =>
    api.patch<Review>(`/films/${filmId}/reviews/${reviewId}`, data),
  deleteReview: (filmId: string, reviewId: string) => api.delete(`/films/${filmId}/reviews/${reviewId}`),
  rate: (id: string, rating: number) => api.post(`/films/${id}/rate`, { rating }),
  reviews: (id: string) => api.get<Review[]>(`/films/${id}/reviews`),
  addReview: (id: string, data: { rating?: number; body: string }) =>
    api.post<Review>(`/films/${id}/review`, data),
}

// ---- Boards (your own named collections of saved films) -------------------
export const boardsApi = {
  mine: (filmId?: string) => api.get<BoardSummary[]>('/boards', { params: filmId ? { filmId } : undefined }),
  get: (id: string) => api.get<Board>(`/boards/${id}`),
  create: (name: string, filmId?: string) => api.post<{ id: string; name: string }>('/boards', { name, filmId }),
  remove: (id: string) => api.delete<{ ok: true }>(`/boards/${id}`),
  addFilm: (id: string, filmId: string) => api.put(`/boards/${id}/films/${filmId}`),
  removeFilm: (id: string, filmId: string) => api.delete(`/boards/${id}/films/${filmId}`),
}

// ---- Users ------------------------------------------------------------------
export const usersApi = {
  get: (id: string) => api.get<User>(`/users/${id}`),
  films: (id: string) => api.get<Film[]>(`/users/${id}/films`),
  update: (data: Partial<{
    name: string; bio: string; school: string; city: string; topGenre: string
    lookingForCollaborators: boolean; favoriteGenres: string[]; crewRoles: string[]
    avatarUrl: string; bannerUrl: string
  }>) => api.patch<User>('/users/me', data),
  changeRole: (role: 'filmmaker' | 'viewer') =>
    api.post<User>('/users/me/role', { role }),
  /** The three boxes: 18 or over, terms and rules, data stored abroad. */
  agree: () => api.post<{ needsConsent: false }>('/users/me/consents', { age: true, terms: true, transfer: true }),
  /** Permanently deletes your account. The server needs the confirmation word. */
  deleteMe: () => api.delete<{ ok: true }>('/users/me', { data: { confirm: 'DELETE' } }),
}

// ---- Crew (server routes are still named /cima) ----------------------------
export const cimaApi = {
  mine: () => api.get<{ members: CimaMember[]; requests: CimaRequest[]; sent: SentCimaRequest[] }>('/cima/mine'),
  sendRequest: (targetUserId: string) => api.post(`/cima/request/${targetUserId}`),
  acceptRequest: (requestId: string) => api.post(`/cima/accept/${requestId}`),
  declineRequest: (requestId: string) => api.post(`/cima/decline/${requestId}`),
  cancelRequest: (requestId: string) => api.post(`/cima/cancel/${requestId}`),
  removeMember: (userId: string) => api.delete(`/cima/members/${userId}`),
}

// ---- Discover ---------------------------------------------------------------
export const discoverApi = {
  filmmakers: (params?: { genre?: string; city?: string; school?: string }) =>
    api.get<User[]>('/discover/filmmakers', { params }),
}

// ---- Notifications ----------------------------------------------------------
export const notificationsApi = {
  list: () => api.get<Notification[]>('/notifications'),
  unreadCount: () => api.get<{ count: number }>('/notifications/unread-count'),
  markRead: (id: string) => api.patch(`/notifications/${id}/read`),
  markAllRead: () => api.patch('/notifications/read-all'),
}

// ---- Reports and blocking ----------------------------------------------------
export interface ReportInput { targetType: ReportTarget; targetId: string; reason: ReportReason; details?: string }

export const moderationApi = {
  report: (data: ReportInput) => api.post<{ ok: true }>('/reports', data),
  block: (userId: string) => api.put<{ blocked: boolean }>(`/users/${userId}/block`),
  unblock: (userId: string) => api.delete<{ blocked: boolean }>(`/users/${userId}/block`),
  blocked: () => api.get<{ id: string; name: string; avatarUrl?: string }[]>('/users/me/blocks'),
}

// ---- Festival events -------------------------------------------------------
export interface NewEvent {
  name: string; tagline?: string; startsAt: string; endsAt: string; categories: string[]; filmIds: string[]
}

export const eventsApi = {
  list: () => api.get<FestivalEvent[]>('/events'),
  get: (id: string) => api.get<FestivalEventDetail>(`/events/${id}`),
  vote: (eventId: string, categoryId: string, filmId: string) =>
    api.put<{ ok: true }>(`/events/${eventId}/categories/${categoryId}/vote`, { filmId }),
  create: (data: NewEvent) => api.post<{ id: string }>('/admin/events', data),
  remove: (id: string) => api.delete<{ ok: true }>(`/admin/events/${id}`),
}

// ---- Admin (404 for everyone else) --------------------------------------------
export interface OpenReport {
  targetType: ReportTarget
  targetId: string
  filmId?: string
  label: string
  owner?: { id: string; name: string; isAdmin: boolean; suspended: boolean }
  count: number
  firstAt: string
  reports: { reason: ReportReason; details: string | null; createdAt: string; reporter: string | null }[]
}
export interface ResolveInput { targetType: ReportTarget; targetId: string; action: 'dismiss' | 'remove' | 'suspend' }

export const adminApi = {
  reports: () => api.get<OpenReport[]>('/admin/reports'),
  resolve: (data: ResolveInput) => api.post<{ ok: true; closed: number; signInBlocked?: boolean }>('/admin/resolve', data),
  suspended: () => api.get<{ id: string; name: string; email: string; suspendedAt: string }[]>('/admin/suspended'),
  restore: (userId: string) => api.post<{ ok: true }>(`/admin/users/${userId}/restore`),
}

export default api
