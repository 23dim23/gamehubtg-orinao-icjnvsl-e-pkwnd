let audioCtx: AudioContext | null = null;
let soundEnabledFlag = true;

export function setSoundEnabled(enabled: boolean): void {
  soundEnabledFlag = enabled;
}

function getContext(): AudioContext | null {
  if (typeof window === 'undefined' || !soundEnabledFlag) return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.045,
  endFreq?: number,
  delaySec = 0,
): void {
  const ctx = getContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  } catch {
    // Ignore audio sandbox errors
  }
}

export const soundFx = {
  tap(): void {
    playTone(540, 0.06, 'triangle', 0.025, 380);
  },
  equip(): void {
    playTone(520, 0.08, 'sine', 0.035, 760);
    playTone(780, 0.1, 'sine', 0.03, 980, 0.06);
  },
  coin(): void {
    playTone(880, 0.1, 'sine', 0.04, 1320);
    playTone(1320, 0.18, 'sine', 0.035, 1760, 0.07);
  },
  win(): void {
    playTone(523.25, 0.12, 'triangle', 0.04);
    playTone(659.25, 0.12, 'triangle', 0.04, undefined, 0.08);
    playTone(783.99, 0.14, 'triangle', 0.04, undefined, 0.16);
    playTone(1046.5, 0.28, 'sine', 0.045, undefined, 0.24);
  },
  error(): void {
    playTone(260, 0.14, 'sawtooth', 0.03, 180);
    playTone(190, 0.18, 'sawtooth', 0.028, 120, 0.1);
  },
};
