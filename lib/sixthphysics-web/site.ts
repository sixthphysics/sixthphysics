/**
 * Canonical public origin for the SixthPhysics static site.
 *
 * Kept dependency-free so client components, build scripts and the live
 * generator can share it without pulling in SEO/syllabus modules.
 */
export const SIXTHPHYSICS_SITE_URL = 'https://sixthphysics.co.uk';

/** Bare host used for the GitHub Pages `CNAME` file. */
export const SIXTHPHYSICS_SITE_HOST = new URL(SIXTHPHYSICS_SITE_URL).host;

/** Former public origins that now 301-redirect to {@link SIXTHPHYSICS_SITE_URL}. */
export const SIXTHPHYSICS_LEGACY_SITE_URLS = [
  'https://sixthphysics.github.io',
] as const;

const LEGACY_SP_SOURCE_PATTERN =
  /\bdata-sp-source=(["'])https?:\/\/sixthphysics\.github\.io\/?\1/gi;

/**
 * Rewrites any legacy `data-sp-source` provenance attribute (from older
 * generated SVGs) to the canonical site URL.
 */
export function normalizeLegacySpSource(markup: string): string {
  return markup.replace(
    LEGACY_SP_SOURCE_PATTERN,
    `data-sp-source="${SIXTHPHYSICS_SITE_URL}"`,
  );
}
