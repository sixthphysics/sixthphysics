import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import manifest from '@/app/manifest';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
import { SyllabusLandingPage } from '@/components/sixthphysics/syllabus-landing-page';
import {
  SIXTHPHYSICS_AGENT_API_URL,
  SIXTHPHYSICS_IBO_VERBATIM_DISCLAIMER,
  SIXTHPHYSICS_INDEPENDENCE_DISCLAIMER,
  SIXTHPHYSICS_LEGAL_EMAIL,
  SIXTHPHYSICS_LEGAL_PATH,
  SIXTHPHYSICS_LICENSE_NOTICE,
  SIXTHPHYSICS_LICENSE_URLS,
  SIXTHPHYSICS_LLMS_TXT_PATH,
  SIXTHPHYSICS_SITE_URL,
  SIXTHPHYSICS_SKILL_MD_PATH,
  SYLLABUS_SEO_CONFIGS,
  SYLLABUS_SEO_LIST,
  buildRootJsonLd,
  buildSyllabusJsonLd,
  buildSyllabusMetadata,
} from '@/lib/sixthphysics-web/seo';
import {
  SIXTHPHYSICS_SITE_HOST,
  normalizeLegacySpSource,
} from '@/lib/sixthphysics-web/site';

describe('SixthPhysics SEO metadata, routes, and structured data', () => {
  it('uses sixthphysics.co.uk as the canonical origin everywhere', () => {
    expect(SIXTHPHYSICS_SITE_URL).toBe('https://sixthphysics.co.uk');
    expect(SIXTHPHYSICS_SITE_HOST).toBe('sixthphysics.co.uk');
    const serialized = JSON.stringify([
      robots(),
      sitemap(),
      buildRootJsonLd(),
      ...SYLLABUS_SEO_LIST.map((cfg) => buildSyllabusJsonLd(cfg.syllabus)),
      ...SYLLABUS_SEO_LIST.map((cfg) => buildSyllabusMetadata(cfg.syllabus)),
    ]);
    expect(serialized).not.toContain('github.io');
  });

  it('rewrites legacy github.io SVG provenance to the canonical origin', () => {
    expect(
      normalizeLegacySpSource(
        '<svg data-sp-source="https://sixthphysics.github.io" role="img">',
      ),
    ).toBe('<svg data-sp-source="https://sixthphysics.co.uk" role="img">');
    expect(normalizeLegacySpSource("<svg data-sp-source='https://example.org'>")).toBe(
      "<svg data-sp-source='https://example.org'>",
    );
  });

  it('emits crawlable robots.txt pointing to the canonical sitemap', () => {
    const result = robots();
    expect(result.sitemap).toBe(`${SIXTHPHYSICS_SITE_URL}/sitemap.xml`);
    expect(result.host).toBe(SIXTHPHYSICS_SITE_URL);
    const rules = Array.isArray(result.rules) ? result.rules : [result.rules];
    expect(rules[0]).toMatchObject({
      userAgent: '*',
      allow: '/',
    });
  });

  it('emits sitemap.xml covering the home page, all three syllabus hubs, agent discovery docs, and /legal/', () => {
    const entries = sitemap();
    const urls = entries.map((entry) => entry.url);
    expect(urls).toEqual([
      `${SIXTHPHYSICS_SITE_URL}/`,
      `${SIXTHPHYSICS_SITE_URL}/ib-physics/`,
      `${SIXTHPHYSICS_SITE_URL}/a-level-physics/`,
      `${SIXTHPHYSICS_SITE_URL}/ncuk-ify-physics/`,
      `${SIXTHPHYSICS_SITE_URL}${SIXTHPHYSICS_LLMS_TXT_PATH}`,
      `${SIXTHPHYSICS_SITE_URL}${SIXTHPHYSICS_SKILL_MD_PATH}`,
      `${SIXTHPHYSICS_SITE_URL}${SIXTHPHYSICS_LEGAL_PATH}`,
    ]);
    for (const entry of entries) {
      if (entry.url.endsWith(SIXTHPHYSICS_LEGAL_PATH)) {
        expect(entry.priority).toBe(0.5);
      } else if (
        entry.url.endsWith(SIXTHPHYSICS_LLMS_TXT_PATH) ||
        entry.url.endsWith(SIXTHPHYSICS_SKILL_MD_PATH)
      ) {
        expect(entry.priority).toBeGreaterThanOrEqual(0.7);
      } else {
        expect(entry.priority).toBeGreaterThanOrEqual(0.9);
      }
      expect(entry.lastModified).toBeInstanceOf(Date);
    }
    expect(SIXTHPHYSICS_LEGAL_EMAIL).toBe('legal@sixthphysics.co.uk');
    expect(SIXTHPHYSICS_LICENSE_NOTICE.toLowerCase()).not.toContain(
      'commercial licensing'
    );
    expect(SIXTHPHYSICS_IBO_VERBATIM_DISCLAIMER).toContain(
      'International Baccalaureate, Baccalauréat International, Bachillerato Internacional and IB are registered trademarks owned by the International Baccalaureate Organization.'
    );
  });

  it('emits a valid web app manifest with high-res mascot PNG and fallback ICO icons', () => {
    const result = manifest();
    expect(result.short_name).toBe('SixthPhysics');
    expect(result.start_url).toBe('/');
    expect(result.icons?.some((icon) => icon.src === '/icon-512.png')).toBe(true);
    expect(result.icons?.some((icon) => icon.src === '/icon-192.png')).toBe(true);
  });

  it('builds root schema.org JSON-LD graph linking GitHub, Hugging Face, syllabi, and the zero-auth WebAPI', () => {
    const jsonLd = buildRootJsonLd(7643);
    expect(jsonLd['@context']).toBe('https://schema.org');
    const types = jsonLd['@graph'].map((node) => node['@type']);
    expect(types).toEqual([
      'Organization',
      'WebSite',
      'WebApplication',
      'ItemList',
      'WebAPI',
    ]);
    const webApp = jsonLd['@graph'][2] as {
      isAccessibleForFree: boolean;
      license: string;
      offers: { price: string };
      description: string;
    };
    expect(webApp.isAccessibleForFree).toBe(true);
    expect(webApp.license).toBe(SIXTHPHYSICS_LICENSE_URLS.code);
    expect(webApp.offers.price).toBe('0');
    expect(webApp.description).toContain('7,643');
    const webApi = jsonLd['@graph'][4] as {
      url: string;
      documentation: string;
    };
    expect(webApi.url).toBe(SIXTHPHYSICS_AGENT_API_URL);
    expect(webApi.documentation).toBe(`${SIXTHPHYSICS_SITE_URL}${SIXTHPHYSICS_LLMS_TXT_PATH}`);
  });

  it.each(SYLLABUS_SEO_LIST)(
    'builds valid metadata, JSON-LD, and crawlable static HTML for $slug',
    (cfg) => {
      const meta = buildSyllabusMetadata(cfg.syllabus);
      expect(meta.alternates?.canonical).toBe(cfg.path);
      expect(meta.openGraph?.url).toBe(`${SIXTHPHYSICS_SITE_URL}${cfg.path}`);

      const jsonLd = buildSyllabusJsonLd(cfg.syllabus, cfg.defaultCounts);
      const types = jsonLd['@graph'].map((node) => node['@type']);
      expect(types).toEqual([
        'CollectionPage',
        'LearningResource',
        'BreadcrumbList',
        'FAQPage',
      ]);
      const resource = jsonLd['@graph'][1] as { license: string };
      expect(resource.license).toBe(SIXTHPHYSICS_LICENSE_URLS.content);

      const html = renderToStaticMarkup(
        React.createElement(SyllabusLandingPage, {
          syllabus: cfg.syllabus,
          counts: cfg.defaultCounts,
        })
      );
      expect(html).toContain(cfg.title);
      expect(html).toContain(cfg.gravityBadge);
      expect(html).toContain(`/?syllabus=${cfg.syllabus}`);
      expect(html).toContain(`/?mode=mock&amp;syllabus=${cfg.syllabus}`);
      expect(html).toContain(`/?mode=pdf&amp;syllabus=${cfg.syllabus}`);
      expect(html).not.toContain('Free AI grading via');
      expect(html).toContain(SIXTHPHYSICS_LICENSE_NOTICE.replace(/&/g, '&amp;'));
      expect(html).toContain(SIXTHPHYSICS_INDEPENDENCE_DISCLAIMER);
      for (const topic of cfg.catalogue.topics) {
        expect(html).toContain(topic.title);
      }
    }
  );

  it('keeps IB, A-Level, and NCUK gravity conventions distinct in SEO badges and reflects IB 2025 Paper 1B & SL Paper 2 55-mark specs', () => {
    expect(SYLLABUS_SEO_CONFIGS.ib.gravityBadge).toContain('9.8');
    expect(SYLLABUS_SEO_CONFIGS.alevel.gravityBadge).toContain('9.81');
    expect(SYLLABUS_SEO_CONFIGS.ncuk.gravityBadge).toContain('9.81');

    const ibCfg = SYLLABUS_SEO_CONFIGS.ib;
    expect(ibCfg.metaTitle).toContain('Paper 1A, 1B & Paper 2');
    expect(ibCfg.description).toContain('Paper 1B');
    expect(ibCfg.description).toContain('55 marks SL');
    expect(ibCfg.heroSummary).toContain('Paper 1B');
    expect(ibCfg.keywords.some((k) => k.includes('Paper 1B'))).toBe(true);
    expect(ibCfg.faqs.some((f) => f.answer.includes('Paper 1B'))).toBe(true);
    expect(ibCfg.defaultCounts.countsByLevel.HL).toBeGreaterThanOrEqual(
      ibCfg.defaultCounts.countsByLevel.SL
    );

    const ibHtml = renderToStaticMarkup(
      React.createElement(SyllabusLandingPage, {
        syllabus: 'ib',
        counts: ibCfg.defaultCounts,
      })
    );
    expect(ibHtml).toContain('55 marks');
    expect(ibHtml).toContain('combined (1A+1B)');
  });
});
