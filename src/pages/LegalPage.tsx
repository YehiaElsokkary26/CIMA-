import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Clap, Wordmark } from '@/components/klaket/primitives'

/** Change this whenever the wording below changes. */
const UPDATED = '19 December 2026'
const CONTACT = (import.meta.env.VITE_CONTACT_EMAIL as string | undefined)?.trim()

interface Section { title: string; body: string[] }
export type LegalDoc = 'privacy' | 'terms' | 'rules'

const contactLine = CONTACT ? `Write to ${CONTACT}.` : 'Contact the person who runs this copy of Klaket.'

const DOCS: Record<LegalDoc, { title: string; intro: string; sections: Section[] }> = {
  privacy: {
    title: 'PRIVACY',
    intro: 'What Klaket knows about you, why, and how to remove it.',
    sections: [
      { title: 'What we keep', body: [
        'Your account: name, email address and password. Passwords are stored scrambled, so we can’t read them.',
        'If you continue with Google, Google gives us your name, email address and profile picture link. We never see your Google password.',
        'Your profile, if you fill it in: photo, banner, bio, school, city, genres and crew roles.',
        'What you do here: films, posters and trailers you upload, notes, ratings, votes, saved films, crew and call sheets, notifications, people you block and reports you send.',
        'Technical records: the services that run Klaket log things like IP addresses and times, to keep it working and secure.',
      ] },
      { title: 'Who sees it', body: [
        'Treat your name, profile, films, notes, the rating next to a note and the size of your crew as public.',
        'Your email, saved films, votes, blocks and the names in your crew aren’t shown to other members. Votes appear only as totals.',
        'Filmmakers are told who rated or left a note on their film.',
        'Klaket’s admins can see reports, including who sent them.',
      ] },
      { title: 'What we don’t do', body: ['We don’t sell your data, show ads or use advertising trackers.'] },
      { title: 'Who helps us run it', body: [
        'Supabase stores accounts, data and files. Our hosting company runs the site, and an email service sends confirmation and password emails. Your data may be stored in another country.',
        'The site loads its fonts from Google Fonts, and the sign-in and sign-up pages load Google’s sign-in button, so Google receives your IP address. Google may also set its own cookies for that button.',
      ] },
      { title: 'On your device', body: ['We store your sign-in and theme in your browser’s local storage. We don’t use advertising cookies.'] },
      { title: 'How long, and your choices', body: [
        'We keep your data while you have an account. You can edit your profile, films and notes at any time.',
        'Settings → Delete my account removes your profile, films, files, notes, votes and crew. Copies in backups may last a little longer, and we may keep a short record of reports about broken rules.',
        'You can also ask us for a copy of your data, or to correct or delete it.',
      ] },
      { title: 'Age', body: ['Klaket is for people aged 13 and over, or older where your country’s law sets a higher age.'] },
      { title: 'Questions', body: [contactLine] },
    ],
  },
  terms: {
    title: 'TERMS',
    intro: 'The agreement between you and Klaket when you use it.',
    sections: [
      { title: 'Your account', body: [
        'You must be at least 13, or older where your country’s law says so. Use a real email address, keep your password to yourself, and have one account per person.',
      ] },
      { title: 'Your films stay yours', body: [
        'You keep all rights to what you upload. You give Klaket permission to store it, show it and make copies at other sizes or formats, only to run the service. That permission ends when you delete it, apart from backup copies that expire later.',
        'Only upload work you made or have permission to share, including music, footage and the people who appear in it.',
      ] },
      { title: 'Using Klaket', body: [
        'Follow the community rules. Don’t try to break, overload or copy the service, collect other people’s data, or interfere with the weekly vote, for example by voting from several accounts.',
      ] },
      { title: 'Removing content and accounts', body: [
        'We may remove content or suspend an account that breaks these terms or the community rules. If you think we got it wrong, contact us.',
        'You can delete your account at any time in Settings.',
      ] },
      { title: 'If someone uses your work', body: [`Use Report on the film, or contact us with a link to the film and proof that the work is yours. ${contactLine}`] },
      { title: 'What we can’t promise', body: [
        'Klaket is free and provided as it is. It may change, stop or lose data, so keep your own copy of everything you upload. As far as the law allows, we aren’t responsible for losses from using it. Nothing here takes away rights the law gives you.',
      ] },
      { title: 'Changes', body: ['If we change these terms in a way that matters, we’ll say so in the app before it takes effect.'] },
      { title: 'Questions', body: [contactLine] },
    ],
  },
  rules: {
    title: 'COMMUNITY RULES',
    intro: 'How we keep Klaket a good place to show your work.',
    sections: [
      { title: 'Share work that’s yours', body: ['Upload films you made or worked on, with permission for the music, footage and people in them. Credit your crew.'] },
      { title: 'Talk about the cut, not the person', body: ['Honest notes are welcome. Insults, threats, hate and harassment aren’t.'] },
      { title: 'Never allowed', body: [
        'Sexual content, and anything that sexualises or harms children.',
        'Real violence shown to shock, or calls for violence.',
        'Sharing someone’s private information or filming them without consent.',
        'Spam, scams and pretending to be someone else.',
      ] },
      { title: 'Label difficult themes', body: ['Student films can tackle hard subjects. Say so in the logline, so people can choose.'] },
      { title: 'Vote fairly', body: ['One person, one account, one vote a week.'] },
      { title: 'See a problem?', body: [
        'Use Report on any film, note or profile. You can also block someone from their profile: you won’t see each other’s profile, films or notes, and they can’t contact you, vote on your films or rate them. They aren’t told.',
        'Admins can remove content or suspend accounts. If someone is in danger, contact your local emergency services first.',
      ] },
    ],
  },
}

