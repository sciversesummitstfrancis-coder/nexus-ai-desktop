# NEXUS AI Website

Cinematic marketing site for the NEXUS AI offline-first desktop ecosystem.

Live: https://nexus-ai-cinematic-mnkc.arcada.app/

## Stack

React 19, TypeScript, Vite 7, Tailwind CSS 4, Three.js, Framer Motion and Lucide icons.

## Local development

```bash
cd website
npm install
npm run dev
```

Production build:

```bash
npm run build
```

The site is deployed through `vercel.json` using `npm install --ignore-scripts`.

## Content

Sections: Hero, Ecosystem, Models, Offline, Privacy, Technology, Desktop Showcase, Open Source, Get Started and final CTA.

The Desktop Showcase uses real screenshots from `docs/screenshots/` in the main repository, copied into `public/screenshots/`, plus the genuine application icon in `public/nexus-app-icon.png`. No fabricated product captures are used.

All repository links point to `https://github.com/sciversesummitstfrancis-coder/nexus-ai-desktop`.

This site is independent of the desktop application source but lives in the same repository for release simplicity.
