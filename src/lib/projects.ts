import { getCollection, type CollectionEntry } from 'astro:content';

type Project = CollectionEntry<'projects'>;

/** Sort by the explicit order field (getCollection order is not stable). */
export function byOrder(a: Project, b: Project): number {
  return a.data.order - b.data.order;
}

export async function getProjects(status: 'featured' | 'archive'): Promise<Project[]> {
  const all = await getCollection('projects', (p) => p.data.status === status);
  return all.sort(byOrder);
}
