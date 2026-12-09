# Riya's portfolio

Interactive portfolio built with React and Vite, including an illustrated room,
project books, a music video player, and an interactive profile and footer.

## Local development

Use Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

## Production build and regression checks

```sh
npm run build
npm test
npm run preview
```

The regression checks read the production output, so build before running tests.
See `QA-REPORT.txt` for the browser audit and test coverage.

## Vercel

Import this GitHub repository into Vercel. The root `vercel.json` configures
the Vite framework, `npm ci`, `npm run build`, and the `dist` output folder.
No environment variables or backend services are required.

Keep the `public` folder in the repository: it contains the original artwork,
project downloads, and all five seekable MP4 music videos. Build output,
dependencies, local environment files, and Vercel account metadata are ignored.
