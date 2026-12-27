import { Link } from 'react-router-dom'

export interface Consents {
  age: boolean
  terms: boolean
  transfer: boolean
}

export const NO_CONSENTS: Consents = { age: false, terms: false, transfer: false }
export const allAgreed = (c: Consents) => c.age && c.terms && c.transfer

const LINK = 'font-semibold underline underline-offset-2'

/** The three boxes everyone ticks before posting, voting or saving. None starts ticked. */
export default function ConsentBoxes({ value, onChange }: { value: Consents; onChange: (next: Consents) => void }) {
  const rows: { key: keyof Consents; label: React.ReactNode }[] = [
    { key: 'age', label: 'I’m 18 or older.' },
    {
      key: 'terms',
      label: <>I accept the <Link to="/terms" className={LINK}>terms</Link> and <Link to="/rules" className={LINK}>community rules</Link>.</>,
    },
    {
      key: 'transfer',
      label: <>I agree that my data is stored and processed outside Egypt, as <Link to="/privacy" className={LINK}>privacy</Link> explains.</>,
    },
  ]

  return (
    <fieldset className="flex flex-col border-[1.5px] border-foreground bg-card rounded-2xl overflow-hidden">
      <legend className="sr-only">Before you join</legend>
      {rows.map(({ key, label }) => (
        <label key={key} className="flex items-start gap-3 px-3 py-2.5 min-h-[44px] text-[14px] border-b border-rule last:border-b-0 cursor-pointer">
          <input
            type="checkbox"
            checked={value[key]}
            onChange={(e) => onChange({ ...value, [key]: e.target.checked })}
            className="mt-0.5 w-5 h-5 shrink-0 accent-[#C42320]"
          />
          <span>{label}</span>
        </label>
      ))}
    </fieldset>
  )
}
