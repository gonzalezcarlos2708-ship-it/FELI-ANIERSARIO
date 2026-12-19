// crear-video.js v2 — vídeo de aniversario desde content/fotos/AAAA-MM/
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = __dirname;
const FOTOS_DIR = path.join(ROOT, 'content', 'fotos');
const OUT_DIR   = path.join(ROOT, 'video');
const CLIPS_DIR = path.join(OUT_DIR, 'clips');

// --- Configuración ---
const W = 1920, H = 1080, FPS = 25;
const DURACION_FOTO   = 3.5;
const DURACION_TITULO = 4;
const FADE            = 0.5;
const MAX_POR_MES     = 6;
const MUSICA          = path.join(ROOT, 'musica.mp3');
const TITULO          = 'Feliz aniversario';
const SUBTITULO       = 'Nuestro primer año juntos';
const TEXTO_CIERRE    = 'Gracias por este año';
const SUB_CIERRE      = 'Y por todos los que vienen';
// ---------------------

const MESES = ['enero','febrero','marzo','abril','mayo','junio',
               'julio','agosto','septiembre','octubre','noviembre','diciembre'];

function etiquetaMes(id) {
  const m = /^(\d{4})-(\d{2})$/.exec(id);
  if (!m) return id;
  return `${MESES[+m[2]-1] || m[2]} de ${m[1]}`;
}

function ffmpegDisponible() {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-version'], { encoding: 'utf8' });
  return r.status === 0;
}

function tieneDrawtext() {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8' });
  return r.status === 0 && /drawtext/.test(r.stdout || '');
}

function prepararFuente() {
  const cands = process.platform === 'win32'
    ? ['C:/Windows/Fonts/segoeui.ttf', 'C:/Windows/Fonts/arial.ttf', 'C:/Windows/Fonts/calibri.ttf']
    : process.platform === 'darwin'
      ? ['/System/Library/Fonts/Helvetica.ttc', '/Library/Fonts/Arial.ttf']
      : ['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
         '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'];
  for (const c of cands) {
    if (fs.existsSync(c)) {
      fs.copyFileSync(c, path.join(OUT_DIR, 'fuente.ttf'));
      return 'fuente.ttf'; // relativo a OUT_DIR
    }
  }
  return null;
}

function escribirTexto(nombre, texto) {
  fs.writeFileSync(path.join(OUT_DIR, nombre), texto, 'utf8');
  return nombre; // relativo a OUT_DIR
}

