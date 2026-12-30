// Copy the 2022 site into public/legacy/2022/ before each build (spec §3d, D11).
// The copy is generated, so it is not committed (see .gitignore).
import { cp, rm, mkdir } from 'node:fs/promises';
import path from 'node:path';

const SRC = path.resolve('OldSite');
const DEST = path.resolve('public/legacy/2022');

// Excluded: Netlify files (D3) and Level Ground (D16). Furniture World is included (D24).
const EXCLUDE = [
  'netlify.toml',
  'netlify',
  'README.md',
  'NicLedoux.com.code-workspace',
  path.join('assets', 'portfolio', 'NASA_apod', 'netlify'),
  path.join('assets', 'portfolio', 'LevelGround'),
  path.join('assets', 'sass'),
  // Photo of another person; not for publication (decision 2026-12-11).
  path.join('images', 'fulls', '14.jpg'),
  path.join('images', 'PhotoThumbs', '14.jpg'),
  // Old resumes with a phone number. The first one redirects to the current resume (_redirects).
  path.join('assets', 'NicLedouxResume.pdf'),
  path.join('assets', 'oldNicLedouxResume.pdf'),
];

function excluded(src) {
  const rel = path.relative(SRC, src);
  if (rel === '') return false;
  if (path.basename(rel) === '.DS_Store') return true;
  return EXCLUDE.some((e) => rel === e || rel.startsWith(e + path.sep));
}

await rm(DEST, { recursive: true, force: true });
await mkdir(DEST, { recursive: true });
await cp(SRC, DEST, { recursive: true, filter: (src) => !excluded(src) });
console.log(`legacy: copied ${path.relative('.', SRC)} -> ${path.relative('.', DEST)}`);
