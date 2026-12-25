import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { eventsApi, type NewEvent } from '@/lib/api'
import type { FestivalEventDetail } from '@/lib/events'
import { useAuthStore } from '@/store/authStore'
import { toast } from '@/store/toastStore'
import { apiErrorMessage } from './useFilms'

export function useEvents() {
  return useQuery({ queryKey: ['events'], queryFn: async () => (await eventsApi.list()).data })
}

export function useEvent(id?: string) {
  const userId = useAuthStore((s) => s.user?.id)
  return useQuery({
    queryKey: ['event', id, userId],
    queryFn: async () => (await eventsApi.get(id!)).data,
    enabled: !!id,
  })
}

/** Voting again for the same award moves your vote. */
export function useEventVote(eventId: string) {
  const qc = useQueryClient()
  const userId = useAuthStore((s) => s.user?.id)
  const key = ['event', eventId, userId]
  return useMutation({
    mutationFn: ({ categoryId, filmId }: { categoryId: string; filmId: string }) => eventsApi.vote(eventId, categoryId, filmId),
    // Circle the film straight away.
    onMutate: async ({ categoryId, filmId }) => {
      await qc.cancelQueries({ queryKey: key })
      const before = qc.getQueryData<FestivalEventDetail>(key)
      if (before) qc.setQueryData<FestivalEventDetail>(key, { ...before, myVotes: { ...before.myVotes, [categoryId]: filmId } })
      return { before }
    },
    onError: (err, _vote, ctx) => {
      if (ctx?.before) qc.setQueryData(key, ctx.before)
      toast.error(apiErrorMessage(err, 'Vote failed. Try again.'))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
}

export function useCreateEvent() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (event: NewEvent) => eventsApi.create(event),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['events'] }),
    onError: (err) => toast.error(apiErrorMessage(err, 'Couldn’t create the event. Try again.')),
  })
}

export function useDeleteEvent() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => eventsApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['events'] }),
    onError: (err) => toast.error(apiErrorMessage(err, 'Couldn’t delete the event. Try again.')),
  })
}
