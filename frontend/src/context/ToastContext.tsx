// Tiny toast notifications for action feedback.
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { CheckCircle2, AlertTriangle, XCircle } from 'lucide-react'

type Kind = 'success' | 'warn' | 'error'
interface Toast { id: number; kind: Kind; text: string }

const ToastContext = createContext<(text: string, kind?: Kind) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((text: string, kind: Kind = 'success') => {
    const id = Date.now() + Math.random()
    setToasts(t => [...t, { id, kind, text }])
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4500)
  }, [])
  const icon = { success: <CheckCircle2 size={16} className="text-emerald-400" />, warn: <AlertTriangle size={16} className="text-amber-400" />, error: <XCircle size={16} className="text-rose-400" /> }
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2">
        {toasts.map(t => (
          <div key={t.id} className="flex items-start gap-2 rounded-lg border border-ink-600 bg-ink-800/95 px-3 py-2.5 text-sm text-slate-200 shadow-xl backdrop-blur">
            <span className="mt-0.5 shrink-0">{icon[t.kind]}</span>
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export const useToast = () => useContext(ToastContext)
