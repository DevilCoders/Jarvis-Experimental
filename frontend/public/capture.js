// The context runs at 16 kHz. Batch 32 ms of mono PCM per message.
class Capture extends AudioWorkletProcessor {
  samples = new Float32Array(512);
  cursor = 0;
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (const x of channel) {
      this.samples[this.cursor++] = x;
      if (this.cursor === this.samples.length) {
        this.port.postMessage(this.samples);
        this.cursor = 0;
      }
    }
    return true;
  }
}
registerProcessor("capture", Capture);
