import { useUIStore } from '@/store/uiStore'
import { cn } from '@/lib/utils'

// Light and dark, as a cinema wall switch. Phones only: the desktop sidebar has its own.
export default function LightsSwitch() {
  const { isDarkMode, toggleDarkMode } = useUIStore()
  const half = 'flex-1 flex items-center justify-center rounded-md text-[11px] font-bold'

  return (
    <button
      type="button"
      role="switch"
      aria-checked={!isDarkMode}
      aria-label="Lights"
      onClick={toggleDarkMode}
      className="lg:hidden press flex items-center justify-between gap-3 min-h-[68px] px-3 py-1.5 border-[1.5px] border-foreground bg-field text-start rounded-xl"
    >
      <span className="flex flex-col">
        <b className="text-[14px]">Lights</b>
        <span className="text-[13px] opacity-80">{isDarkMode ? 'Off, like a screening room' : 'On, like a newsprint page'}</span>
      </span>
      <span aria-hidden="true" className="flex flex-col w-11 h-14 p-[3px] border-[1.5px] border-foreground rounded-lg shrink-0">
        <span className={cn(half, !isDarkMode && 'bg-k-mustard text-k-ink')}>ON</span>
        <span className={cn(half, isDarkMode && 'bg-solid text-solid-foreground')}>OFF</span>
      </span>
    </button>
  )
}
