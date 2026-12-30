// Site-wide facts. One place to change them.
export const SITE = {
  name: 'Nic Ledoux',
  url: 'https://nicledoux.dev',
  bio: "I'm a software engineer and digital projects editor in Flagstaff, Arizona, finishing a Master's in Computer Science at Ball State. I took the long way here, through the Army and restaurant kitchens. When I'm not at a computer, I'm usually out photographing landscapes or stargazing.",
  role: 'Software engineer · Veteran · Photographer',
  email: 'info@nicledoux.dev',
  // Turnstile site key: public, one per site. The matching secret is only in Cloudflare.
  turnstileKey: '0x4AAAAAAHI9Ma3IuNe_SUtX',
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
