import type { ApodEntry } from '../worker/normalize';

/** What the Worker puts in the page for the first view. */
export type ApodPageData =
  | { entry: ApodEntry; latest: boolean; badDate: boolean }
  /** NASA has no entry for this date. */
  | { gap: string };
