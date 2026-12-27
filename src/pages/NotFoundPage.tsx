import { Link } from 'react-router-dom'
import { SearchX } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'

export default function NotFoundPage() {
  return (
    <div className="max-w-xl mx-auto px-4 pt-6">
      <h1 className="sr-only">Page not found</h1>
      <EmptyState
        icon={SearchX}
        title="Page not found"
        subtitle="There’s nothing at this address."
        action={<Link to="/home" className="press inline-flex items-center min-h-[44px] px-4 bg-solid text-solid-foreground font-extrabold text-[14px] rounded-xl">Go to Home</Link>}
      />
    </div>
  )
}
