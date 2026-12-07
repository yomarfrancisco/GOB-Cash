/**
 * Bank brand tiles (Part 49.2) — SVG masters → PNG sizes.
 * Spec: 28% corner radius, edge-to-edge bank color, mark ~60–72% of edge.
 *
 * Marks match the COLOURS table chips in the treatment manual:
 * Standard shield (own colours), Absa white circle+wordmark, FNB black tree,
 * Nedbank white N, bim white serif M, Moza white zigzag M.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const OUT = path.join(ROOT, 'public/assets/banks')
const SIZES = [28, 40, 56, 84, 120, 256, 512, 1024]
const R = Math.round(1024 * 0.28)

const TILE = (fill, mark) => `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024" fill="none">
  <rect width="1024" height="1024" rx="${R}" ry="${R}" fill="${fill}"/>
  <g transform="translate(512 512)">${mark}</g>
</svg>`

const ICONS = {
  // Absa — white ring + lowercase wordmark
  absa: TILE(
    '#A90C2B',
    `<circle cx="0" cy="0" r="300" fill="none" stroke="#FFFFFF" stroke-width="36"/>
    <g fill="#FFFFFF" font-family="Arial, Helvetica, sans-serif" font-weight="700" text-anchor="middle">
      <text x="0" y="52" font-size="176" letter-spacing="-2">absa</text>
    </g>`
  ),

  // FNB — black acacia tree
  fnb: TILE(
    '#F7941D',
    `<g fill="#18181B">
      <path d="M0 -280
        C120 -280 210 -230 230 -170
        C270 -160 300 -110 280 -60
        C310 -20 300 40 250 55
        C260 110 210 150 150 145
        C120 190 50 210 0 205
        C-50 210 -120 190 -150 145
        C-210 150 -260 110 -250 55
        C-300 40 -310 -20 -280 -60
        C-300 -110 -270 -160 -230 -170
        C-210 -230 -120 -280 0 -280 Z"/>
      <path d="M-32 -40 L32 -40 L48 250 L-48 250 Z"/>
      <rect x="-170" y="238" width="340" height="30" rx="12"/>
    </g>`
  ),

  // Nedbank — faceted geometric N (manual hero mark)
  nedbank: TILE(
    '#1B613F',
    `<g fill="#FFFFFF">
      <path d="M-270 -290 L-40 -290 L200 80 L-30 80 Z"/>
      <path d="M-20 -80 L250 -80 L70 290 L-200 290 Z"/>
      <path d="M-30 80 L200 80 L90 200 Z" fill="#1B613F"/>
      <path d="M-40 -180 L140 -180 L-20 -80 Z" fill="#1B613F"/>
    </g>`
  ),

  // Standard Bank — shield in own colours (white + blue motif)
  standard: TILE(
    '#0A408C',
    `<g>
      <path d="M0 -310 L250 -230 L250 70 C250 200 130 300 0 340 C-130 300 -250 200 -250 70 L-250 -230 Z" fill="#FFFFFF"/>
      <path d="M-160 -180 L160 -180 L160 -120 L40 -120 L40 40 L160 40 L160 100 L-40 100 L-40 -120 L-160 -120 Z" fill="#0A408C"/>
      <path d="M40 40 L160 40 L90 200 L40 100 Z" fill="#5BA3D9"/>
      <path d="M-40 100 L40 100 L90 200 L-40 200 Z" fill="#0A408C"/>
    </g>`
  ),

  // Millennium bim — white serif M
  bim: TILE(
    '#CD0067',
    `<g fill="#FFFFFF" font-family="Georgia, 'Times New Roman', serif" font-weight="700" text-anchor="middle">
      <text x="0" y="140" font-size="520">M</text>
    </g>`
  ),

  // Moza Banco — white right-pointing chevron (official mark)
  moza: TILE(
    '#D9291C',
    `<g fill="#FFFFFF">
      <path d="M-255 -320 L265 0 L-255 320 L-255 150 L85 0 L-255 -150 Z"/>
    </g>`
  ),

  // BCI — deep blue + white initials (named in file list, no colour chip)
  bci: TILE(
    '#003B71',
    `<g fill="#FFFFFF" font-family="Arial Black, Helvetica, sans-serif" font-weight="700" text-anchor="middle">
      <text x="0" y="95" font-size="300" letter-spacing="10">BCI</text>
    </g>`
  ),

  // Generic fallback — #3F3F46 + building glyph
  generic: TILE(
    '#3F3F46',
    `<g fill="#FFFFFF">
      <path d="M-250 -30 L0 -300 L250 -30 Z"/>
      <rect x="-210" y="-30" width="420" height="290" rx="14"/>
      <rect x="-145" y="45" width="75" height="95" rx="10" fill="#3F3F46"/>
      <rect x="-35" y="45" width="75" height="95" rx="10" fill="#3F3F46"/>
      <rect x="75" y="45" width="75" height="95" rx="10" fill="#3F3F46"/>
      <rect x="-65" y="170" width="130" height="90" rx="10" fill="#3F3F46"/>
    </g>`
  ),
}

const MARKS_DIR = path.join(__dirname, 'marks')

/** Prefer an official mark PNG when present (composited on brand tile). */
async function rasterFromOfficialMark(name, fill) {
  const markPath = path.join(MARKS_DIR, `${name}-mark.png`)
  if (!fs.existsSync(markPath)) return null

  const master = 1024
  const r = Math.round(master * 0.28)
  const markTarget = Math.round(master * 0.64)
  const markMeta = await sharp(markPath).metadata()
  const mw = markMeta.width || markTarget
  const mh = markMeta.height || markTarget
  const scale = markTarget / Math.max(mw, mh)
  const nw = Math.max(1, Math.round(mw * scale))
  const nh = Math.max(1, Math.round(mh * scale))
  const ox = Math.round((master - nw) / 2)
  const oy = Math.round((master - nh) / 2)

  const markBuf = await sharp(markPath).resize(nw, nh).ensureAlpha().png().toBuffer()
  const tileSvg = Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${master}" height="${master}" viewBox="0 0 ${master} ${master}">
  <rect width="${master}" height="${master}" rx="${r}" ry="${r}" fill="${fill}"/>
</svg>`)

  return sharp(tileSvg)
    .composite([{ input: markBuf, left: ox, top: oy }])
    .png()
    .toBuffer()
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true })
  const manifest = []
  const fills = {
    absa: '#A90C2B',
    fnb: '#F7941D',
    nedbank: '#1B613F',
    standard: '#0A408C',
    bim: '#CD0067',
    moza: '#D9291C',
    bci: '#003B71',
    generic: '#3F3F46',
  }

  for (const [name, svg] of Object.entries(ICONS)) {
    const svgPath = path.join(OUT, `bank-${name}.svg`)
    fs.writeFileSync(svgPath, svg, 'utf8')

    const official = await rasterFromOfficialMark(name, fills[name] || '#3F3F46')
    const masterBuf = official || Buffer.from(svg)

    for (const size of SIZES) {
      await sharp(masterBuf)
        .resize(size, size, { fit: 'fill' })
        .png()
        .toFile(path.join(OUT, `bank-${name}-${size}.png`))
    }

    await sharp(masterBuf)
      .resize(256, 256, { fit: 'fill' })
      .png()
      .toFile(path.join(OUT, `bank-${name}.png`))

    manifest.push({
      name,
      svg: `/assets/banks/bank-${name}.svg`,
      png: `/assets/banks/bank-${name}.png`,
      sizes: Object.fromEntries(SIZES.map((s) => [s, `/assets/banks/bank-${name}-${s}.png`])),
      markSource: official ? 'official-png' : 'svg',
    })
    console.log('ok', name, official ? '(official mark)' : '(svg)')
  }

  fs.writeFileSync(
    path.join(OUT, 'manifest.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), icons: manifest }, null, 2)
  )
  console.log('done →', path.relative(ROOT, OUT))
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
