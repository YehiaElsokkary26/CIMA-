import { localInbox } from '@/lib/authErrors'

/** Only in the local test copy: says no email was sent, and where to find it. */
export default function LocalInbox() {
  if (!localInbox) return null
  return (
    <div className="border-[1.5px] border-foreground bg-k-mustard text-k-ink p-3 flex flex-col gap-2 rounded-2xl overflow-hidden">
      <p className="text-[14px]">
        <b>This is the test copy on your computer.</b> It can’t send real email, so your message is waiting in the test inbox.
      </p>
      <a href={localInbox} target="_blank" rel="noreferrer" className="press min-h-[44px] flex items-center justify-between px-3 bg-k-ink text-k-paper font-extrabold text-[13px] rounded-xl">
        <span>OPEN TEST INBOX</span>
        <span aria-hidden="true">→</span>
      </a>
    </div>
  )
}
