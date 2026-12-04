// Subscribes to /ws/executions/{id} and returns the latest snapshot.
// Reconnects automatically with a small backoff if the socket drops.
import { useEffect, useRef, useState } from 'react'
import type { ExecutionDetail } from '../types'

export type SocketState = 'connecting' | 'open' | 'closed'

export function useExecutionSocket(channel: string | null, onUpdate?: (d: ExecutionDetail) => void) {
  const [data, setData] = useState<ExecutionDetail | null>(null)
  const [state, setState] = useState<SocketState>('connecting')
  const cb = useRef(onUpdate)
  cb.current = onUpdate

  useEffect(() => {
    if (!channel) return
    let ws: WebSocket | null = null
    let retry = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    let ping: ReturnType<typeof setInterval> | undefined
    let cancelled = false

    const open = () => {
      setState('connecting')
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
      ws = new WebSocket(`${proto}://${window.location.host}/ws/executions/${channel}`)
      ws.onopen = () => {
        retry = 0
        setState('open')
        ping = setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send('ping'), 15000)
      }
      ws.onmessage = ev => {
        try {
          const msg = JSON.parse(ev.data)
          if (msg.type === 'execution_update') {
            setData(msg.data)
            cb.current?.(msg.data)
          }
        } catch { /* ignore malformed frames */ }
      }
      ws.onclose = () => {
        clearInterval(ping)
        setState('closed')
        if (!cancelled) timer = setTimeout(open, Math.min(5000, 500 * 2 ** retry++))
      }
      ws.onerror = () => ws?.close()
    }
    open()
    return () => {
      cancelled = true
      clearTimeout(timer)
      clearInterval(ping)
      ws?.close()
    }
  }, [channel])

  return { data, state }
}
