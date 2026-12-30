// NASA's own resizer (spec D28). science.nasa.gov uses it for its pages and share images.
const ORIGINAL = 'https://assets.science.nasa.gov/content/dam/';
const RESIZER = 'https://assets.science.nasa.gov/dynamicimage/assets/';

export const IMAGE_SIZES = '(min-width: 1200px) 1104px, 100vw';

function resized(hdurl: string, query: string): string | null {
  if (!hdurl.startsWith(ORIGINAL)) return null;
  return `${RESIZER}${hdurl.slice(ORIGINAL.length)}?${query}`;
}

export function screenImage(hdurl: string): { src: string; srcSet?: string } {
  // The resizer keeps PNG files as PNG. At 1280 px, one was 2.9 MB, so PNG stops at 960 px.
  const widths = /\.png$/i.test(hdurl) ? [480, 640, 960] : [480, 640, 960, 1280, 1920];
  const at = (w: number) => resized(hdurl, `w=${w}&fit=clip`);
  const src = at(960);
  if (!src) return { src: hdurl };
  return { src, srcSet: widths.map((w) => `${at(w)} ${w}w`).join(', ') };
}

/** About 1 KB. Shown blurred until the real picture loads. */
export const tinyImage = (hdurl: string) => resized(hdurl, 'w=64&fit=clip');

export const shareImage = (hdurl: string) => resized(hdurl, 'w=1200&h=630&fit=crop') ?? hdurl;
