/**
 * Procedural chiptune music and ambience with the Web Audio API: every
 * sound is synthesised at run time from oscillators and noise (no audio
 * files; see ASSETS.md). Runs on the browser's audio thread, scheduled a
 * fraction of a second ahead, so it costs the simulation nothing.
 *
 * Signal flow: voices → music bus → (dry + soft echo) → master;
 * ambience and effects → sfx bus → master; master → compressor → out.
 * Browsers only allow audio after a user gesture: `start()` is called from
 * the first click or key press.
 */
import { SILENCE, type AmbienceLevels } from './ambience';
import { compileTrack, midiToFrequency, type CompiledTrack } from './music';
import { TRACKS, trackFor } from './tracks';

const LOOKAHEAD_S = 0.25;
const SCHEDULE_MS = 60;
const EVENT_MS = 100;
/** Gain at full volume per ambient bed (kept low: ambience sits under the music). */
// Rain was halved (0.2 → 0.1): it drowned out the rest of the soundscape.
const BED_GAIN = { river: 0.22, wind: 0.16, rain: 0.1, market: 0.1 } as const;

type Bed = keyof typeof BED_GAIN;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  private sfx: GainNode | null = null;
  private echo: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private pulse: PeriodicWave | null = null;
  private readonly beds = new Map<Bed, GainNode>();
  private readonly compiled = new Map<string, CompiledTrack>(TRACKS.map((t) => [t.id, compileTrack(t)]));
  private track: CompiledTrack | null = null;
  private wanted: CompiledTrack | null = null;
  private step = 0;
  private nextStepTime = 0;
  private timers: number[] = [];
  private levels: AmbienceLevels = SILENCE;
  private volumes = { music: 0.5, sfx: 0.6, muted: false };

  get started(): boolean {
    return this.ctx !== null;
  }

  /** Title of the piece playing (for the sound panel). */
  get nowPlaying(): string | null {
    return this.track?.def.title ?? null;
  }

  /** Creates the audio graph and starts the music. Safe to call more than once. */
  start(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctor = globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.connect(comp);
    this.music = ctx.createGain();
    this.sfx = ctx.createGain();
    this.music.connect(this.master);
    this.sfx.connect(this.master);

    // A soft echo gives the chiptune some room.
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.36;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.22;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2400;
    this.echo = ctx.createGain();
    this.echo.gain.value = 0.18;
    this.echo.connect(delay);
    delay.connect(damp);
    damp.connect(feedback);
    feedback.connect(delay);
    damp.connect(this.music);

    // A gentle 25 % pulse (warmer than a square).
    const n = 24;
    const real = new Float32Array(n);
    const imag = new Float32Array(n);
    for (let k = 1; k < n; k++) imag[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * 0.25) * (1 / (1 + k * 0.15));
    this.pulse = ctx.createPeriodicWave(real, imag);

    const length = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;

    this.buildBeds();
    this.applyVolumes();
    this.track = this.wanted ?? this.compiled.get(TRACKS[0]?.id ?? '') ?? null;
    this.step = 0;
    this.nextStepTime = ctx.currentTime + 0.3;
    this.timers.push(window.setInterval(() => this.schedule(), SCHEDULE_MS));
    this.timers.push(window.setInterval(() => this.events(), EVENT_MS));
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  stop(): void {
    for (const t of this.timers) window.clearInterval(t);
    this.timers = [];
    document.removeEventListener('visibilitychange', this.onVisibility);
    void this.ctx?.close();
    this.ctx = null;
  }

  private readonly onVisibility = (): void => {
    if (!this.ctx) return;
    if (document.hidden) void this.ctx.suspend();
    else void this.ctx.resume();
  };

  setVolumes(music: number, sfx: number, muted: boolean): void {
    this.volumes = { music, sfx, muted };
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.master || !this.music || !this.sfx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.volumes.muted ? 0 : 1, t, 0.1);
    // Perceptual curve: sliders feel even across their range.
    this.music.gain.setTargetAtTime(this.volumes.music ** 2 * 0.9, t, 0.1);
    this.sfx.gain.setTargetAtTime(this.volumes.sfx ** 2, t, 0.1);
  }

  /** The hour and season: chooses the piece (changed at the end of a loop, never mid-phrase). */
  setMoment(season: number, glow: number): void {
    this.wanted = this.compiled.get(trackFor(season, glow).id) ?? null;
  }

  /** Plays a piece from its start (the art and sound gallery). */
  playTrack(id: string): void {
    const t = this.compiled.get(id);
    if (!t) return;
    this.start();
    this.track = t;
    this.wanted = t;
    this.step = 0;
    if (this.ctx) this.nextStepTime = this.ctx.currentTime + 0.1;
  }

  /** How loud each ambient sound should be (eased, so panning the camera never jolts). */
  setAmbience(levels: AmbienceLevels): void {
    this.levels = levels;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const [bed, node] of this.beds) node.gain.setTargetAtTime(levels[bed] * BED_GAIN[bed], t, 0.8);
  }

  // ── Music ──────────────────────────────────────────────────────────────

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    while (this.nextStepTime < ctx.currentTime + LOOKAHEAD_S) {
      if (this.step === 0 && this.wanted && this.wanted !== this.track) this.track = this.wanted;
      const tr = this.track;
      if (!tr) return;
      const time = this.nextStepTime;
      const sps = tr.secondsPerStep;
      for (const n of tr.lead) if (n.step === this.step) this.lead(n.midi, time, n.length * sps);
      for (const n of tr.bass) if (n.step === this.step) this.bass(n.midi, time, n.length * sps);
      for (const n of tr.arp) if (n.step === this.step) this.arp(n.midi, time, n.length * sps);
      for (const n of tr.pad) if (n.step === this.step) this.pad(n.midi, time, n.length * sps);
      if (tr.kick.includes(this.step)) this.kick(time);
      if (tr.shaker.includes(this.step)) this.shaker(time);
      this.nextStepTime += sps;
      this.step = (this.step + 1) % tr.steps;
    }
  }

  private envelope(gain: GainNode, time: number, peak: number, sustain: number, dur: number, attack = 0.015, release = 0.25): void {
    const g = gain.gain;
    g.setValueAtTime(0, time);
    g.linearRampToValueAtTime(peak, time + attack);
    g.exponentialRampToValueAtTime(Math.max(0.0001, sustain), time + attack + 0.15);
    g.setValueAtTime(Math.max(0.0001, sustain), time + Math.max(attack + 0.15, dur - 0.04));
    g.exponentialRampToValueAtTime(0.0001, time + Math.max(attack + 0.2, dur) + release);
  }

  private voice(type: OscillatorType | 'pulse', midi: number, time: number, dur: number, peak: number, sustain: number, cutoff: number, opts: { attack?: number; release?: number; vibrato?: boolean; echo?: boolean } = {}): void {
    const ctx = this.ctx;
    const out = this.music;
    if (!ctx || !out) return;
    const osc = ctx.createOscillator();
    if (type === 'pulse' && this.pulse) osc.setPeriodicWave(this.pulse);
    else osc.type = type === 'pulse' ? 'square' : type;
    osc.frequency.value = midiToFrequency(midi);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const gain = ctx.createGain();
    this.envelope(gain, time, peak, sustain, dur, opts.attack, opts.release);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    if (opts.echo && this.echo) gain.connect(this.echo);
    if (opts.vibrato && dur > 0.4) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 5;
      const depth = ctx.createGain();
      depth.gain.setValueAtTime(0, time);
      depth.gain.linearRampToValueAtTime(7, time + 0.45);
      lfo.connect(depth);
      depth.connect(osc.detune);
      lfo.start(time);
      lfo.stop(time + dur + 0.4);
    }
    osc.start(time);
    osc.stop(time + dur + (opts.release ?? 0.25) + 0.1);
  }

  private lead(midi: number, time: number, dur: number): void {
    this.voice('pulse', midi, time, dur, 0.15, 0.1, 2600, { vibrato: true, echo: true, release: 0.3 });
  }

  private bass(midi: number, time: number, dur: number): void {
    this.voice('triangle', midi, time, dur, 0.2, 0.12, 900, { release: 0.15 });
  }

  private arp(midi: number, time: number, dur: number): void {
    this.voice('triangle', midi, time, Math.min(dur, 0.18), 0.06, 0.015, 3000, { attack: 0.005, release: 0.2, echo: true });
  }

  private pad(midi: number, time: number, dur: number): void {
    this.voice('pulse', midi, time, dur, 0.03, 0.025, 800, { attack: 0.45, release: 0.7 });
  }

  private kick(time: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.music) return;
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(110, time);
    osc.frequency.exponentialRampToValueAtTime(45, time + 0.12);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.13, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);
    osc.connect(gain);
    gain.connect(this.music);
    osc.start(time);
    osc.stop(time + 0.2);
  }

  private shaker(time: number): void {
    this.noiseBurst(this.music, time, 0.05, 0.022, 'highpass', 6500);
  }

  // ── Ambience ───────────────────────────────────────────────────────────

  private noiseBurst(out: GainNode | null, time: number, dur: number, peak: number, type: BiquadFilterType, freq: number, q = 1): void {
    const ctx = this.ctx;
    if (!ctx || !out || !this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peak, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(time, Math.random() * 1.5);
    src.stop(time + dur + 0.02);
  }

  /** Continuous beds (river, wind, rain, market murmur) from one looping noise source. */
  private buildBeds(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfx || !this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const shapes: Record<Bed, { type: BiquadFilterType; freq: number; q: number; wobble: number; rate: number }> = {
      river: { type: 'bandpass', freq: 700, q: 0.6, wobble: 120, rate: 0.13 },
      wind: { type: 'lowpass', freq: 420, q: 1, wobble: 260, rate: 0.06 },
      rain: { type: 'highpass', freq: 2200, q: 0.5, wobble: 300, rate: 0.4 },
      market: { type: 'bandpass', freq: 480, q: 2, wobble: 160, rate: 0.9 },
    };
    for (const bed of Object.keys(shapes) as Bed[]) {
      const s = shapes[bed];
      const filter = ctx.createBiquadFilter();
      filter.type = s.type;
      filter.frequency.value = s.freq;
      filter.Q.value = s.q;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = s.rate;
      const depth = ctx.createGain();
      depth.gain.value = s.wobble;
      lfo.connect(depth);
      depth.connect(filter.frequency);
      lfo.start();
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfx);
      this.beds.set(bed, gain);
    }
    src.start();
  }

  /** Occasional sounds: birdsong, hammering, footsteps and market voices, by how much of each is in view. */
  private events(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const l = this.levels;
    const t = ctx.currentTime + 0.05;
    if (Math.random() < l.birds * 0.07) this.chirp(t);
    if (Math.random() < l.construction * 0.14) this.knock(t);
    if (Math.random() < l.footsteps * 0.3) this.noiseBurst(this.sfx, t, 0.05, 0.05, 'lowpass', 500);
    if (Math.random() < l.market * 0.08) this.murmur(t);
  }

  private chirp(time: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfx) return;
    const notes = 2 + Math.floor(Math.random() * 3);
    const base = 2400 + Math.random() * 1400;
    for (let k = 0; k < notes; k++) {
      const start = time + k * (0.08 + Math.random() * 0.05);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * (1 + Math.random() * 0.2), start);
      osc.frequency.exponentialRampToValueAtTime(base * (k % 2 === 0 ? 1.35 : 0.85), start + 0.06);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.025, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.07);
      osc.connect(gain);
      gain.connect(this.sfx);
      osc.start(start);
      osc.stop(start + 0.09);
    }
  }

  private knock(time: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfx) return;
    this.noiseBurst(this.sfx, time, 0.06, 0.06, 'bandpass', 1700, 3);
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(520 + Math.random() * 120, time);
    osc.frequency.exponentialRampToValueAtTime(260, time + 0.08);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.05, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.1);
    osc.connect(gain);
    gain.connect(this.sfx);
    osc.start(time);
    osc.stop(time + 0.12);
  }

  private murmur(time: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfx) return;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const f = 170 + Math.random() * 140;
    osc.frequency.setValueAtTime(f, time);
    osc.frequency.linearRampToValueAtTime(f * (0.9 + Math.random() * 0.25), time + 0.22);
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.value = 700 + Math.random() * 500;
    formant.Q.value = 4;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(0.03, time + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.26);
    osc.connect(formant);
    formant.connect(gain);
    gain.connect(this.sfx);
    osc.start(time);
    osc.stop(time + 0.3);
  }
}

/** The one audio engine for the page. */
export const audio = new AudioEngine();
