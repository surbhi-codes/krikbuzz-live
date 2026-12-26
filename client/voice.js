export const Speech = window.SpeechRecognition || window.webkitSpeechRecognition
export const canRecord = Boolean(
  navigator.mediaDevices?.getUserMedia && window.AudioContext && window.AudioWorkletNode
)

export function startVoice(cloud, onStatus, onText, onError) {
  let stream,
    context,
    recorder,
    timer,
    cancelled = false,
    finished = false
  const controller = new AbortController()
  const release = () => {
    clearTimeout(timer)
    stream?.getTracks().forEach((t) => t.stop())
    if (context && context.state !== 'closed') context.close().catch(() => {})
  }
  const fail = (error) => {
    release()
    if (!cancelled) onError(error)
  }
  const samples = new Int16Array(16000 * 8)
  let count = 0
  async function finish() {
    if (finished || cancelled) return
    finished = true
    if (recorder) {
      recorder.stop()
      return
    }
    release()
    if (count < 4000) return fail('Speak for a moment before tapping stop.')
    onStatus('Transcribing…')
    try {
      const response = await fetch('/api/matches/demo/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: samples.slice(0, count),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(18000)])
      })
      const data = await response.json()
      if (!response.ok) return fail(data.error)
      if (!cancelled) onText(data.question)
    } catch {
      fail('Could not transcribe. Please type your question.')
    }
  }
  async function begin() {
    if (!cloud) {
      recorder = new Speech()
      recorder.lang = 'en-IN'
      let answered = false
      recorder.onresult = (e) => {
        answered = true
        release()
        if (!cancelled) onText(e.results[0][0].transcript)
      }
      recorder.onerror = () => {
        answered = true
        fail('Voice unavailable. Allow your microphone or type a question.')
      }
      recorder.onend = () => {
        if (!answered) fail('No speech detected. Please try again.')
      }
      recorder.start()
    } else {
      context = new AudioContext({ sampleRate: 16000 })
      await context.resume()
      if (cancelled) return
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } })
      if (cancelled) return release()
      await context.audioWorklet.addModule('/mic.js')
      if (cancelled) return release()
      const node = new AudioWorkletNode(context, 'match-mic')
      node.port.onmessage = ({ data }) => {
        if (finished || cancelled) return
        for (const sample of data) {
          samples[count++] = Math.max(-1, Math.min(1, sample)) * 32767
          if (count === samples.length) {
            finish()
            break
          }
        }
      }
      context.createMediaStreamSource(stream).connect(node).connect(context.destination)
    }
    onStatus('Listening… Tap stop to ask.')
    timer = setTimeout(finish, 8000)
  }
  begin().catch(() =>
    fail('Could not start the microphone. Check permissions or type your question.')
  )
  return {
    finish,
    cancel() {
      cancelled = true
      controller.abort()
      recorder?.abort()
      release()
    }
  }
}
