/**
 * Everything the site says about the WDS Adjutant's current release, read
 * from the one file a release edits: public/adjutant/latest.json.
 *
 * Same shape and rule as public/picker/latest.json (src/lib/picker.ts):
 * `version`, `released`, `download_url` (always this product page, never the
 * zip) for an in-app update notice, `zip_url` and `zip_bytes` for this site.
 * No Adjutant build reads the feed yet (2026-12-10); once one does, the URL
 * https://warbox.org/adjutant/latest.json is baked in and must never move.
 */
import latest from '../../public/adjutant/latest.json';

interface LatestJson {
  version: string;
  released: string;
  download_url: string;
  zip_url?: string;
  zip_bytes?: number;
}

const feed = latest as LatestJson;

/** KB below a megabyte, otherwise one decimal of MB. */
function formatSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const ADJUTANT = {
  name: 'WDS Adjutant',
  version: feed.version,
  released: new Date(`${feed.released}T00:00:00Z`),
  /** The zip when latest.json names one; never the product page itself. */
  downloadHref:
    feed.zip_url ?? (feed.download_url.startsWith('https://warbox.org/adjutant') ? undefined : feed.download_url),
  size: typeof feed.zip_bytes === 'number' ? formatSize(feed.zip_bytes) : undefined,
  platform: 'Windows 10/11, 64-bit',
  feedbackHref: '/contact/?about=adjutant',
} as const;
