// Puts fixed APOD entries in a local KV store for Playwright and Lighthouse. Never touches production.
import { getPlatformProxy } from 'wrangler';

const NASA = 'https://assets.science.nasa.gov/content/dam/science/cds/apod/apod/2026/december';
const day = (offset) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(Date.now() + offset * 86_400_000);

const entry = (date, title, over = {}) => ({
  date,
  title,
  media_type: 'image',
  url: `${NASA}/uranus.jpg`,
  hdurl: `${NASA}/uranus.jpg`,
  explanation: 'A planet with rings. This text is a test entry with "quotes" & symbols. '.repeat(6).trim(),
  explanation_html:
    '<b>A planet</b> with <a href="https://science.nasa.gov/uranus/" target="_blank" rel="noopener">rings</a>. This text is a test entry.',
  copyright: 'Ann Lee',
  alt: 'A bright planet inside thin rings.',
  permalink: 'https://science.nasa.gov/apod/',
  ...over,
});

const entries = [
  entry(day(0), 'Test Today'),
  entry(day(-1), 'Test Yesterday', { alt: 'See Explanation. Clicking on the picture downloads it.' }),
  entry('2025-07-04', 'Test </script> "Galaxy" & Cluster'),
  entry('2025-07-05', 'Test Player', {
    media_type: 'video',
    url: 'https://www.youtube-nocookie.com/embed/abc',
    hdurl: `${NASA}/gaia-frame.png`,
  }),
  entry('2025-07-06', 'Test Film', { media_type: 'video', url: `${NASA}/wind.mp4` }),
  entry('1995-06-16', 'Test Lost', { media_type: 'other', url: 'https://science.nasa.gov/apod/', hdurl: null }),
];

const { env, dispose } = await getPlatformProxy({ persist: { path: '.wrangler/test/v3' } });
for (const e of entries) await env.APOD_CACHE.put(`apod:v1:date:${e.date}`, JSON.stringify(e));
await dispose();
console.log(`seed: ${entries.length} test entries`);
