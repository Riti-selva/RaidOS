// HUD framing and the title's ink splatter.
import type { ReactNode } from 'react'

/** Wraps a "camera" view with + crosshair corners and [ BRACKET ] labels. */
export function HudFrame({ label, right = 'LIVE', children }: { label: string; right?: string; children: ReactNode }) {
  return (
    <div className="hud border border-ink-600 bg-black p-1">
      <span className="hud-cross -left-[6px] -top-[6px]" /><span className="hud-cross -right-[6px] -top-[6px]" />
      <span className="hud-cross -bottom-[6px] -left-[6px]" /><span className="hud-cross -bottom-[6px] -right-[6px]" />
      <span className="hud-tag -top-[8px] left-4">[ {label} ]</span>
      <span className="hud-tag -top-[8px] right-4"><span className="rec-dot" />{right}</span>
      {children}
    </div>
  )
}

// small seeded random so the splatter looks the same on every load
function rng(seed: number) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647) }

const SPLAT_URL = (() => {
  const r = rng(42)
  let body = ''
  for (let i = 0; i < 26; i++) {
    const rr = i < 6 ? 3 + r() * 5 : 0.8 + r() * 2.4
    body += `<circle cx="${(6 + r() * 188).toFixed(1)}" cy="${(4 + r() * 32).toFixed(1)}" r="${rr.toFixed(1)}"/>`
  }
  for (const [x, y, h] of [[38, 16, 22], [92, 12, 26], [131, 18, 18], [170, 14, 24]]) body += `<rect x="${x}" y="${y}" width="2.2" height="${h}" rx="1.1"/>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 44" preserveAspectRatio="none"><g fill="#E8301F">${body}</g></svg>`
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`
})()

/** Style for a title that gets splashed with crimson ink a moment after load.
 *  The ink is clipped to the letters (background-clip: text). */
export const inkTitleStyle = (base = '#F1F5F9') => ({
  backgroundImage: `${SPLAT_URL}, linear-gradient(${base}, ${base})`,
  backgroundSize: '100% 100%, 100% 100%',
  backgroundRepeat: 'no-repeat',
  WebkitBackgroundClip: 'text',
  backgroundClip: 'text',
  color: 'transparent',
} as const)
