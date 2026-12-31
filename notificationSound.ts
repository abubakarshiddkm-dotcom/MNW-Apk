const SOUND_PREF_KEY = 'mnw_notif_sound_enabled_v1';

let sharedAudioCtx: AudioContext | null = null;
let audioUnlockListenersAttached = false;

function getAudioContextClass(): (typeof AudioContext) | null {
  if (typeof window === 'undefined') return null;
  const win = window as typeof window & { webkitAudioContext?: typeof AudioContext };
  return window.AudioContext || win.webkitAudioContext || null;
}

function getOrCreateAudioContext(): AudioContext | null {
  const Ctor = getAudioContextClass();
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

export function getNotificationSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = localStorage.getItem(SOUND_PREF_KEY);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

export function setNotificationSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

/**
 * Unlocks Web Audio playback on the user's first gesture so subsequent
 * real-time notifications can play smoothly without browser autoplay blocks.
 */
export function unlockNotificationAudio(): void {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  try {
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // ignore silent unlock failures
  }
}

export function registerAudioUnlockOnFirstInteraction(): () => void {
  if (typeof window === 'undefined' || audioUnlockListenersAttached) {
    return () => {};
  }
  audioUnlockListenersAttached = true;

  const events: Array<keyof WindowEventMap> = [
    'pointerdown',
    'touchstart',
    'click',
    'keydown',
  ];

  const handleFirstGesture = () => {
    unlockNotificationAudio();
    events.forEach((evt) => window.removeEventListener(evt, handleFirstGesture));
    audioUnlockListenersAttached = false;
  };

  events.forEach((evt) => {
    window.addEventListener(evt, handleFirstGesture, { passive: true, once: true });
  });

  return () => {
    events.forEach((evt) => window.removeEventListener(evt, handleFirstGesture));
    audioUnlockListenersAttached = false;
  };
}

function playToneNotes(
  ctx: AudioContext,
  notes: Array<{ freq: number; start: number; duration: number; gain: number; type?: OscillatorType }>
) {
  const now = ctx.currentTime;
  notes.forEach(({ freq, start, duration, gain, type = 'sine' }) => {
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + start);

    gainNode.gain.setValueAtTime(0.0001, now + start);
    gainNode.gain.linearRampToValueAtTime(gain, now + start + 0.015);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc.start(now + start);
    osc.stop(now + start + duration + 0.03);
  });
}

/**
 * Plays a short, pleasant modern social alert tone using Web Audio API synthesis.
 * Silently skips if the user turned notification sound off.
 */
export function playNotificationTone(
  kind: 'comment' | 'message' = 'message',
  forcePlay = false
): void {
  if (!forcePlay && !getNotificationSoundEnabled()) return;

  const ctx = getOrCreateAudioContext();
  if (!ctx) return;

  const run = () => {
    try {
      if (kind === 'message') {
        // Crisp modern ascending two-note chime (Messenger-inspired)
        playToneNotes(ctx, [
          { freq: 659.25, start: 0, duration: 0.16, gain: 0.16, type: 'sine' },
          { freq: 1318.5, start: 0, duration: 0.12, gain: 0.04, type: 'triangle' },
          { freq: 987.77, start: 0.09, duration: 0.24, gain: 0.18, type: 'sine' },
          { freq: 1975.53, start: 0.09, duration: 0.16, gain: 0.035, type: 'triangle' },
        ]);
      } else {
        // Warm bright pop-chime for new post comments
        playToneNotes(ctx, [
          { freq: 783.99, start: 0, duration: 0.14, gain: 0.15, type: 'sine' },
          { freq: 1046.5, start: 0.08, duration: 0.26, gain: 0.17, type: 'sine' },
          { freq: 1567.98, start: 0.08, duration: 0.15, gain: 0.035, type: 'triangle' },
        ]);
      }
    } catch {
      // ignore synthesis errors on restricted environments
    }
  };

  if (ctx.state === 'suspended') {
    ctx.resume().then(run).catch(() => {});
  } else {
    run();
  }

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([35, 25, 35]);
    }
  } catch {
    // ignore unsupported vibration API
  }
}
