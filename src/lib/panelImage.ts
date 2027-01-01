import { getImage } from 'astro:assets';
import type { ImageMetadata } from 'astro';

// Widths for the panel photo. The panel is tall, so object-fit: cover scales the
// landscape photo by height. Rendered width = panel height x aspect ratio.
export const PANEL_WIDTHS = [640, 960, 1280, 1600, 2000, 2560] as const;

// Desktop (>= 960px): panel is 100vh tall -> image width about 100vh x 1.52 = 152vh.
// Mobile: header is 33vh tall and full width -> width is max(100vw, 33vh x 1.52 = 50vh).
export const PANEL_SIZES = '(min-width: 960px) 152vh, max(100vw, 50vh)';

// Zoomed-out photo (D37): on desktop its width is set in src/pages/work/index.astro.
export const WIDE_PANEL_SIZES = '(min-width: 960px) max(33rem, 46vh), max(100vw, 50vh)';

export interface PanelSource {
  type: string;
  srcset: string;
}

export interface PanelImage {
  sources: PanelSource[];
  fallback: { src: string; srcset: string; width: number; height: number };
  sizes: string;
}

async function srcsetFor(src: ImageMetadata, format: 'avif' | 'webp' | 'jpg', quality: number) {
  const widths = PANEL_WIDTHS.filter((w) => w <= src.width);
  const parts = await Promise.all(
    widths.map(async (w) => {
      const img = await getImage({ src, width: w, format, quality });
      return { url: img.src, w };
    }),
  );
  return parts;
}

/** Build the <picture> sources and the preload data for one panel photo. */
export async function buildPanelImage(src: ImageMetadata, sizes: string = PANEL_SIZES): Promise<PanelImage> {
  const [avif, webp, jpg] = await Promise.all([
    srcsetFor(src, 'avif', 48),
    srcsetFor(src, 'webp', 70),
    srcsetFor(src, 'jpg', 75),
  ]);
  const toSet = (list: { url: string; w: number }[]) => list.map((p) => `${p.url} ${p.w}w`).join(', ');
  const largest = jpg[jpg.length - 1];
  return {
    sources: [
      { type: 'image/avif', srcset: toSet(avif) },
      { type: 'image/webp', srcset: toSet(webp) },
    ],
    fallback: {
      src: largest.url,
      srcset: toSet(jpg),
      width: largest.w,
      height: Math.round((largest.w * src.height) / src.width),
    },
    sizes,
  };
}
