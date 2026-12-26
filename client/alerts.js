import { useState, useEffect } from 'react'
import { api } from './live.js'
function readMode() {
  if (Number(localStorage.getItem('pushUntil')) > Date.now()) return 'push'
  return Number(localStorage.getItem('tabUntil')) > Date.now() ? 'tab' : 'off'
}
export function useAlerts() {
  const [mode, setMode] = useState(readMode)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const refresh = () => setMode(readMode())
    const timer = setInterval(refresh, 5000)
    window.addEventListener('storage', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('storage', refresh)
    }
  }, [])
  async function toggle() {
    setBusy(true)
    setError('')
    try {
      if (mode === 'push') {
        const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription()
        if (sub) {
          try {
            await api('/push/unsubscribe', sub.toJSON())
          } catch {
            if (!(await sub.unsubscribe())) throw Error('Reconnect to turn off alerts.')
          }
          await sub.unsubscribe().catch(() => {})
        }
      } else if (mode === 'off') {
        if (
          !window.Notification ||
          !navigator.serviceWorker ||
          (await Notification.requestPermission()) !== 'granted'
        )
          throw Error('Allow notifications in your browser settings, then try again.')
        const reg = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise((_, reject) =>
            setTimeout(() => reject(Error('Reload the app to finish setup.')), 7000)
          )
        ])
        try {
          const { publicKey } = await api('/push')
          if (!publicKey || !reg.pushManager) throw Error()
          const key = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
            c.charCodeAt(0)
          )
          const sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: key
          })
          const { expires } = await api('/push/subscribe', sub.toJSON())
          localStorage.setItem('pushUntil', String(expires))
          localStorage.removeItem('tabUntil')
          return setMode('push')
        } catch {
          localStorage.setItem('tabUntil', String(Date.now() + 600000))
          return setMode('tab')
        }
      }
      localStorage.removeItem('pushUntil')
      localStorage.removeItem('tabUntil')
      setMode('off')
    } catch (e) {
      setError(e.message || 'Please check your browser permissions.')
    } finally {
      setBusy(false)
    }
  }
  return { mode, busy, error, toggle }
}
