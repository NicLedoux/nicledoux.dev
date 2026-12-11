// Site-wide facts. One place to change them.
export const SITE = {
  name: 'Nic Ledoux',
  url: 'https://nicledoux.dev',
  pitch: "Software engineer. I build web apps that keep working when the services behind them don't.",
  role: 'Software engineer · Veteran · Photographer',
  email: 'info@nicledoux.dev',
  resume: '/NicLedouxResume.pdf',
  social: [
    { label: 'GitHub', href: 'https://github.com/NicLedoux' },
    { label: 'LinkedIn', href: 'https://www.linkedin.com/in/NicholasLedoux' },
    { label: 'Instagram', href: 'https://www.instagram.com/nicledouxphotos/' },
  ],
} as const;

export const NAV = [
  { label: 'Work', href: '/work/' },
  { label: 'About', href: '/about/' },
  { label: 'Résumé', href: SITE.resume },
  { label: 'Contact', href: '/contact/' },
] as const;
