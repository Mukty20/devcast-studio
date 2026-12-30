import type { MusicVibe, SfxType } from '../types/studio';

class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private masterDest: MediaStreamAudioDestinationNode | null = null;
  private monitorGain: GainNode | null = null;
  private mediaElementGainMap = new WeakMap<HTMLAudioElement, GainNode>();
  private synthMasterGain: GainNode | null = null;
  private loopTimer: number | null = null;
  private stepIndex = 0;
  private currentVibe: MusicVibe = 'synthwave';

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      const dest = this.ctx.createMediaStreamDestination();
      this.masterDest = dest;
      this.monitorGain = this.ctx.createGain();
      this.monitorGain.gain.value = 1;
      this.monitorGain.connect(this.ctx.destination);
      this.synthMasterGain = this.ctx.createGain();
      this.synthMasterGain.gain.value = 0.45;
      this.synthMasterGain.connect(this.monitorGain);
      this.synthMasterGain.connect(dest);
    }
    return this.ctx;
  }

  public setMonitorMuted(muted: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.monitorGain) return;
    this.monitorGain.gain.cancelScheduledValues(ctx.currentTime);
    this.monitorGain.gain.setValueAtTime(muted ? 0 : 1, ctx.currentTime);
  }

  public async resume(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      await ctx.resume();
    }
  }

  public getExportStream(): MediaStream | null {
    this.ensureContext();
    return this.masterDest ? this.masterDest.stream : null;
  }

  public connectMediaElement(
    el: HTMLAudioElement,
    initialGain: number,
  ): GainNode | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterDest) return null;

    const existing = this.mediaElementGainMap.get(el);
    if (existing) {
      existing.gain.setTargetAtTime(initialGain, ctx.currentTime, 0.05);
      return existing;
    }

    try {
      const source = ctx.createMediaElementSource(el);
      const gainNode = ctx.createGain();
      gainNode.gain.value = initialGain;
      source.connect(gainNode);
      if (this.monitorGain) {
        gainNode.connect(this.monitorGain);
      } else {
        gainNode.connect(ctx.destination);
      }
      gainNode.connect(this.masterDest);
      this.mediaElementGainMap.set(el, gainNode);
      return gainNode;
    } catch {
      return null;
    }
  }

  public setMediaElementGain(el: HTMLAudioElement, gainValue: number): void {
    const ctx = this.ctx;
    const gainNode = this.mediaElementGainMap.get(el);
    if (ctx && gainNode) {
      gainNode.gain.setTargetAtTime(gainValue, ctx.currentTime, 0.08);
    }
  }

  public setSynthGain(gainNormalized: number): void {
    if (!this.ctx || !this.synthMasterGain) return;
    const clamped = Math.max(0, Math.min(1, gainNormalized));
    this.synthMasterGain.gain.setTargetAtTime(clamped * 0.65, this.ctx.currentTime, 0.06);
  }

  public setSynthDuck(ducked: boolean): void {
    this.setSynthGain(ducked ? 0.25 : 0.75);
  }

  public startSynthLoop(vibe: MusicVibe, duckedOrGain: boolean | number = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    void this.resume();

    this.stopSynthLoop();
    this.currentVibe = vibe;
    this.stepIndex = 0;
    if (typeof duckedOrGain === 'number') {
      this.setSynthGain(duckedOrGain);
    } else {
      this.setSynthDuck(duckedOrGain);
    }

    const bpm = vibe === 'phonk' ? 128 : vibe === 'synthwave' ? 114 : 88;
    const stepMs = (60 / bpm / 4) * 1000;

    this.triggerSynthStep();
    this.loopTimer = window.setInterval(() => {
      this.triggerSynthStep();
    }, stepMs);
  }

  public stopSynthLoop(): void {
    if (this.loopTimer !== null) {
      window.clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }

  private triggerSynthStep(): void {
    const ctx = this.ctx;
    const out = this.synthMasterGain;
    if (!ctx || !out) return;

    const step = this.stepIndex % 16;
    const now = ctx.currentTime;

    const kickPattern =
      this.currentVibe === 'phonk'
        ? [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 0]
        : this.currentVibe === 'synthwave'
          ? [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]
          : [1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0];

    const snarePattern =
      this.currentVibe === 'lofi'
        ? [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1]
        : [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0];

    const hatPattern =
      this.currentVibe === 'phonk'
        ? [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]
        : [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1];

    if (kickPattern[step]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(this.currentVibe === 'phonk' ? 140 : 115, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.14);
      gain.gain.setValueAtTime(0.65, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.2);
    }

    if (snarePattern[step]) {
      this.triggerNoiseBurst(now, 0.11, 1200, 0.24, out);
    }

    if (hatPattern[step]) {
      this.triggerNoiseBurst(now, 0.035, 6500, 0.08, out);
    }

    const bassNotes =
      this.currentVibe === 'phonk'
        ? [55, 0, 55, 65.4, 55, 0, 73.4, 0, 55, 0, 61.7, 0, 49, 0, 55, 0]
        : this.currentVibe === 'synthwave'
          ? [65.4, 65.4, 0, 65.4, 82.4, 82.4, 0, 82.4, 73.4, 73.4, 0, 73.4, 98, 0, 82.4, 0]
          : [110, 0, 0, 0, 130.8, 0, 0, 0, 98, 0, 0, 0, 123.5, 0, 0, 0];

    const noteFreq = bassNotes[step];
    if (noteFreq > 0) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = this.currentVibe === 'lofi' ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(noteFreq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(this.currentVibe === 'lofi' ? 420 : 900, now);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.2);
    }

    if (this.currentVibe === 'phonk' && (step === 0 || step === 3 || step === 6 || step === 10)) {
      const cowbell = ctx.createOscillator();
      const cg = ctx.createGain();
      cowbell.type = 'square';
      cowbell.frequency.setValueAtTime(step === 6 ? 587 : 540, now);
      cg.gain.setValueAtTime(0.09, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      cowbell.connect(cg);
      cg.connect(out);
      cowbell.start(now);
      cowbell.stop(now + 0.12);
    }

    this.stepIndex += 1;
  }

  private triggerNoiseBurst(
    startTime: number,
    duration: number,
    highpassHz: number,
    peakGain: number,
    destination: AudioNode,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(highpassHz, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peakGain, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(destination);

    noise.start(startTime);
    noise.stop(startTime + duration);
  }

  public playSfx(sfx: SfxType): void {
    if (sfx === 'none') return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterDest) return;
    void this.resume();

    const now = ctx.currentTime;
    const sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.7;
    if (this.monitorGain) {
      sfxBus.connect(this.monitorGain);
    } else {
      sfxBus.connect(ctx.destination);
    }
    sfxBus.connect(this.masterDest);

    if (sfx === 'subdrop') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(32, now + 0.55);
      gain.gain.setValueAtTime(0.85, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      osc.connect(gain);
      gain.connect(sfxBus);
      osc.start(now);
      osc.stop(now + 0.62);
      return;
    }

    if (sfx === 'whoosh') {
      const dur = 0.34;
      const bufferSize = Math.floor(ctx.sampleRate * dur);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.8;
      filter.frequency.setValueAtTime(280, now);
      filter.frequency.exponentialRampToValueAtTime(2400, now + 0.16);
      filter.frequency.exponentialRampToValueAtTime(420, now + dur);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.01, now);
      gain.gain.linearRampToValueAtTime(0.45, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(sfxBus);
      noise.start(now);
      noise.stop(now + dur);
      return;
    }

    if (sfx === 'keystroke') {
      [0, 0.055, 0.115].forEach((offset, idx) => {
        const t = now + offset;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(950 + idx * 140, t);
        osc.frequency.exponentialRampToValueAtTime(280, t + 0.03);
        gain.gain.setValueAtTime(0.32, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
        osc.connect(gain);
        gain.connect(sfxBus);
        osc.start(t);
        osc.stop(t + 0.04);
      });
    }
  }

  public speakText(
    text: string,
    rate = 1.05,
    onBoundary?: (progress: number) => void,
  ): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const clean = text.trim();
    if (!clean) return;
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.rate = Math.max(0.7, Math.min(1.5, rate));
    utterance.pitch = 1.0;
    if (onBoundary) {
      utterance.onboundary = (event) => {
        if (typeof event.charIndex === 'number' && clean.length > 0) {
          const ratio = Math.max(0, Math.min(1, event.charIndex / clean.length));
          onBoundary(ratio);
        }
      };
      utterance.onend = () => {
        onBoundary(1);
      };
    }
    window.speechSynthesis.speak(utterance);
  }

  public stopSpeech(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }
}

export const audioEngine = new StudioAudioEngine();
