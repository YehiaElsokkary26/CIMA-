import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { boardsApi } from '@/lib/api'
import { useAuthStore } from '@/store/authStore'
import { toast } from '@/store/toastStore'
import { apiErrorMessage } from './useFilms'

/** Your boards. With a film id, each one also says whether it has that film. */
export function useBoards(filmId?: string) {
  const userId = useAuthStore((s) => s.user?.id)
  return useQuery({
    queryKey: ['boards', userId, filmId ?? null],
    queryFn: async () => (await boardsApi.mine(filmId)).data,
    enabled: !!userId,
  })
}

export function useBoard(id: string | null) {
  const userId = useAuthStore((s) => s.user?.id)
  return useQuery({
    queryKey: ['boards', userId, 'one', id],
    queryFn: async () => (await boardsApi.get(id!)).data,
    enabled: !!userId && !!id,
  })
}

/** Putting a film on a board saves it, so the saved lists change too. */
function refresh(qc: QueryClient, filmId?: string) {
  qc.invalidateQueries({ queryKey: ['boards'] })
  qc.invalidateQueries({ queryKey: ['films', 'saved'] })
  if (filmId) qc.invalidateQueries({ queryKey: ['film', filmId] })
}

export function useCreateBoard() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ name, filmId }: { name: string; filmId?: string }) => (await boardsApi.create(name, filmId)).data,
    onSuccess: (_board, { filmId }) => refresh(qc, filmId),
    onError: (err) => toast.error(apiErrorMessage(err, 'Couldn’t make that board. Try again.')),
  })
}

export function useDeleteBoard() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => { await boardsApi.remove(id) },
    onSuccess: () => refresh(qc),
    onError: (err) => toast.error(apiErrorMessage(err, 'Couldn’t delete that board. Try again.')),
  })
}

export function useBoardFilm(filmId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ boardId, on }: { boardId: string; on: boolean }) => {
      await (on ? boardsApi.addFilm(boardId, filmId) : boardsApi.removeFilm(boardId, filmId))
    },
    onSettled: () => refresh(qc, filmId),
    onError: (err) => toast.error(apiErrorMessage(err, 'Couldn’t change that board. Try again.')),
  })
}
