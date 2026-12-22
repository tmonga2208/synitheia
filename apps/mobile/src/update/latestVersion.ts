import { queryOptions } from '@tanstack/react-query';

/**
 * Whether a newer version is out.
 *
 * The app is not in a store, so nothing else tells anyone. GitHub, where the releases are,
 * is asked about once a day, with nothing about the user in the question. No answer is no
 * news: it is not retried, and nothing is shown.
 */

const REPO = 'tmonga2208/synitheia';
const DAY_MS = 24 * 60 * 60 * 1000;

/** The release's own page. On an iPhone, installing it starts from here. */
export const RELEASE_PAGE = `https://github.com/${REPO}/releases/latest`;
/** The Android app itself. */
export const APK_DOWNLOAD = `${RELEASE_PAGE}/download/Synitheia.apk`;

function parts(version: string): number[] | null {
  return /^\d+(\.\d+)*$/.test(version) ? version.split('.').map(Number) : null;
}

/** Part by part, as numbers. A version that cannot be read is never newer. */
export function isNewer(latest: string, current: string): boolean {
  const a = parts(latest);
  const b = parts(current);
  if (!a || !b) return false;

  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

/** "0.3.2" from GitHub's answer; null when it said anything else, such as "too many requests". */
export function readRelease(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const tag = (payload as Record<string, unknown>).tag_name;
  if (typeof tag !== 'string') return null;

  const version = tag.replace(/^v/, '');
  return parts(version) ? version : null;
}

export const latestVersionQuery = queryOptions({
  queryKey: ['latest-version'],
  // Plain fetch, not the API client: a slow GitHub must not make the app think it is offline.
  queryFn: async () => {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { accept: 'application/vnd.github+json' },
    });
    if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
    return readRelease(await response.json());
  },
  staleTime: DAY_MS,
  retry: false,
});
