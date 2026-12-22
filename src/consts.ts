/** Site-wide constants. Imported by layouts and pages — no magic strings elsewhere. */

export const SITE_URL = 'https://warbox.org';

/** The wordmark is set in two parts so the header can style them differently. */
export const SITE_OWNER = "Almandine's";
export const SITE_NAME = 'Warbox';
export const SITE_TITLE = `${SITE_OWNER} ${SITE_NAME}`;

export const SITE_TAGLINE = 'Tools for wargames';
export const SITE_DESCRIPTION =
  'Home of the WDS Scenario Picker, a free scenario browser for Wargame Design Studio games: every scenario in one sortable table, with the full briefing beside it.';

/** The fixed legal line, shown in every page's footer (SPEC.md, "Legal line"). */
export const LEGAL_LINE =
  'Unofficial, fan-made. Not affiliated with or endorsed by Wargame Design Studio. Game names and box art belong to their owners.';

/**
 * Formspree form id for the contact page. Public by nature — it ships in the
 * HTML. Set to null to disable the form (it then renders read-only with a note).
 * Delivery address is configured in Formspree, not here.
 */
export const FORMSPREE_ID: string | null = 'xeeyzyrg';

/**
 * Cloudflare Web Analytics beacon token. Public by nature — it ships in the HTML.
 * Installed manually (CF dashboard: "Enable with JS Snippet installation") because
 * the domain is DNS-only, so Cloudflare cannot auto-inject it. Set to null to
 * remove analytics entirely.
 */
export const CF_ANALYTICS_TOKEN: string | null = '2619cc29fa474f319ea7b50749e0c9c3';

export const WDS_URL = 'https://wargameds.com';

/** Norbi's Facebook group — the featured band on /links/. */
export const FACEBOOK_GROUP_NAME = "Almandine's Wargame Tools";
export const FACEBOOK_GROUP_URL = 'https://www.facebook.com/groups/1028389660209751';

export interface NavItem {
  label: string;
  href: string;
}

/**
 * Since 2026-12-05 the site carries only the Scenario Picker; the Companions
 * item is gone with the companion section (PUBLISH_COMPANIONS in
 * src/lib/resources.ts). Header.astro inserts Knowledge / Articles after the
 * first two items, once either has something published.
 */
export const NAV: NavItem[] = [
  { label: 'Home', href: '/' },
  { label: 'Scenario Picker', href: '/picker/' },
  { label: 'WDS Battle Map', href: '/battle-map/' },
  { label: 'Links', href: '/links/' },
  { label: 'About', href: '/about/' },
  { label: 'Contact', href: '/contact/' },
];
