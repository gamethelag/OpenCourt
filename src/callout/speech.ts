/** Reads text aloud with the browser's built-in voice. Resolves when finished (or after a timeout). */
export function speak(text: string): Promise<void> {
  if (!('speechSynthesis' in window)) return Promise.resolve();
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.95;
    const voice = synth.getVoices().find((v) => v.lang.startsWith('en') && v.localService);
    if (voice) u.voice = voice;
    // Some browsers never fire onend; don't let the call-out queue get stuck.
    const timer = setTimeout(resolve, 15000);
    u.onend = u.onerror = () => {
      clearTimeout(timer);
      resolve();
    };
    synth.speak(u);
  });
}
