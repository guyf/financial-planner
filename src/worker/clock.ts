/** Today in the UK, as YYYY-MM-DD. Workers run on UTC, which is a day behind for part of the summer. */
export function todayInLondon(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}
