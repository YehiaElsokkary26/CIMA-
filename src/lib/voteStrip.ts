/**
 * The "vote now" strip rests above the tab bar on Home only, while there is
 * something to vote for and you haven't voted yet.
 */
export function showsVoteStrip({ pathname, entries, voted }: { pathname: string; entries: number; voted: boolean }): boolean {
  return pathname === '/home' && entries > 0 && !voted
}
