// organizar-fotos.js  (v2)
// Uso:
//   node organizar-fotos.js
//   node organizar-fotos.js "C:\ruta\a\mis\fotos"

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const EXT = /\.(jpe?g|png|webp|gif|avif|heic|heif|jfif)$/i;
const DESTINO = path.join(__dirname, 'content', 'fotos');
const ORIGEN = process.argv[2]
  ? path.resolve(process.argv[2].replace(/^["']|["']$/g, ''))
  : path.join(__dirname, 'fotos-sueltas');

/* ---------- Fecha por EXIF (JPEG) ---------- */
function fechaExif(buffer) {
  try {
    if (buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
    let offset = 2;
    while (offset < buffer.length - 4) {
      if (buffer[offset] !== 0xff) break;
      const marker = buffer[offset + 1];
      const size = buffer.readUInt16BE(offset + 2);
      if (marker === 0xe1) {
        const exifStart = offset + 4;
        if (buffer.toString('ascii', exifStart, exifStart + 4) === 'Exif') {
          const tiff = exifStart + 6;
          const little = buffer.toString('ascii', tiff, tiff + 2) === 'II';
          const readU16 = o => little ? buffer.readUInt16LE(o) : buffer.readUInt16BE(o);
          const readU32 = o => little ? buffer.readUInt32LE(o) : buffer.readUInt32BE(o);
          const ifd0 = tiff + readU32(tiff + 4);
          const entries = readU16(ifd0);
          for (let i = 0; i < entries; i++) {
            const entry = ifd0 + 2 + i * 12;
            const tag = readU16(entry);
            if (tag === 0x0132) {
              const count = readU32(entry + 4);
              const valOffset = readU32(entry + 8);
              const dateStr = buffer.toString('ascii', tiff + valOffset, tiff + valOffset + count - 1);
              const m = /^(\d{4}):(\d{2}):(\d{2})/.exec(dateStr);
              if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
            }
          }
        }
      }
      offset += 2 + size;
    }
  } catch {}
  return null;
}

/* ---------- Fecha por nombre de archivo ---------- */
function fechaPorNombre(name) {
  const base = path.parse(name).name;
  // Busca 20250115, 2025-01-15, 2025_01_15, etc.
  const m = /(20\d{2})[-_.]?(\d{2})[-_.]?(\d{2})/.exec(base);
  if (m) {
    const y = +m[1], mo = +m[2], d = +m[3];
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return new Date(y, mo - 1, d);
  }
  return null;
}

function obtenerFecha(file, name) {
  try {
    const buf = fs.readFileSync(file);
    const exif = fechaExif(buf);
    if (exif) return { fecha: exif, fuente: 'EXIF' };
  } catch {}
  const porNombre = fechaPorNombre(name);
  if (porNombre) return { fecha: porNombre, fuente: 'nombre' };
  const st = fs.statSync(file);
  return { fecha: st.mtime || st.ctime || new Date(), fuente: 'archivo' };
}

function mesDeFecha(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function recorrer(dir, cb) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) recorrer(full, cb);
    else cb(full, entry.name);
  }
}

/* ---------- Preparar carpetas ---------- */
fs.mkdirSync(DESTINO, { recursive: true });

if (!fs.existsSync(ORIGEN)) {
  if (!process.argv[2]) {
    fs.mkdirSync(ORIGEN, { recursive: true });
    console.log(`📁 Creé la carpeta:\n   ${ORIGEN}\n`);
    console.log('👉 Mete ahí tus fotos (o descomprime el .zip de Google Fotos)');
    console.log('   y vuelve a ejecutar:  node organizar-fotos.js\n');
  } else {
    console.error(`❌ No existe la carpeta:\n   ${ORIGEN}`);
  }
  process.exit(0);
}

console.log(`📂 Leyendo fotos de: ${ORIGEN}`);
console.log(`📁 Guardando en:     ${DESTINO}\n`);

let copiadas = 0, ignorados = 0, zips = 0, errores = 0;
const porMes = {};
const fuentes = { EXIF: 0, nombre: 0, archivo: 0 };

recorrer(ORIGEN, (file, name) => {
  if (/\.zip$/i.test(name)) { zips++; return; }
  if (!EXT.test(name)) { ignorados++; return; }

  try {
    const { fecha, fuente } = obtenerFecha(file, name);
    const mes = mesDeFecha(fecha);
    const carpetaMes = path.join(DESTINO, mes);
    fs.mkdirSync(carpetaMes, { recursive: true });

    let destino = path.join(carpetaMes, name);
    const { name: base, ext } = path.parse(name);
    let n = 1;
    while (fs.existsSync(destino)) {
      destino = path.join(carpetaMes, `${base}-${n}${ext}`);
      n++;
    }

    fs.copyFileSync(file, destino);
    porMes[mes] = (porMes[mes] || 0) + 1;
    fuentes[fuente]++;
    copiadas++;
    console.log(`  ✓ ${name} → ${mes}/  (${fuente})`);
  } catch (e) {
    errores++;
    console.warn(`  ⚠️  ${name}: ${e.message}`);
  }
});

console.log('\n──────────────────────────────');
console.log(`✅ Copiadas: ${copiadas}`);
if (zips)      console.log(`📦 Archivos .zip encontrados: ${zips}  → descomprímelos y vuelve a ejecutar`);
if (ignorados) console.log(`🚫 Archivos ignorados (no son imagen): ${ignorados}`);
if (errores)   console.log(`⚠️  Errores: ${errores}`);
console.log(`📅 Fecha sacada de → EXIF: ${fuentes.EXIF} | nombre: ${fuentes.nombre} | fecha archivo: ${fuentes.archivo}`);
for (const [mes, n] of Object.entries(porMes).sort()) {
  console.log(`   ${mes}: ${n} foto${n > 1 ? 's' : ''}`);
}
console.log('──────────────────────────────\n');

const generar = path.join(__dirname, 'generar.js');
if (fs.existsSync(generar)) {
  console.log('🔄 Actualizando content/fotos.json...');
  try {
    execFileSync(process.execPath, [generar], { stdio: 'inherit' });
  } catch (e) {
    console.warn('⚠️ No se pudo ejecutar generar.js:', e.message);
  }
}
console.log('\n🎉 Listo. Recarga la página con Ctrl+Shift+R.');