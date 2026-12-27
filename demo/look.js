// The practice apps' own styles and fonts, served from demo/look and nothing else.
import { readFileSync, readdirSync } from 'node:fs';
const DIR = new URL('look/', import.meta.url),
  KIND = { css: 'text/css', js: 'text/javascript', woff2: 'font/woff2' };
const files = new Map(readdirSync(DIR).map(f => [`/look/${f}`, [readFileSync(new URL(f, DIR)), KIND[f.split('.').pop()]]]));
export const look = (path, res) => {
  const f = files.get(path);
  if (!f) return false;
  res.writeHead(200, { 'content-type': f[1], 'cache-control': 'public, max-age=3600' });
  res.end(f[0]);
  return true;
};
export const page = (title, app, body) =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/look/${app}.css"><body>${body}`;
export const fine = leaky =>
  `<p class="fine">A practice app for Nosy Bob. ${leaky ? "It has a hole in it on purpose, so don't keep anything real here." : "It gets wiped often, so don't keep anything real here."}</p>`;
