import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { AlertCircle, ShieldCheck } from 'lucide-react'
import { useAuthStore } from '@/store/authStore'
import { useOpenReports, useResolveReport, useRestorePerson, useSuspendedPeople } from '@/hooks/useModeration'
import type { OpenReport, ResolveInput } from '@/lib/api'
import { reasonLabel } from '@/lib/reportReasons'
import { formatTimeAgo, plural } from '@/lib/utils'
import { toast } from '@/store/toastStore'
import { PageTitle, SectionHeader } from '@/components/klaket/primitives'
import Button from '@/components/ui/Button'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import EmptyState from '@/components/ui/EmptyState'
import EventsAdmin from '@/components/admin/EventsAdmin'

type Action = ResolveInput['action']
const KIND = { film: 'Film', note: 'Note', user: 'Person' } as const

/** Admins only. The server checks this too: for anyone else its routes don't exist. */
export default function AdminPage() {
  const isAdmin = useAuthStore((s) => !!s.user?.isAdmin)
  const reports = useOpenReports(isAdmin)
  const suspended = useSuspendedPeople(isAdmin)
  const resolve = useResolveReport()
  const restore = useRestorePerson()
  const [confirm, setConfirm] = useState<{ report: OpenReport; action: Action } | null>(null)

  if (!isAdmin) return <Navigate to="/home" replace />

  const run = (report: OpenReport, action: Action) =>
    resolve.mutate(
      { targetType: report.targetType, targetId: report.targetId, action },
      {
        onSuccess: (res) => {
          if (action === 'suspend' && res.signInBlocked === false) {
            toast.error('Suspended in Klaket, but Supabase didn’t block their sign-in. Ban them in Supabase → Authentication too.')
          } else {
            toast.success({ dismiss: 'Report dismissed.', remove: `${KIND[report.targetType]} removed.`, suspend: 'Account suspended.' }[action])
          }
        },
        onSettled: () => setConfirm(null),
      },
    )

  return (
    <div className="min-h-full">
      <div className="max-w-3xl mx-auto px-4 pt-2 pb-8 flex flex-col gap-6">
        <PageTitle en="ADMIN" ar="الإدارة" />

        <section className="flex flex-col gap-3" aria-label="Open reports">
          <SectionHeader title="OPEN REPORTS" meta={reports.data ? `${reports.data.length} to review` : undefined} />
          {reports.isPending ? (
            <div className="skeleton h-32" role="status" aria-label="Loading reports" />
          ) : reports.isError ? (
            <EmptyState
              icon={AlertCircle}
              title="Couldn’t load reports"
              subtitle="Something went wrong reaching the server."
              action={<Button variant="solid" size="sm" onClick={() => reports.refetch()}>Retry</Button>}
            />
          ) : reports.data.length === 0 ? (
            <EmptyState icon={ShieldCheck} title="All clear" subtitle="Nothing is waiting for review." />
          ) : (
            <ul className="flex flex-col gap-3">
              {reports.data.map((r) => (
                <li key={`${r.targetType}-${r.targetId}`} className="border-[1.5px] border-foreground bg-card rounded-2xl overflow-hidden">
                  <div className="p-3.5 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2 k-label text-[13px] font-semibold">
                      <span className="text-hot">{KIND[r.targetType]} · {plural(r.count, 'report')}</span>
                      <span className="text-muted-foreground">{formatTimeAgo(r.firstAt)}</span>
                    </div>
                    <p className="text-[16px] font-bold break-words">{r.label}</p>
                    <p className="text-[13px] flex flex-wrap gap-x-3">
                      {r.owner && r.targetType !== 'user' && <span className="text-muted-foreground">By {r.owner.name}</span>}
                      {r.filmId && <Link to={`/film/${r.filmId}`} className="font-semibold underline underline-offset-2 relative after:absolute after:content-[''] after:inset-x-0 after:-inset-y-3.5">Open the film</Link>}
                      {r.owner && <Link to={`/profile/${r.owner.id}`} className="font-semibold underline underline-offset-2 relative after:absolute after:content-[''] after:inset-x-0 after:-inset-y-3.5">Open their profile</Link>}
                    </p>
                    <ul className="flex flex-col gap-1 border-t border-rule pt-2">
                      {r.reports.map((x, i) => (
                        <li key={i} className="text-[13.5px] break-words">
                          <b>{reasonLabel(x.reason)}</b>{x.details ? `: ${x.details}` : ''}
                          <span className="text-muted-foreground"> · {x.reporter ?? 'Deleted account'}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex border-t-[1.5px] border-foreground divide-x-[1.5px] divide-foreground">
                    <button type="button" disabled={resolve.isPending} onClick={() => run(r, 'dismiss')} className="press flex-1 min-h-[46px] font-extrabold text-[13px] hover:bg-foreground/5 disabled:opacity-60">
                      DISMISS
                    </button>
                    {r.targetType !== 'user' && (
                      <button type="button" disabled={resolve.isPending} onClick={() => setConfirm({ report: r, action: 'remove' })} className="press flex-1 min-h-[46px] font-extrabold text-[13px] text-hot hover:bg-hot/10 disabled:opacity-60">
                        REMOVE {KIND[r.targetType].toUpperCase()}
                      </button>
                    )}
                    {r.owner && !r.owner.isAdmin && !r.owner.suspended && (
                      <button type="button" disabled={resolve.isPending} onClick={() => setConfirm({ report: r, action: 'suspend' })} className="press flex-1 min-h-[46px] font-extrabold text-[13px] text-hot hover:bg-hot/10 disabled:opacity-60">
                        SUSPEND
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <EventsAdmin />

        {!!suspended.data?.length && (
          <section className="flex flex-col gap-2" aria-label="Suspended accounts">
            <SectionHeader title="SUSPENDED" meta={plural(suspended.data.length, 'account')} />
            <ul className="border-[1.5px] border-foreground rounded-2xl overflow-hidden">
              {suspended.data.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 p-3 border-b border-rule last:border-b-0">
                  <span className="min-w-0 flex flex-col">
                    <b className="text-[14px] truncate">{p.name}</b>
                    <span className="text-[13px] text-muted-foreground truncate">{p.email} · {formatTimeAgo(p.suspendedAt)}</span>
                  </span>
                  <button
                    type="button"
                    disabled={restore.isPending}
                    onClick={() => restore.mutate(p.id, { onSuccess: () => toast.success(`${p.name} can sign in again.`) })}
                    className="press shrink-0 min-h-[44px] px-3 border-[1.5px] border-foreground k-label text-[13px] font-semibold hover:bg-foreground/5 disabled:opacity-60 rounded-full"
                  >
                    Restore
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {confirm && (
        <ConfirmDialog
          title={confirm.action === 'suspend' ? `Suspend ${confirm.report.owner?.name}?` : `Remove this ${confirm.report.targetType}?`}
          body={
            confirm.action === 'suspend'
              ? 'They won’t be able to sign in, and their films and notes will be hidden. You can restore them later.'
              : confirm.report.targetType === 'film'
                ? 'The film, its files, votes and notes will be deleted for good. The filmmaker is told it broke the rules.'
                : 'The note will be deleted for good. Its author is told it broke the rules.'
          }
          confirm={confirm.action === 'suspend' ? 'SUSPEND' : 'REMOVE'}
          busy={resolve.isPending}
          onConfirm={() => run(confirm.report, confirm.action)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  )
}
