import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { adminApi, moderationApi, type ReportInput, type ResolveInput } from '@/lib/api'
import { useAuthStore } from '@/store/authStore'
import { toast } from '@/store/toastStore'

/** The server's own message when it sent one, otherwise the fallback. */
function messageFrom(err: unknown, fallback: string): string {
  const msg = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message
  return typeof msg === 'string' ? msg : fallback
}

export function useReport() {
  return useMutation({ mutationFn: (input: ReportInput) => moderationApi.report(input) })
}

export function reportErrorMessage(err: unknown) {
  return messageFrom(err, 'Couldn’t send your report. Check your connection and try again.')
}

/** Block or unblock someone. Pass the state you want it to end up in. */
export function useSetBlocked() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ userId, blocked }: { userId: string; blocked: boolean }) =>
      blocked ? moderationApi.block(userId) : moderationApi.unblock(userId),
    // Blocking changes films, notes, people, crew and notifications alike.
    onSuccess: () => qc.invalidateQueries(),
    onError: (err) => toast.error(messageFrom(err, 'That didn’t work. Try again.')),
  })
}

export function useBlockedPeople() {
  const userId = useAuthStore((s) => s.user?.id)
  return useQuery({
    queryKey: ['blocks', userId],
    queryFn: async () => (await moderationApi.blocked()).data,
    enabled: !!userId,
  })
}

// ---- admin ----
export function useOpenReports(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'reports'],
    queryFn: async () => (await adminApi.reports()).data,
    enabled,
    refetchInterval: 60 * 1000,
  })
}

export function useSuspendedPeople(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'suspended'],
    queryFn: async () => (await adminApi.suspended()).data,
    enabled,
  })
}

export function useResolveReport() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: ResolveInput) => (await adminApi.resolve(input)).data,
    onSuccess: () => qc.invalidateQueries(),
    onError: (err) => {
      toast.error(messageFrom(err, 'That didn’t work. Try again.'))
      // Another admin may have handled it already.
      qc.invalidateQueries({ queryKey: ['admin'] })
    },
  })
}

export function useRestorePerson() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (userId: string) => adminApi.restore(userId),
    onSuccess: () => qc.invalidateQueries(),
    onError: (err) => toast.error(messageFrom(err, 'Couldn’t restore that account. Try again.')),
  })
}
