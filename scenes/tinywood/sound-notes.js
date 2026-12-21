// Tiny Wood's key (docs/tinywood/sound.md), the dark score (Dec 8): D minor, six slow beats to a bar at 90 beats a
// minute, so a bar is four seconds. The music (tools/audio/tinywood-scores.mjs) and every tuned sound effect in
// sound*.js share these notes, so a beacon's ring, a raindrop and the lanterns going out all sit in the key.
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
export const BPM = 90;
export const BEAT = 60 / BPM;
export const BEATS = 6;
export const BAR = BEATS * BEAT;
/** the loop: 24 bars (96 s) of music; each file runs 4 s more, its tail, laid under the next pass's start */
export const LOOP_BARS = 24;
export const LOOP = LOOP_BARS * BAR;
export const TAIL = 4;
/** the two boss loops (seconds of music before the tail) */
export const BOSS_LOOP = { mother: 48, skarn: 48 };
/** the dawn cue's clock, in seconds from the arrow leaving the bow (story-scenes.js's finale) */
export const DAWN = { great: 4.4, wave: 7.8, webs: 12.2, dawn: 15.8, stand: 29.8, hold: 40, length: 48 };
/** D minor pentatonic, D F G A C, from D5 up two octaves (MIDI) */
export const PENTA = [74, 77, 79, 81, 84, 86, 89, 91, 93, 96];
export const PENTA_HZ = PENTA.map(hz);
/** the wood's call (the lone voice's first four notes: A, the D below, the B flat above, A), for chimes that quote it */
export const MOTIF = [69, 62, 70, 69];
export const MOTIF_HZ = MOTIF.map(hz);
export { hz };
/** the music's levels (sound-music.js and tools/audio/tinywood-music.mjs's mixes): the music bus, and each track on it */
export const MIX = { music: 0.5, gloam: 0.6, hall: 0.5, combat: 0.62, mother: 0.74, skarn: 0.68, dawn: 0.84, hornLift: 1.12 };
