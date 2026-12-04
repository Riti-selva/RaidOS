// Tiny game sound engine: every effect is synthesised with WebAudio,
// so there are no audio files. Silent when sound is switched off.
type Note = [freq: number, start: number, dur: number, type?: OscillatorType, vol?: number]

let ctx: AudioContext | null = null
let enabled = true

export function setSoundEnabled(on: boolean) { enabled = on }

function play(notes: Note[]) {
  if (!enabled) return
  try {
    ctx = ctx ?? new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    const t0 = ctx.currentTime
    for (const [freq, start, dur, type = 'square', vol = 0.06] of notes) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = type
      o.frequency.setValueAtTime(freq, t0 + start)
      g.gain.setValueAtTime(vol, t0 + start)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + start + dur)
      o.connect(g).connect(ctx.destination)
      o.start(t0 + start)
      o.stop(t0 + start + dur + 0.02)
    }
  } catch { /* audio not available: stay silent */ }
}

export const sfx = {
  click: () => play([[660, 0, 0.05, 'triangle', 0.04]]),
  coin: () => play([[988, 0, 0.08, 'square', 0.05], [1319, 0.08, 0.22, 'square', 0.05]]),
  alarm: () => play([[440, 0, 0.18, 'sawtooth', 0.05], [330, 0.2, 0.18, 'sawtooth', 0.05], [440, 0.4, 0.18, 'sawtooth', 0.05], [330, 0.6, 0.25, 'sawtooth', 0.05]]),
  recover: () => play([[523, 0, 0.1, 'triangle'], [659, 0.1, 0.1, 'triangle'], [784, 0.2, 0.2, 'triangle']]),
  plan_b: () => play([[392, 0, 0.1, 'triangle'], [523, 0.12, 0.18, 'triangle']]),
  victory: () => play([
    [523, 0, 0.14], [659, 0.14, 0.14], [784, 0.28, 0.14], [1047, 0.42, 0.45, 'square', 0.07],
    [784, 0.42, 0.45, 'triangle', 0.05], [659, 0.42, 0.45, 'triangle', 0.04],
  ]),
  error: () => play([[220, 0, 0.25, 'sawtooth', 0.05], [165, 0.22, 0.3, 'sawtooth', 0.05]]),
}
