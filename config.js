// The handful of things that change at launch. Each is one line: change it, push, and the next build
// carries it everywhere it appears (the app, the legal pages and the shared postcard pictures).

// The site's address, without https:// or a slash. Change it once the real domain is bought and
// connected in Vercel. docs/LAUNCH-CHECKLIST.md lists the other places that need the same address
// (Supabase redirect URLs, the join function's SITE_ORIGIN secret, each sign-in provider).
export const DOMAIN = "elsewhere-seven-zeta.vercel.app";

// Where walkers write for help, on the real domain, for example "help@yourdomain.com".
// Left empty, the legal pages show "contact email to be added" and the app shows no help address.
export const SUPPORT_EMAIL = "charlie@charliehilbrantfilms.com";

// The company's legal name as registered, for example "Liminal Oddities LLC".
// Left empty, the legal pages show "legal entity name".
export const ENTITY = "Charlie Hilbrant";

// The headline. It appears on the landing page, on the Walk now card and at the foot of every shared
// postcard picture. Swap in one of the others to change all three at once.
export const TAGLINE = "Nobody walks alone.";
// export const TAGLINE = "Somewhere else, someone is walking too.";
// export const TAGLINE = "Every step goes somewhere.";
// export const TAGLINE = "Walk alone, with company.";

export const SITE_URL = "https://" + DOMAIN;
