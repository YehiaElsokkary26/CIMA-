import type { ReactNode } from 'react'
import { Search } from 'lucide-react'
import { cn } from '@/lib/utils'

export function SearchBox({ id, label, placeholder, value, onChange }: {
  id: string
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="k-label text-[13px] text-muted-foreground">{label}</label>
      <div className="flex items-center gap-2 border-[1.5px] border-foreground bg-field px-3 min-h-[48px] rounded-xl">
        <Search size={18} aria-hidden="true" />
        <input
          id={id}
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 bg-transparent self-stretch outline-none text-[16px] min-w-0 placeholder:text-muted-foreground"
        />
      </div>
    </div>
  )
}

/** One choice from a row that scrolls sideways on phones. */
export function Chips({ label, options, value, onChange, lead }: {
  label: string
  options: readonly string[]
  value: string
  onChange: (value: string) => void
  /** Something that scrolls along before the choices, such as a shortcut. */
  lead?: ReactNode
}) {
  return (
    <div className="scroll-x flex gap-1.5 -mx-4 px-4" role="group" aria-label={label}>
      {lead}
      {options.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={value === o}
          onClick={() => onChange(o)}
          className={cn(
            'shrink-0 k-label text-[13px] font-semibold px-3 min-h-[44px] min-w-[44px] border-[1.5px] border-foreground press rounded-full',
            value === o ? 'bg-solid text-solid-foreground' : 'hover:bg-foreground/5',
          )}
        >
          {o}
        </button>
      ))}
    </div>
  )
}

export function LoadMore({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="press w-full min-h-[48px] border-[1.5px] border-foreground k-label text-[13px] font-semibold hover:bg-foreground/5 disabled:opacity-60 rounded-xl"
    >
      {busy ? 'Loading…' : 'Load more'}
    </button>
  )
}
