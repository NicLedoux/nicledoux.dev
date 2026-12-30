import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// One Markdown file per project (spec §3a, D4, D5, D16).
const projects = defineCollection({
  loader: glob({ base: './src/content/projects', pattern: '**/*.md' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      summary: z.string().max(90),
      year: z.number().int().min(2015).max(2100),
      stack: z.array(z.string()).min(1),
      status: z.enum(['featured', 'archive']),
      order: z.number().int(),
      thumbnail: image().optional(),
      thumbnailAlt: z.string().optional(),
      links: z
        .object({
          page: z.string().startsWith('/projects/').optional(),
          live: z.string().url().optional(),
          code: z.string().url().optional(),
          legacy: z.string().startsWith('/legacy/').optional(),
        })
        .default({}),
      note: z.string().optional(),
    }),
});

export const collections = { projects };
