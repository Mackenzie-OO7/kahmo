/** Shows the real cause of an error in a debug build. The normal build leaves this out entirely. */
export function report(where: string, error: unknown): void {
  // eslint-disable-next-line no-console
  if (import.meta.env.MODE === 'debug') console.error(where, error);
}
