import fs from 'node:fs/promises';
import path from 'node:path';

const SITE_CONTENT_PATH = process.env.SITE_CONTENT_PATH || 'site-content.json';

const MEMBERS = [
  { name: 'Babs Boelens', slug: 'babs-boelens', url: 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/babs-boelens/' },
  { name: 'Ben van Damme', slug: 'ben-van-damme', url: 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/ben-van-damme/' },
  { name: 'Martin Dijkslag', slug: 'martin-dijkslag', url: 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/martin-dijkslag/' },
  { name: 'Dick de Groot', slug: 'dick-de-groot', url: 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/dick-de-groot/' },
  { name: 'Herman Hollak', slug: 'herman-hollak', url: 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/herman-hollak/' },
  { name: 'Maria Jutten', slug: 'maria-jutten', url: 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/maria-jutten/' },
  { name: 'Henk Leurink', slug: 'henk-leurink', url: 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/henk-leurink/' },
  { name: 'Martin Mornout', slug: 'martin-mornout', url: 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/martin-mornout/' },
  { name: 'Gerda Rorije', slug: 'gerda-rorije', url: 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/gerda-rorije/' },
  { name: 'Jannes Rosman', slug: 'jannes-rosman', url: 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/jannes-rosman/' },
  { name: 'Ed Schipper', slug: 'ed-schipper', url: 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/ed-schipper/' },
  { name: 'Gerhard Tibben', slug: 'gerhard-tibben', url: 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/gerhard-tibben/' },
  { name: 'Miranda van Triest', slug: 'miranda-van-triest', url: 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/miranda-van-triest/' },
];

function stripTags(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractBlocksAndImages(html, baseUrl) {
  const blocks = [];
  const pMatches = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)];
  for (const m of pMatches) {
    const txt = stripTags(m[1]);
    if (txt && txt.length > 2) blocks.push(txt);
  }

  const images = [];
  const imgMatches = [...html.matchAll(/<img[^>]+src=["']([^"']+)["'][^>]*>/gi)];
  for (const m of imgMatches) {
    let src = m[1].trim();
    if (!src || src.startsWith('data:')) continue;
    try {
      src = new URL(src, baseUrl).href;
    } catch {
      continue;
    }
    if (!images.includes(src)) images.push(src);
  }

  return {
    blocks: Array.from(new Set(blocks)),
    images,
  };
}

async function main() {
  const raw = await fs.readFile(SITE_CONTENT_PATH, 'utf8');
  const data = JSON.parse(raw);
  const memberPages = data.memberPages && typeof data.memberPages === 'object' ? data.memberPages : {};

  for (const member of MEMBERS) {
    try {
      const res = await fetch(member.url, { headers: { 'User-Agent': 'FotoclubDeSprengenSync/2.1' } });
      if (!res.ok) {
        console.warn(`Skip ${member.name}: HTTP ${res.status}`);
        continue;
      }
      const html = await res.text();
      const { blocks, images } = extractBlocksAndImages(html, member.url);
      memberPages[member.slug] = {
        title: member.name,
        url: member.url,
        blocks,
        images,
      };
      console.log(`OK ${member.name}: ${blocks.length} blokken, ${images.length} foto's`);
    } catch (err) {
      console.warn(`Fout bij ${member.name}: ${err.message}`);
    }
  }

  data.memberPages = memberPages;
  data.updated = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

  await fs.writeFile(path.resolve(SITE_CONTENT_PATH), JSON.stringify(data, null, 2) + '\n', 'utf8');
  console.log(`Bijgewerkt: ${SITE_CONTENT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
