/**
 * What moves by less than one of its own (big) pixels in a sixtieth of a second need not be drawn more often
 * than that: with frames closer together than this many ms, it sits one out. So a 120 Hz screen
 * draws it 60 times a second, a 144 Hz one 72, and 60, 75 and 90 Hz ones every time.
 */
export const SHORTEST_FRAME_MS = 10.5;