const ORDER: { id: LegalDoc; label: string }[] = [
  { id: 'rules', label: 'Rules' }, { id: 'terms', label: 'Terms' }, { id: 'privacy', label: 'Privacy' },
]

/** Open to everyone, signed in or not. */
export default function LegalPage({ doc }: { doc: LegalDoc }) {
  const navigate = useNavigate()
  const d = DOCS[doc]
  return (
    <div key={doc} className="h-full scroll-container bg-background">
      <div className="max-w-2xl mx-auto px-4 pt-4 pb-10 flex flex-col gap-5">
        <header className="flex items-center justify-between">
          <button type="button" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/home'))} aria-label="Back" className="w-11 h-11 flex items-center justify-center border-[1.5px] border-foreground press">
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
          <Wordmark size="sm" />
          <span className="w-11" />
        </header>
        <nav aria-label="Rules, terms and privacy" className="grid grid-cols-3 border-[1.5px] border-foreground">
          {ORDER.map((o) => (
            <Link key={o.id} to={`/${o.id}`} replace aria-current={o.id === doc ? 'page' : undefined}
              className={`min-h-[44px] flex items-center justify-center k-label text-[13px] font-semibold ${o.id === doc ? 'bg-solid text-solid-foreground' : 'hover:bg-foreground/5'}`}>
              {o.label}
            </Link>
          ))}
        </nav>
        <div className="flex flex-col gap-1.5">
          <h1 className="k-display text-[34px]" style={{ fontStretch: '120%' }}>{d.title}</h1>
          <p className="text-[16px]">{d.intro}</p>
          <p className="k-label text-[12px] text-muted-foreground">Updated {UPDATED}</p>
        </div>
        <Clap className="h-2.5 border-[1.5px] border-foreground" />
        {d.sections.map((s) => (
          <section key={s.title} className="flex flex-col gap-2">
            <h2 className="font-extrabold text-[17px]">{s.title}</h2>
            {s.body.map((p) => <p key={p} className="text-[15px] leading-relaxed max-w-[65ch]">{p}</p>)}
          </section>
        ))}
      </div>
    </div>
  )
}

/** "Rules · Terms · Privacy", for the foot of a screen. */
export function LegalLinks({ className = '' }: { className?: string }) {
  return (
    <nav aria-label="Rules, terms and privacy" className={`flex justify-center gap-1 k-label text-[12px] ${className}`}>
      {ORDER.map((o) => (
        <Link key={o.id} to={`/${o.id}`} className="min-h-[40px] px-2.5 flex items-center underline underline-offset-4">{o.label}</Link>
      ))}
    </nav>
  )
}
