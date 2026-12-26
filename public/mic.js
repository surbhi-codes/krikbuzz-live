// The worklet runs on the audio thread at the context's 16 kHz sample rate.
class MatchMic extends AudioWorkletProcessor {
  process(inputs) {
    const mono = inputs[0]?.[0]
    if (mono) this.port.postMessage(mono)
    return true
  }
}
registerProcessor('match-mic', MatchMic)