function run(args, desc) {
  const r = spawnSync('ffmpeg', args, { cwd: OUT_DIR, encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(`\n❌ Falló FFmpeg en: ${desc}`);
    console.error('─'.repeat(60));
    console.error((r.stderr || '').split('\n').slice(-25).join('\n'));
    console.error('─'.repeat(60));
    process.exit(1);
  }
}

function fadeInOut(dur) {
  return `fade=t=in:st=0:d=${FADE},fade=t=out:st=${(dur - FADE).toFixed(2)}:d=${FADE}`;
}

function drawText(font, textfile, size, color, xExpr, yExpr) {
  if (!font) return '';
  return `drawtext=fontfile=${font}:textfile=${textfile}:expansion=none:` +
         `fontsize=${size}:fontcolor=${color}:x=${xExpr}:y=${yExpr}:` +
         `shadowcolor=black@0.6:shadowx=2:shadowy=2`;
}

function main() {
  if (!ffmpegDisponible()) {
    console.error('❌ FFmpeg no encontrado en el PATH. Instálalo y reabre la terminal.');
    process.exit(1);
  }
  if (!fs.existsSync(FOTOS_DIR)) {
    console.error('❌ No existe content/fotos/');
    process.exit(1);
  }

  fs.mkdirSync(CLIPS_DIR, { recursive: true });

  const conDrawtext = tieneDrawtext();
  const font = conDrawtext ? prepararFuente() : null;
  if (!conDrawtext) console.warn('⚠️  Tu FFmpeg no tiene drawtext: los textos no saldrán.');
  else if (!font)   console.warn('⚠️  No encontré fuente TTF: los textos no saldrán.');

  // Textos en archivos para evitar problemas de acentos/comillas
  const fTitulo    = font ? escribirTexto('titulo.txt', TITULO) : null;
  const fSubtitulo = font ? escribirTexto('subtitulo.txt', SUBTITULO) : null;
  const fCierre    = font ? escribirTexto('cierre.txt', TEXTO_CIERRE) : null;
  const fSubCierre = font ? escribirTexto('subcierre.txt', SUB_CIERRE) : null;

  const EXT = /\.(jpe?g|png|webp)$/i;
  const meses = fs.readdirSync(FOTOS_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory()).map(d => d.name).sort();

  const plan = [];
  const heic = [];
  for (const id of meses) {
    const dir = path.join(FOTOS_DIR, id);
    const archivos = fs.readdirSync(dir);
    let fotos = archivos.filter(f => EXT.test(f)).sort();
    heic.push(...archivos.filter(f => /\.(heic|heif)$/i.test(f)).map(f => `${id}/${f}`));
    if (MAX_POR_MES && fotos.length > MAX_POR_MES) {
      const paso = fotos.length / MAX_POR_MES;
      fotos = Array.from({ length: MAX_POR_MES }, (_, i) => fotos[Math.floor(i * paso)]);
    }
    if (fotos.length) plan.push({ id, label: etiquetaMes(id), fotos: fotos.map(f => path.join(dir, f)) });
  }

  if (!plan.length) {
    console.error('❌ No hay fotos compatibles (JPG/PNG/WebP).');
    if (heic.length) console.error(`   ${heic.length} HEIC/HEIF no son legibles por FFmpeg: conviértelas a JPG.`);
    process.exit(1);
  }

  const total = plan.reduce((s, m) => s + m.fotos.length, 0);
  console.log(`📸 ${plan.length} meses · ${total} fotos`);
  if (heic.length) console.log(`⚠️  ${heic.length} HEIC omitidas`);

  const clips = [];
  let idx = 0;

  // ---------- Portada ----------
  {
    const out = 'clips/intro.mp4';
    const vf = [
      font ? drawText(font, fTitulo,    96, '0xff7eb6', '(w-text_w)/2', '(h-text_h)/2-40') : '',
      font ? drawText(font, fSubtitulo, 40, '0xb388ff', '(w-text_w)/2', 'h/2+60')            : '',
      fadeInOut(DURACION_TITULO)
    ].filter(Boolean).join(',');

    run(['-y',
      '-f', 'lavfi', '-i', `color=c=0x0f0b14:s=${W}x${H}:d=${DURACION_TITULO}:r=${FPS}`,
      '-vf', vf, '-an',
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p',
      out], 'portada');
    clips.push(path.join(OUT_DIR, out));
    idx++;
    console.log('  ✓ portada');
  }

  // ---------- Fotos ----------
  const labelFiles = {};
  for (const mes of plan) {
    if (font) labelFiles[mes.id] = escribirTexto(`mes_${mes.id}.txt`, mes.label);

    for (let i = 0; i < mes.fotos.length; i++) {
      const foto = mes.fotos[i];
      const out = `clips/clip_${String(idx).padStart(4, '0')}.mp4`;
      const mostrarMes = i === 0;

      const overlayText = (font && mostrarMes)
        ? `,${drawText(font, labelFiles[mes.id], 44, 'white', '(w-text_w)/2', 'h-90')}`
        : '';

      const fc = [
        `[0:v]split=2[bg][fg]`,
        `[bg]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=30:5[bgblur]`,
        `[fg]scale=${W}:${H}:force_original_aspect_ratio=decrease[fgscaled]`,
        `[bgblur][fgscaled]overlay=(W-w)/2:(H-h)/2[base]`,
        `[base]${fadeInOut(DURACION_FOTO)}${overlayText}[v]`
      ].join(';');

      run(['-y',
        '-loop', '1', '-framerate', String(FPS), '-t', String(DURACION_FOTO),
        '-i', foto,
        '-filter_complex', fc, '-map', '[v]', '-an',
        '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p',
        out], `foto ${path.basename(foto)}`);

      clips.push(path.join(OUT_DIR, out));
      idx++;
      console.log(`  ✓ ${path.basename(foto)}${mostrarMes ? ' [' + mes.label + ']' : ''}`);
    }
  }

  // ---------- Cierre ----------
  {
    const out = 'clips/outro.mp4';
    const vf = [
      font ? drawText(font, fCierre,    90, '0xff7eb6', '(w-text_w)/2', '(h-text_h)/2-40') : '',
      font ? drawText(font, fSubCierre, 40, '0xb388ff', '(w-text_w)/2', 'h/2+60')           : '',
      fadeInOut(DURACION_TITULO)
    ].filter(Boolean).join(',');

    run(['-y',
      '-f', 'lavfi', '-i', `color=c=0x0f0b14:s=${W}x${H}:d=${DURACION_TITULO}:r=${FPS}`,
      '-vf', vf, '-an',
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p',
      out], 'cierre');
    clips.push(path.join(OUT_DIR, out));
    console.log('  ✓ cierre');
  }

  // ---------- Concatenar ----------
  const lista = path.join(OUT_DIR, 'lista.txt');
  fs.writeFileSync(lista,
    clips.map(c => `file '${c.replace(/\\/g, '/')}'`).join('\n'), 'utf8');

  const sinMusica = 'aniversario-sin-musica.mp4';
  console.log('🎬 Concatenando...');
  run(['-y', '-f', 'concat', '-safe', '0', '-i', 'lista.txt',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart', sinMusica], 'concatenar');

  // ---------- Música ----------
  const final = 'aniversario.mp4';
  if (fs.existsSync(MUSICA)) {
    console.log('🎵 Añadiendo música...');
    run(['-y', '-i', sinMusica, '-i', MUSICA,
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest',
      '-movflags', '+faststart', final], 'música');
    fs.unlinkSync(path.join(OUT_DIR, sinMusica));
  } else {
    fs.renameSync(path.join(OUT_DIR, sinMusica), path.join(OUT_DIR, final));
    console.log('ℹ️  Sin musica.mp3: vídeo sin música.');
  }

  const st = fs.statSync(path.join(OUT_DIR, final));
  console.log(`\n✅ video/${final}  (${(st.size / 1024 / 1024).toFixed(1)} MB)`);
}

main();