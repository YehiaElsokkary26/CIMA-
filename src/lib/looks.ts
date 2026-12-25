/**
 * How a film looks, picked by its filmmaker and used to browse Explore.
 * Keep in step with server/lib/looks.ts.
 */
export const LOOKS = [
  'Low light', 'Natural light', 'Handheld', 'One take', 'Black and white', 'Neon',
  'Close-ups', 'Wide shots', 'Symmetry', 'Shot on film', 'Drone', 'Stop motion',
] as const
export const MAX_LOOKS = 5
export const MAX_SHOT_NOTE = 140
/** Explore plays this many seconds of a film’s trailer, then loops. */
export const CLIP_SECONDS = 15
