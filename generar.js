const fs = require('fs');
const path = require('path');

const FOTOS = path.join(__dirname, 'content', 'fotos');
const OUT = path.join(__dirname, 'content', 'fotos.json');
const EXT = /\.(jpe?g|png|webp|gif|avif)$/i;

const months = [];
if (fs.existsSync(FOTOS)) {
  for (const d of fs.readdirSync(FOTOS, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const dir = path.join(FOTOS, d.name);
    const photos = fs.readdirSync(dir)
      .filter(f => EXT.test(f))
      .sort()
      .map(f => `content/fotos/${d.name}/${encodeURIComponent(f)}`);
    if (photos.length) months.push({ id: d.name, photos });
  }
}
months.sort((a, b) => a.id.localeCompare(b.id));
fs.writeFileSync(OUT, JSON.stringify(months, null, 2));

console.log(`✓ ${months.length} meses · ${months.reduce((s, m) => s + m.photos.length, 0)} fotos`);