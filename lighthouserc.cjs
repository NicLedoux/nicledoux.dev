// Lighthouse CI (spec §4f, D17). Mobile profile, 3 runs per page, median.
const limits = (lcp) => ({
  'categories:performance': ['error', { minScore: 0.95 }],
  'categories:accessibility': ['error', { minScore: 1 }],
  'categories:best-practices': ['error', { minScore: 1 }],
  // SEO is checked on the local server; "is-crawlable" and canonical differ from production.
  'categories:seo': ['error', { minScore: 0.9 }],
  'largest-contentful-paint': ['error', { maxNumericValue: lcp }],
  'cumulative-layout-shift': ['error', { maxNumericValue: 0.02 }],
  'total-blocking-time': ['error', { maxNumericValue: 100 }],
});

module.exports = {
  ci: {
    collect: {
      startServerCommand: 'node scripts/seed-test-kv.mjs && npx wrangler dev --port 8788 --persist-to .wrangler/test',
      startServerReadyPattern: 'Ready on',
      startServerReadyTimeout: 60000,
      url: [
        'http://localhost:8788/',
        'http://localhost:8788/about/',
        'http://localhost:8788/contact/',
        'http://localhost:8788/work/',
        'http://localhost:8788/projects/nasa-apod/',
      ],
      numberOfRuns: 3,
      settings: { onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'] },
    },
    assert: {
      assertMatrix: [
        { matchingUrlPattern: '^(?!.*nasa-apod).*$', assertions: limits(1800) },
        // The picture is on NASA's server. The extra connection costs about 600 ms on a slow phone (D28).
        { matchingUrlPattern: 'nasa-apod', assertions: limits(2200) },
      ],
    },
    upload: { target: 'filesystem', outputDir: '.lighthouseci' },
  },
};
