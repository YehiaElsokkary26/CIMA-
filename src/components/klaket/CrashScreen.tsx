import { Component } from 'react'
import Button from '@/components/ui/Button'
import { Wordmark } from './primitives'

/**
 * Without this, one error while drawing a screen leaves a blank page. It sits
 * above the router, so it uses plain page loads to get away from the error.
 */
export default class CrashScreen extends Component<{ children: React.ReactNode }, { crashed: boolean }> {
  state = { crashed: false }

  static getDerivedStateFromError() {
    return { crashed: true }
  }

  render() {
    if (!this.state.crashed) return this.props.children
    return (
      <main className="h-full scroll-container bg-background text-foreground">
        <div role="alert" className="min-h-full max-w-md mx-auto px-4 py-8 flex flex-col justify-center gap-5">
          <Wordmark />
          <div className="flex flex-col gap-2">
            <h1 className="k-display text-[34px]" style={{ fontStretch: '120%' }}>Something went wrong</h1>
            <p className="text-[15px] text-muted-foreground">This screen stopped working. Reload to try it again, or go back to Home.</p>
          </div>
          <div className="flex flex-col gap-2">
            <Button onClick={() => window.location.reload()}>Reload</Button>
            <Button variant="outline" onClick={() => window.location.assign('/home')}>Go to Home</Button>
          </div>
        </div>
      </main>
    )
  }
}
