// RaidOS application (dashboard) crash recovery.
// If any screen throws, this boundary catches it instead of showing a blank page.
// The backend keeps running independently; "Restore view" rebuilds the screen
// from the saved journal (nothing important lives only in the browser).
import { Component, type ReactNode } from 'react'
import { PixelKnight } from './art/PixelArt'

interface State { error: Error | null; restores: number }

export default class CrashGuard extends Component<{ children: ReactNode }, State> {
  state: State = { error: null, restores: 0 }

  static getDerivedStateFromError(error: Error): Partial<State> { return { error } }

  componentDidCatch(error: Error) { console.error('Dashboard crashed:', error) }

  restore = () => this.setState(s => ({ error: null, restores: s.restores + 1 }))

  render() {
    if (!this.state.error) return <div key={this.state.restores} className="contents">{this.props.children}</div>
    return (
      <div className="grid h-full place-items-center bg-ink-950 p-6">
        <div className="panel flex max-w-xl flex-col items-center gap-4 p-8 text-center">
          <PixelKnight px={6} />
          <h1 className="font-display text-[26px] font-extrabold text-slate-100">The dashboard crashed</h1>
          <p className="text-[14.5px] text-slate-300">
            Your raids are fine: the RaidOS engine runs separately and keeps going. Every step is in the journal,
            so the live view can be rebuilt from the saved records.
          </p>
          <p className="font-mono text-[12px] text-slate-500">{this.state.error.message}</p>
          <div className="flex gap-2">
            <button className="btn-primary" onClick={this.restore}>Restore view</button>
            <button className="btn-ghost" onClick={() => window.location.reload()}>Reload page</button>
          </div>
        </div>
      </div>
    )
  }
}
