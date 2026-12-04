// Settings: engine limits and experience options, applied live and saved.
import { useEffect, useMemo, useState } from 'react'
import { RotateCcw, Save } from 'lucide-react'
import { api, errorMessage } from '../services/api'
import { usePrefs } from '../context/PrefsContext'
import { useToast } from '../context/ToastContext'
import type { AdapterInfo, AppSettings } from '../types'
import { Badge, Panel } from '../components/ui'
import { MascotSays } from '../components/art/Mascot'
import { sfx } from '../utils/sfx'

const GROUP_EMOJI: Record<string, string> = { Automation: '⚡', Recovery: '🛟', Safety: '🛑', Experience: '🎮' }

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)}
      className={`relative h-8 w-14 shrink-0 rounded-full border-2 border-b-4 transition ${on ? 'border-[#16893A] bg-[#2FB84F]' : 'border-ink-600 bg-ink-800'}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full border-2 border-black/10 bg-white shadow transition-all ${on ? 'left-7' : 'left-1'}`} />
    </button>
  )
}

export default function Settings() {
  const [data, setData] = useState<AppSettings | null>(null)
  const [draft, setDraft] = useState<Record<string, number | boolean>>({})
  const [adapters, setAdapters] = useState<AdapterInfo[]>([])
  const [saving, setSaving] = useState(false)
  const prefs = usePrefs()
  const toast = useToast()

  useEffect(() => {
    api.settings().then(s => { setData(s); setDraft(s.values) }).catch(e => toast(errorMessage(e), 'error'))
    api.adapters().then(setAdapters).catch(() => {})
  }, [toast])

  const groups = useMemo(() => {
    const g: Record<string, AppSettings['spec']> = {}
    for (const s of data?.spec ?? []) (g[s.group] ??= []).push(s)
    return g
  }, [data])

  const dirty = data ? Object.keys(draft).some(k => draft[k] !== data.values[k]) : false

  const save = async () => {
    if (!data) return
    const changes = Object.fromEntries(Object.entries(draft).filter(([k, v]) => data.values[k] !== v))
    setSaving(true)
    try {
      const s = await api.saveSettings(changes)
      setData(s); setDraft(s.values)
      await prefs.set({ sound: s.values.sound as boolean, animations: s.values.animations as boolean, show_drills: s.values.show_drills as boolean })
      sfx.coin(); toast('Settings saved and applied')
    } catch (e) { toast(errorMessage(e), 'error'); sfx.error() } finally { setSaving(false) }
  }

  const game = adapters.find(a => a.status === 'active')
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <MascotSays mood="thinking" size={70}>
          <b className="font-display text-[19px] text-slate-100">⚙️ Settings</b><br />
          Tune how fast I play, how patient I am when things go wrong, and what I'm never allowed to do.
        </MascotSays>
        <div className="flex gap-2">
          <button className="btn-ghost" disabled={!dirty || saving} onClick={() => data && setDraft(data.values)}><RotateCcw size={15} /> Undo changes</button>
          <button className="btn-primary" disabled={!dirty || saving} onClick={save}><Save size={15} /> {saving ? 'Saving…' : 'Save settings'}</button>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        {Object.entries(groups).map(([group, specs]) => (
          <Panel key={group} title={`${GROUP_EMOJI[group] ?? '•'} ${group}`}>
            <ul className="space-y-4">
              {specs.map(s => {
                const v = draft[s.key]
                return (
                  <li key={s.key} className="flex items-start gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] font-extrabold text-slate-200">{s.label}</div>
                      <div className="text-[12px] font-semibold text-slate-500">{s.help}</div>
                      {s.kind === 'int' && (
                        <input type="range" min={s.min ?? 0} max={s.max ?? 100} step={s.max && s.max > 10000 ? 10000 : s.max && s.max > 1000 ? 50 : 1}
                          value={Number(v ?? 0)} onChange={e => setDraft(d => ({ ...d, [s.key]: Number(e.target.value) }))}
                          className="mt-2 w-full accent-[#E8301F]" />
                      )}
                    </div>
                    {s.kind === 'bool'
                      ? <Toggle on={!!v} onChange={on => setDraft(d => ({ ...d, [s.key]: on }))} />
                      : <input className="input !w-28 text-right font-mono" type="number" min={s.min ?? 0} max={s.max ?? undefined}
                          value={Number(v ?? 0)} onChange={e => setDraft(d => ({ ...d, [s.key]: Number(e.target.value) }))} />}
                  </li>
                )
              })}
            </ul>
          </Panel>
        ))}

        <Panel title="🌐 Game connection">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-sm border-2 border-b-4 border-ink-700 bg-ink-800 text-[26px]">{game?.key === 'remote' ? '🌐' : '🎮'}</span>
            <div>
              <div className="font-display text-[17px] text-slate-100">{game?.name ?? 'Built-in simulator'}</div>
              <Badge value="ACTIVE" tone="green" />
            </div>
          </div>
          <p className="mt-2 text-[12.5px] font-semibold text-slate-400">{game?.detail}</p>
          <div className="mt-3 rounded-sm border-2 border-dashed border-ink-600 bg-ink-850 p-3 text-[12.5px] font-semibold text-slate-300">
            <b>Real network mode:</b> run the game server as its own program, then start RaidOS pointed at it. Closing the
            game-server window mid-battle is then a <i>real</i> disconnect that RaidOS recovers from.
            <pre className="mt-2 overflow-x-auto border border-ink-700 bg-black p-2 font-mono text-[11.5px] text-slate-200">{`cd backend
.\\.venv\\Scripts\\python -m uvicorn game_server.main:app --port 8100
$env:RAIDOS_GAME_SERVER_URL="http://127.0.0.1:8100"
.\\.venv\\Scripts\\python -m uvicorn app.main:app --port 8000`}</pre>
          </div>
          <p className="mt-2 text-[11.5px] font-bold text-slate-500">Playing a real game like Clash of Clans? Use <b>Companion</b>: you play, RaidOS keeps the journal and advises. Its rules don't allow bots, so RaidOS never automates it.</p>
        </Panel>
      </div>
    </div>
  )
}
