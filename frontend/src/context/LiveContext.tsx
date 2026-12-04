// Global "live execution" state shared by every page.
// - WebSocket channel `live` pushes a snapshot after every engine step.
// - A slow poll of /api/executions/active is a fallback (and detects backend up/down).
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api } from '../services/api'
import { useExecutionSocket, type SocketState } from '../hooks/useExecutionSocket'
import type { ExecutionDetail } from '../types'

interface LiveValue {
  live: ExecutionDetail | null          // the active (or most recent) execution
  isActive: boolean                     // still running / paused / waiting
  backendOnline: boolean
  socket: SocketState
  refresh: () => Promise<void>
}

const LiveContext = createContext<LiveValue | null>(null)
const ACTIVE = ['RUNNING', 'PAUSED', 'WAITING_RECONNECT', 'RECOVERING', 'PENDING']

export function LiveProvider({ children }: { children: ReactNode }) {
  const [live, setLive] = useState<ExecutionDetail | null>(null)
  const [backendOnline, setBackendOnline] = useState(true)

  const { state: socket } = useExecutionSocket('live', d => setLive(d))

  const refresh = useCallback(async () => {
    try {
      const r = await api.activeExecution()
      setLive(r.active ?? r.latest)
      setBackendOnline(true)
    } catch {
      setBackendOnline(false)
    }
  }, [])

  useEffect(() => {
    refresh()
    const t = setInterval(refresh, 4000)
    return () => clearInterval(t)
  }, [refresh])

  const isActive = !!live && ACTIVE.includes(live.execution.status)
  return (
    <LiveContext.Provider value={{ live, isActive, backendOnline, socket, refresh }}>
      {children}
    </LiveContext.Provider>
  )
}

export function useLive(): LiveValue {
  const ctx = useContext(LiveContext)
  if (!ctx) throw new Error('useLive must be used inside LiveProvider')
  return ctx
}
