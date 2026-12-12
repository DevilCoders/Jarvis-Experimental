import { api, request, type Settings, type State } from "./api";

export class AudioBus {
  device = "";
  private ctx?: AudioContext;
  private node?: AudioWorkletNode;
  private stream?: MediaStream;
  private micSource?: MediaStreamAudioSourceNode;
  private player?: AudioBufferSourceNode;
  private request?: AbortController;
  private chunks: Float32Array[] = [];
  private silence = 0;
  private hot = 0;
  private started = false;
  private pending = false;
  private interrupt = false;
  private until = 0;
  private epoch = 0;
  private permissionEpoch = 0;
  private playingText = "";
  private micMeter?: AnalyserNode;
  private speakerMeter?: AnalyserNode;
  private sampleNoise?: (level?: number) => void;
  settings!: Settings;
  state: State = "INITIALIZING";
  onState = (_state: State) => {};
  onText = (_text: string) => {};
  onMic = (_on: boolean, _message: string) => {};
  onError = (_message: string) => {};
  get meter() {
    if (this.state === "SPEAKING") return this.speakerMeter;
    if (this.state === "USER_SPEAKING" && this.silence === 0) return this.micMeter;
  }
  get active() {
    return !!this.stream;
  }
  get calibrating() {
    return !!this.sampleNoise;
  }
  // Collect only signal levels, never PCM, while the user measures room noise.
  async calibrate(gain: number, signal: AbortSignal): Promise<number> {
    if (!this.active || this.calibrating || !["LISTENING", "STANDBY"].includes(this.state))
      throw Error("Connect the microphone and wait until J.A.R.V.I.S. is idle.");
    this.reset();
    const levels: number[] = [];
    const cancel = () => this.sampleNoise?.();
    const timer = window.setTimeout(cancel, 6000);
    signal.addEventListener("abort", cancel);
    try {
      await new Promise<void>((resolve, reject) => {
        this.sampleNoise = (level) => {
          if (level === undefined) {
            reject(Error("Measurement interrupted. Check the microphone and try again."));
            return;
          }
          levels.push(level * gain);
          if (levels.length === 64) resolve();
        };
      });
      // 64 frames cover 2.048 seconds. Ignore the loudest 10% (brief clicks).
      levels.sort((a, b) => a - b);
      const threshold = Math.max(0.006, Math.ceil(levels[57] * 2200) / 1000);
      if (threshold > 0.15)
        throw Error("Background noise is too high. Reduce mic sensitivity and try again.");
      return threshold;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      this.sampleNoise = undefined;
      this.reset();
    }
  }
  private async context() {
    const ctx = (this.ctx ??= new AudioContext({ sampleRate: 16000 }));
    if (ctx.state === "suspended") {
      const resumed = ctx.resume();
      await Promise.race([resumed, new Promise((resolve) => setTimeout(resolve, 2000))]);
      if (String(ctx.state) !== "running")
        throw Error("Audio paused. Click the microphone to resume.");
    }
    return ctx;
  }
  async enable() {
    if (this.active || this.pending) return;
    this.pending = true;
    const generation = this.permissionEpoch;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(this.device ? { deviceId: { exact: this.device } } : {}),
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
          channelCount: 1,
        },
      });
      if (this.permissionEpoch !== generation) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.stream = stream;
      const ctx = await this.context();
      if (!this.node) {
        await ctx.audioWorklet.addModule("/capture.js");
        this.node = new AudioWorkletNode(ctx, "capture", { numberOfOutputs: 0 });
        this.node.port.onmessage = (e) => this.frame(e.data);
      }
      if (this.stream !== stream) return;
      const mic = (this.micSource = ctx.createMediaStreamSource(stream));
      this.micMeter = ctx.createAnalyser();
      this.micMeter.fftSize = 1024;
      mic.connect(this.micMeter).connect(this.node);
      for (const track of stream.getTracks())
        track.onended = () => this.disable("Microphone disconnected");
      this.onMic(true, "");
    } catch {
      this.disable("Mic offline · click the microphone to retry");
    } finally {
      this.pending = false;
    }
  }
  disable(message = "Microphone muted") {
    this.sampleNoise?.();
    this.permissionEpoch++;
    this.epoch++;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.micSource?.disconnect();
    this.micSource = undefined;
    this.micMeter?.disconnect();
    this.stream = undefined;
    this.reset();
    this.onMic(false, message);
  }
  private reset() {
    this.chunks = [];
    this.hot = 0;
    this.silence = 0;
    this.started = false;
    this.interrupt = false;
  }
  private frame(input: Float32Array) {
    const interrupt = this.state === "SPEAKING";
    if (
      !this.active ||
      !this.settings ||
      performance.now() < this.until ||
      (!interrupt && !["STANDBY", "LISTENING", "USER_SPEAKING"].includes(this.state))
    ) {
      this.reset();
      return;
    }
    const { gain, threshold, silence } = this.settings;
    let sum = 0;
    for (const f of input) sum += f * f;
    const rms = Math.sqrt(sum / input.length);
    if (this.sampleNoise) {
      this.sampleNoise(rms);
      return;
    }
    const loud = rms * gain >= threshold * (interrupt ? 1.6 : 1);
    this.chunks.push(input);
    if (!this.started) {
      if (this.chunks.length > 7) this.chunks.shift();
      this.hot = loud ? this.hot + 1 : 0;
      if (this.hot < 2) return;
      this.started = true;
      this.interrupt = interrupt;
      if (!interrupt) this.onState("USER_SPEAKING");
    }
    this.silence = loud ? 0 : this.silence + 32;
    if (this.silence < silence && this.chunks.length < 625) return;
    const pcm = new Int16Array(input.length * this.chunks.length);
    let i = 0;
    for (const part of this.chunks)
      for (const sample of part)
        pcm[i++] = Math.max(-32768, Math.min(32767, sample * gain * 32767));
    const onlyStop = this.interrupt;
    this.reset();
    if (!onlyStop) this.onState("PROCESSING");
    void this.decode(pcm.buffer, onlyStop);
  }
  private async decode(pcm: ArrayBuffer, onlyStop: boolean) {
    const generation = this.epoch;
    const player = this.player;
    try {
      const { text } = await api<{ text: string }>("recognize", pcm);
      if (generation !== this.epoch) return;
      if (onlyStop) {
        // Suppress playback echo. Barge-in can ONLY cancel current playback.
        if (
          player &&
          player === this.player &&
          /^(jarvis )?(stop talking|be quiet|stop speaking)$/.test(text) &&
          !this.playingText.toLowerCase().includes(text.replace("jarvis ", ""))
        )
          this.stop();
      } else if (this.state === "PROCESSING") this.onText(text);
    } catch (e) {
      if (!onlyStop && generation === this.epoch) this.onError(String(e));
    }
  }
  stop() {
    this.sampleNoise?.();
    this.epoch++;
    this.request?.abort();
    this.player?.stop();
    this.player = undefined;
    this.reset();
    this.until = performance.now() + 320;
  }
  async speak(text: string) {
    if (!this.settings.speech || !this.settings.volume) return;
    const control = (this.request = new AbortController());
    try {
      const ctx = await this.context();
      const res = await request("speech", { text }, control.signal);
      const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
      if (control.signal.aborted) return;
      const source = (this.player = ctx.createBufferSource());
      this.playingText = text;
      source.buffer = buffer;
      const meter = (this.speakerMeter = ctx.createAnalyser());
      meter.fftSize = 1024;
      const gain = ctx.createGain();
      gain.gain.value = this.settings.volume;
      source.connect(meter).connect(gain).connect(ctx.destination);
      this.onState("SPEAKING");
      await new Promise<void>((resolve) => {
        source.onended = () => {
          source.disconnect();
          meter.disconnect();
          gain.disconnect();
          resolve();
        };
        source.start();
      });
      if (this.player === source) this.stop();
    } catch (e) {
      if (!control.signal.aborted) throw e;
    }
  }
  destroy() {
    this.disable();
    this.stop();
    this.node?.port.close();
    void this.ctx?.close();
  }
}
