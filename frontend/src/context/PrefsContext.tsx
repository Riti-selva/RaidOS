// User preferences (from the Settings API): sound, animations, drill buttons.
// Applies them app-wide: mutes the sound engine and switches off animations.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api } from '../services/api'
import { setSoundEnabled } from '../utils/sfx'

interface Prefs { sound: boolean; animations: boolean; show_drills: boolean }
interface PrefsValue extends Prefs { set: (changes: Partial<Prefs>) => Promise<void> }

const DEFAULTS: Prefs = { sound: true, animations: true, show_drills: true }
const PrefsContext = createContext<PrefsValue>({ ...DEFAULTS, set: async () => {} })

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS)

  useEffect(() => {
    api.settings().then(s => setPrefs({
      sound: s.values.sound !== false, animations: s.values.animations !== false, show_drills: s.values.show_drills !== false,
    })).catch(() => {})
  }, [])

  useEffect(() => {
    setSoundEnabled(prefs.sound)
    document.documentElement.classList.toggle('calm', !prefs.animations)
  }, [prefs])

  const set = useCallback(async (changes: Partial<Prefs>) => {
    setPrefs(p => ({ ...p, ...changes }))
    try { await api.saveSettings(changes as Record<string, boolean>) } catch { /* keep local value */ }
  }, [])

  return <PrefsContext.Provider value={{ ...prefs, set }}>{children}</PrefsContext.Provider>
}

export const usePrefs = () => useContext(PrefsContext)
