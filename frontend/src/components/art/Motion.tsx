// Presentation-style motion helpers.
import { useEffect, useState } from 'react'

/** Frame lines that draw themselves around the parent (which must be `relative`), then corner dots pop. */
export function FrameDraw({ delay = 0 }: { delay?: number }) {
  return (
    <span className="frame-draw" aria-hidden style={{ ['--d' as string]: `${delay}s` }}>
      <i className="t" /><i className="r" /><i className="b" /><i className="l" />
      <b /><b /><b /><b />
    </span>
  )
}

/** Types the text out character by character with a blinking block cursor. */
export function Typewriter({ text, speed = 28, delay = 0, keepCursor = false, className }: {
  text: string; speed?: number; delay?: number; keepCursor?: boolean; className?: string
}) {
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const [n, setN] = useState(reduced ? text.length : 0)
  useEffect(() => {
    if (reduced) { setN(text.length); return }
    setN(0)
    let i = 0
    let timer: ReturnType<typeof setInterval> | undefined
    const start = setTimeout(() => {
      timer = setInterval(() => { i += 1; setN(i); if (i >= text.length) clearInterval(timer) }, speed)
    }, delay)
    return () => { clearTimeout(start); clearInterval(timer) }
  }, [text, speed, delay, reduced])
  const done = n >= text.length
  return (
    <span className={className} aria-label={text}>
      <span aria-hidden>{text.slice(0, n)}</span>
      {(!done || keepCursor) && <span className="caret" aria-hidden />}
    </span>
  )
}
