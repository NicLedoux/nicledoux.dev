import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { ApodViewer, getFirstView } from './ApodViewer';
import type { ApodPageData } from './pageData';

// The Worker fills this tag. It is empty if NASA was slow.
const text = document.getElementById('apod-data')?.textContent?.trim();
const first = await getFirstView(text ? (JSON.parse(text) as ApodPageData) : null);

const root = document.getElementById('apod-root')!;
// The viewer must be in the page before the placeholder space goes away, or the text below jumps.
flushSync(() => createRoot(root).render(<ApodViewer first={first} />));
root.dataset.ready = '';
