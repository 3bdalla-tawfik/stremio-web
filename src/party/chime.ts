const NOTES = [{ hertz: 659, at: 0 }, { hertz: 880, at: 0.16 }, { hertz: 1175, at: 0.32 }] as const;
const NOTE_SECONDS = 0.55;
const VOLUME = 0.22;

// Three rising notes, made here so no sound file is needed.
export default function playChime() {
    const context = new AudioContext();
    const start = context.currentTime + 0.05;
    NOTES.forEach(({ hertz, at }) => {
        const tone = context.createOscillator();
        const loudness = context.createGain();
        tone.frequency.value = hertz;
        loudness.gain.setValueAtTime(0, start + at);
        loudness.gain.linearRampToValueAtTime(VOLUME, start + at + 0.02);
        loudness.gain.exponentialRampToValueAtTime(0.001, start + at + NOTE_SECONDS);
        tone.connect(loudness).connect(context.destination);
        tone.start(start + at);
        tone.stop(start + at + NOTE_SECONDS);
        if (at === NOTES[NOTES.length - 1].at) tone.onended = () => void context.close();
    });
}
