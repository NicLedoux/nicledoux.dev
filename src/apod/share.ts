// Title, description, and share image for one entry (spec §4e, D15).
import type { ApodEntry } from '../worker/normalize';
import { IMAGE_SIZES, screenImage, shareImage } from './images';

const PAGE_URL = 'https://nicledoux.dev/projects/nasa-apod/';

export const pageTitle = (title: string) => `${title} · NASA Picture of the Day · Nic Ledoux`;

export function shortText(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;:.]+$/, '')}…`;
}

/** NASA's old entries all have the same useless alt text. */
export const altText = (entry: ApodEntry) =>
  !entry.alt || /^see explanation/i.test(entry.alt) ? entry.title : entry.alt;

const attr = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

export function shareTags(entry: ApodEntry, dated: boolean) {
  const title = pageTitle(entry.title);
  const description = shortText(entry.explanation);
  const url = dated ? `${PAGE_URL}?date=${entry.date}` : PAGE_URL;
  const attributes: [selector: string, attribute: string, value: string][] = [
    ['meta[name="description"]', 'content', description],
    ['link[rel="canonical"]', 'href', url],
    ['meta[property="og:title"]', 'content', title],
    ['meta[property="og:description"]', 'content', description],
    ['meta[property="og:url"]', 'content', url],
  ];
  // A video uses its first frame. An entry with no picture keeps the site's own share image.
  if (entry.hdurl) attributes.push(['meta[property="og:image"]', 'content', shareImage(entry.hdurl)]);

  let preload = '';
  let picture = '';
  if (entry.media_type === 'image') {
    const { src, srcSet } = screenImage(entry.url);
    const source = srcSet ? `imagesrcset="${attr(srcSet)}" imagesizes="${attr(IMAGE_SIZES)}"` : '';
    preload = `<link rel="preload" as="image" href="${attr(src)}" ${source} fetchpriority="high">`;
    // In the HTML, so the picture does not wait for the script.
    const set = srcSet ? `srcset="${attr(srcSet)}" sizes="${attr(IMAGE_SIZES)}"` : '';
    picture = `<div class="apod-picture"><img class="is-loaded" src="${attr(src)}" ${set} alt="${attr(altText(entry))}" fetchpriority="high"></div>`;
  }
  return { title, attributes, preload, picture };
}
