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

## Windows presentation

Extract the Windows ZIP, then double-click `Start Portfolio.bat`. The ZIP includes
an official portable Node.js runtime; no installation is needed to view it.
The local server supports video byte ranges so seeking works while streaming.

## GitHub Pages

Pages must publish the production `dist` build, not the React source in the
repository root. The Pages workflow builds and tests the site before deploying.
Asset URLs are relative so the same build works at `/riyasportfolio/` and Vercel.

## Artwork and media

`public/optimized` contains lossless WebP copies of the artwork used by the site.
The original PNGs and downloads remain in `public/images`. The profile and phone
retain their original high-resolution PNGs. Videos stream directly with byte
ranges; opening the player no longer fetches a complete video before playback.

Keep the `public` folder in the repository: it contains the original artwork,
project downloads, and all five seekable MP4 music videos. Build output,
dependencies, local environment files, and Vercel account metadata are ignored.
