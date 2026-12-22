// A two-note chime made with the Web Audio API, so no sound file is needed.

let ctx: AudioContext | undefined;

function context(): AudioContext {
  ctx ??= new AudioContext();
  return ctx;
}

/** Browsers block sound until the page is touched. Call this from a tap. */
export function unlockAudio() {
  const c = context();
  if (c.state === 'suspended') void c.resume();
  if ('speechSynthesis' in window) {
    // A silent utterance inside a gesture lets later speech play (needed on iOS/Safari).
    const u = new SpeechSynthesisUtterance('');
    u.volume = 0;
    window.speechSynthesis.speak(u);
  }
}

export function playChime(): Promise<void> {
  const c = context();
  if (c.state === 'suspended') void c.resume();
  const notes = [
    { freq: 784, start: 0 }, // G5
    { freq: 1047, start: 0.28 }, // C6
  ];
  for (const n of notes) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.value = n.freq;
    const t = c.currentTime + n.start;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.35, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + 1);
  }
  return new Promise((resolve) => setTimeout(resolve, 1100));
}
