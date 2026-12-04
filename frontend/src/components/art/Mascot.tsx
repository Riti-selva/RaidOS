// The RaidOS guide: an original pixel-art knight. Moods add a small pixel
// emote above his head so the app can "talk" about what is happening.
import { PixelKnight } from './PixelArt'

export type Mood = 'happy' | 'thinking' | 'worried' | 'alert' | 'celebrate' | 'sleeping'

const EMOTE: Record<Mood, string | null> = {
  happy: null, thinking: '…', worried: '!?', alert: '!', celebrate: '★', sleeping: 'z',
}
const EMOTE_COLOR: Record<Mood, string> = {
  happy: '#E8301F', thinking: '#CDB0AA', worried: '#FFCF5C', alert: '#FF3B4E', celebrate: '#FFC94D', sleeping: '#8CCBFF',
}

export default function Mascot({ mood = 'happy', size = 96, bob = true }: { mood?: Mood; size?: number; bob?: boolean }) {
  const px = Math.max(2, Math.round(size / 24))
  const emote = EMOTE[mood]
  return (
    <div className={`relative inline-block ${bob ? 'raidy-bob' : ''}`} style={{ width: px * 23, height: px * 25 }} aria-label={`Knight guide, ${mood}`}>
      <PixelKnight px={px} />
      {emote && (
        <span className="absolute -right-1 -top-2 grid min-w-6 place-items-center border-2 bg-ink-950 px-1 font-pixel text-[12px] leading-5"
          style={{ borderColor: EMOTE_COLOR[mood], color: EMOTE_COLOR[mood] }}>{emote}</span>
      )}
    </div>
  )
}

/** Knight with a speech box in the reference's framed text-box style. */
export function MascotSays({ mood, children, size = 72, tone = 'cream' }: {
  mood: Mood; children: React.ReactNode; size?: number; tone?: 'cream' | 'red' | 'amber' | 'green'
}) {
  const edge = { cream: 'border-ink-600', red: 'border-rose-400', amber: 'border-amber-400', green: 'border-emerald-400' }[tone]
  return (
    <div className="flex items-end gap-3">
      <div className="shrink-0"><Mascot mood={mood} size={size} /></div>
      <div className={`relative mb-3 border bg-ink-900/95 px-4 py-2.5 text-[14px] leading-snug text-slate-200 shadow-paper ${edge}`}>
        <span className={`absolute -left-[7px] bottom-3 h-3 w-3 rotate-45 border-b border-l bg-ink-900 ${edge}`} />
        <span className="relative">{children}</span>
      </div>
    </div>
  )
}
