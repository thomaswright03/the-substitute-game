// Runs on the audio thread (an AudioWorklet), for the recogniser that runs on the player's own
// machine (listen-local.js): gathers what the microphone picks up into pieces a tenth of a
// second long and posts them out. Nothing is kept.

/* global AudioWorkletProcessor, registerProcessor, sampleRate */

class MicTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.piece = new Float32Array(Math.round(sampleRate / 10));
    this.filled = 0;
  }

  /** @param {Float32Array[][]} inputs */
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;
    let at = 0;
    while (at < channel.length) {
      const n = Math.min(channel.length - at, this.piece.length - this.filled);
      this.piece.set(channel.subarray(at, at + n), this.filled);
      this.filled += n;
      at += n;
      if (this.filled === this.piece.length) {
        const out = this.piece;
        this.piece = new Float32Array(out.length);
        this.filled = 0;
        this.port.postMessage(out, [out.buffer]);
      }
    }
    return true;
  }
}

registerProcessor('mic-tap', MicTap);
