// Definition-of-done assertions that a screenshot cannot prove.
// Usage: node scripts/check-dod.mjs
import { chromium } from 'playwright-core'
import { chromiumPath } from './chromium.mjs'

const BASE = process.env.BASE ?? 'http://localhost:5173/junkyard-camp/'
// Phase 7 additions (§6.5-6.7): check-acceptance.mjs already covers these
// three for scroll/multiplier, but that script belongs to another agent, and
// duplicating the check here costs nothing and keeps this gate self-contained
// for every route the material gate now covers too.
const MOBILE = [
  '/',
  '#/call/punctuality',
  '#/call/good_deed',
  '#/team/precious',
  '#/standings',
  '#/menu',
  '#/exports',
  '#/audit',
]

const browser = await chromium.launch({ executablePath: chromiumPath() })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })

let failures = 0
const check = (label, actual, expected) => {
  const ok = String(actual) === String(expected)
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${ok ? '' : ` — got ${actual}, expected ${expected}`}`)
}

const goto = async (route) => {
  await page.goto(BASE + route.replace(/^\//, ''), { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  /*
   * Wait for the route to have painted something, not merely for the network
   * to have gone quiet. The audit log renders two hundred rows off a derived
   * walk of the whole event log and takes longer than the flat 250ms below —
   * measuring it early found an empty page and reported, cheerfully, that
   * nothing on it was clipped.
   */
  await page
    .waitForFunction(() => document.body.innerText.trim().length > 0, null, { timeout: 5000 })
    .catch(() => {})
  await page.waitForTimeout(250)
}

// 1. No horizontal scroll at 390px on any mobile route.
for (const route of MOBILE) {
  await goto(route)
  const overflow = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth,
    win: window.innerWidth,
  }))
  check(`${route} no horizontal scroll (scrollWidth ${overflow.doc} <= ${overflow.win})`, overflow.doc <= overflow.win, true)
}

// 2. No multiplication sign anywhere in rendered text. Keys are counts.
for (const route of [...MOBILE, '#/display', '#/finale?reveal=all']) {
  await goto(route)
  const hits = await page.evaluate(() => {
    const bad = []
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    let n
    while ((n = walk.nextNode())) {
      if (/[×✕✖x]\s*\d/.test(n.nodeValue ?? '')) bad.push(n.nodeValue.trim().slice(0, 40))
    }
    return bad
  })
  check(`${route} no multiplier notation`, hits.length, 0)
  if (hits.length) console.log('   ', hits)
}

/*
 * 2b. …and no crest DRAWS one either. The scan above walks text nodes, so it
 * is blind to an SVG path, and the WARRIORS emblem shipped for a while as
 * crossed blades over a diamond boss — four-fold symmetric, square-ended, and
 * unmistakably a × at every size it rendered at.
 *
 * A mark that survives a 90-degree rotation unchanged reads as an operator
 * rather than as an object, so that is what this measures: rasterise each
 * crest, compare it against a quarter-turn of itself, and fail anything that
 * matches too closely.
 */
await goto('#/standings')
const symmetric = await page.evaluate(async () => {
  const out = []
  const svgs = [...document.querySelectorAll('svg')].filter((s) => s.viewBox?.baseVal?.width === 64)
  for (const svg of svgs.slice(0, 8)) {
    const src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(new XMLSerializer().serializeToString(svg))))
    const im = new Image()
    im.src = src
    try {
      await im.decode()
    } catch {
      continue
    }
    const N = 64
    const draw = (turn) => {
      const c = document.createElement('canvas')
      c.width = c.height = N
      const x = c.getContext('2d')
      x.translate(N / 2, N / 2)
      x.rotate((turn * Math.PI) / 2)
      x.drawImage(im, -N / 2, -N / 2, N, N)
      return x.getImageData(0, 0, N, N).data
    }
    const a = draw(0)
    const b = draw(1)
    // Compare only near the centre, where an emblem lives — the bezel and its
    // ring are rotationally symmetric by design and would mask the emblem.
    let diff = 0
    let n = 0
    for (let y = 18; y < 46; y++) {
      for (let x = 18; x < 46; x++) {
        const i = (y * N + x) * 4
        diff += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])
        n += 3
      }
    }
    out.push(Math.round((diff / n) * 10) / 10)
  }
  return out
})
const flat = symmetric.filter((d) => d < 6)
check(
  `crest emblems are not 90-degree symmetric (min delta ${symmetric.length ? Math.min(...symmetric) : 'n/a'})`,
  flat.length,
  0,
)

/*
 * 3-4. Board rows. Found by the link each row carries to its team sheet rather
 * than by class name, so restyling the board cannot silently disable these.
 */
await goto('/')
const board = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('a[href*="#/team/"]')]
  return rows.map((row) => {
    const r = row.getBoundingClientRect()
    // The score is the last text in the row shaped like a one-decimal number.
    const walk = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
    let scoreNode = null
    let n
    while ((n = walk.nextNode())) if (/^\s*\d+\.\d\s*$/.test(n.nodeValue ?? '')) scoreNode = n
    const scoreEl = scoreNode?.parentElement ?? null
    const sr = scoreEl?.getBoundingClientRect()
    return {
      height: Math.round(r.height),
      score: scoreNode?.nodeValue?.trim() ?? null,
      right: sr ? Math.round(sr.right) : null,
      clipped: scoreEl ? scoreEl.scrollWidth > scoreEl.clientWidth + 1 : false,
    }
  })
})
check(`board has 8 rows (${board.length})`, board.length, 8)
check(
  `board row heights identical (${[...new Set(board.map((b) => b.height))].join(',')})`,
  new Set(board.map((b) => b.height)).size,
  1,
)
check('board scores well-formed N.N', board.every((b) => /^\d+\.\d$/.test(b.score ?? '')), true)
check('board scores not clipped', board.every((b) => !b.clipped), true)

/*
 * The scores share one column edge. CLAUDE.md asks for right-aligned numerals
 * on a shared edge and that rigour is most of why the board reads expensive;
 * 1px of tolerance covers subpixel text metrics.
 */
const rights = board.map((b) => b.right).filter((r) => r !== null)
const edgeSpread = rights.length ? Math.max(...rights) - Math.min(...rights) : 999
check(`board scores share a column edge (spread ${edgeSpread}px)`, edgeSpread <= 1, true)

/*
 * The board is a standings board: rows run best-first. This was wrong for a
 * while — rows sat in roster order while the rank numerals came from the sorted
 * derivation, so the board read 1,2,3,6,5,7,3,8 down the page.
 */
const order = board.map((b) => Number(b.score))
check(
  `board rows sorted by score descending (${order.join(' ')})`,
  order.every((v, i) => i === 0 || order[i - 1] >= v),
  true,
)

// 5. Roll call: every row is at least 56px and the whole plate is the hit area.
await goto('#/call/good_deed')
const rows = await page.evaluate(() =>
  [...document.querySelectorAll('button[aria-pressed]')].map((b) => {
    const r = b.getBoundingClientRect()
    return { h: Math.round(r.height), w: Math.round(r.width) }
  }),
)
check(`roll call has 8 rows (${rows.length})`, rows.length, 8)
check(`roll call rows >= 56px (min ${Math.min(...rows.map((r) => r.h))})`, rows.every((r) => r.h >= 56), true)
check(`roll call rows full-width (min ${Math.min(...rows.map((r) => r.w))}px)`, rows.every((r) => r.w >= 330), true)

// 6. prefers-reduced-motion drops arc flicker and keyframes but keeps state.
const reduced = await browser.newContext({
  viewport: { width: 390, height: 844 },
  reducedMotion: 'reduce',
})
const rpage = await reduced.newPage()
await rpage.goto(BASE + 'call/punctuality'.replace(/^\//, ''), { waitUntil: 'networkidle' })
await rpage.goto(BASE + '#/team/precious', { waitUntil: 'networkidle' })
await rpage.evaluate(() => document.fonts.ready)
await rpage.waitForTimeout(300)
const anim = await rpage.evaluate(() => {
  let running = 0
  for (const el of document.querySelectorAll('*')) {
    const cs = getComputedStyle(el)
    if (cs.animationName && cs.animationName !== 'none' && cs.animationPlayState === 'running') running++
  }
  return running
})
check(`reduced motion: no running keyframe animations (${anim})`, anim, 0)
/*
 * State still renders. Asserted on the rendered readout rather than on a
 * particular element, because reduced motion must not cost a leader the
 * information — the "n / 7" count has to be on screen either way.
 */
const trackPresent = await rpage.evaluate(() => /\d\s*\/\s*7/.test(document.body.innerText))
check('reduced motion: punctuality count still rendered', trackPresent, true)
await reduced.close()

/*
 * 7. Team names on the board are cream, never tinted. The team colour carries
 * the crest glyph, a lit cell and a meter segment; spending it on the name too
 * flattens the hierarchy and costs those three their signal.
 */
await goto('/')
// The board carries the FULL name now — the director asked to read the names,
// so the row's top line belongs to the name alone and keys/today moved into
// the meter line and the score window to make the space.
const BOARD_NAMES = [
  'Pink Junkyard Warriors',
  'Precious Pieces',
  'Hidden Gems',
  "God's Pearls",
  'Fire Knights',
  'Innocent',
  'Forged',
  'Rust Revival Co.',
]
const tinted = await page.evaluate((names) => {
  const cream = getComputedStyle(document.documentElement).getPropertyValue('--color-text').trim()
  const toRgb = (hex) => {
    const n = parseInt(hex.slice(1), 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  const target = toRgb(cream)
  const bad = []
  for (const el of document.querySelectorAll('a[href*="#/team/"] *')) {
    const text = el.textContent?.trim() ?? ''
    if (!names.includes(text) || el.children.length) continue
    const m = getComputedStyle(el).color.match(/\d+/g)
    if (!m) continue
    const d = Math.max(...[0, 1, 2].map((i) => Math.abs(Number(m[i]) - target[i])))
    if (d > 28) bad.push(`${text}=${getComputedStyle(el).color}`)
  }
  return bad
}, BOARD_NAMES)
check(`board team names are cream${tinted.length ? ` (${tinted.join(', ')})` : ''}`, tinted.length, 0)

/*
 * 8. No team name is clipped, anywhere.
 *
 * A leader reads the board by looking for their team, so a name cut off
 * mid-word is worse than a wrong colour. Every surface either carries
 * `shortName` (roll call, standings, the audit log, exports) or fits the
 * full name to the space it has (the board's row, the big screen's two-line
 * nameplate, the team sheet's crest legend) — this measures the outcome
 * rather than trusting either.
 *
 * Overflow, not ellipsis, is what is measured: `text-overflow: ellipsis`
 * hides the clipping from the eye but scrollWidth still exceeds clientWidth,
 * so a truncated "RUST REVIVAL C…" fails here exactly as a clipped one does.
 */
const TEAM_NAMES = [
  'WARRIORS',
  'PRECIOUS',
  'GEMS',
  'PEARLS',
  'KNIGHTS',
  'INNOCENT',
  'FORGED',
  'RUST CO.',
  'Pink Junkyard Warriors',
  'Precious Pieces',
  'Hidden Gems',
  "God's Pearls",
  'Fire Knights',
  'Innocent',
  'Forged',
  'Rust Revival Co.',
]
for (const spec of [
  ...MOBILE.map((r) => ({ route: r, w: 390, h: 844 })),
  { route: '#/display', w: 1920, h: 1080 },
  // Fully revealed, or the finale's three nameplates are behind their scrims
  // and the measurement is of a screen nobody will ever look at.
  { route: '#/finale?reveal=all', w: 1920, h: 1080 },
]) {
  await page.setViewportSize({ width: spec.w, height: spec.h })
  await goto(spec.route)
  const found = await page.evaluate((names) => {
    const upper = names.map((n) => n.toUpperCase())
    const out = []
    let seen = 0
    for (const el of document.querySelectorAll('body *')) {
      if (el.children.length) continue // leaf text only
      const text = (el.textContent ?? '').trim()
      if (!text || !upper.includes(text.toUpperCase())) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      seen++
      // Clipped inside its own box, or hanging off the side of the screen.
      if (el.scrollWidth > el.clientWidth + 1) out.push(`${text} clipped by ${el.scrollWidth - el.clientWidth}px`)
      else if (r.left < -1 || r.right > window.innerWidth + 1) out.push(`${text} off screen`)
    }
    return { bad: out, seen }
  }, TEAM_NAMES)
  // The count keeps this honest: a selector that stopped matching anything
  // would otherwise pass every route silently.
  check(
    `${spec.route} no team name clipped or off screen (${found.seen} measured)`,
    found.bad.length,
    0,
  )
  if (found.bad.length) console.log('   ', found.bad)
  if (spec.route !== '#/menu') check(`${spec.route} renders team names at all`, found.seen > 0, true)
}
await page.setViewportSize({ width: 390, height: 844 })

/*
 * 9. A golden key cannot be given without a reason. The key decides the camp —
 * every other category is capped — so the one award with no ceiling has to
 * carry why on the record. The confirm's button stays inert until the field
 * holds something that is not whitespace.
 */
await goto('#/team/rustco')
await page.locator('button[aria-label*="Award a golden key" i]').click()
await page.waitForTimeout(250)
const reason = page.locator('input[aria-label="Reason"]')
check('the key confirm asks for a reason', await reason.count(), 1)
const awardBtn = page.locator('button', { hasText: 'Award key' })
check('…and refuses an empty one', await awardBtn.isDisabled(), true)
await reason.fill('   ')
check('…and refuses whitespace', await awardBtn.isDisabled(), true)
await reason.fill('Stayed behind to clear the field')
check('…and arms once a reason is typed', await awardBtn.isDisabled(), false)

/*
 * 10. The finale's ARMED state gives nothing away.
 *
 * `?reveal=all` above measures the screen at the end of the ceremony. This
 * measures it at the start, which is the state with something to lose: the
 * whole point of stage 0 is that the camp cannot yet tell who won.
 *
 * The key rails are the reason this exists. They hang ABOVE the concealment
 * scrim, so anything on one is legible while the screen is still armed — and
 * the camp is decided on keys, so three keys over the centre column beside one
 * over each flank names the winner before a word is said. A team holding none
 * got no rail at all, which named it just as loudly. The assertion is
 * therefore two-sided: three rails, always, and nothing hanging from any of
 * them until its column is revealed.
 */
await page.setViewportSize({ width: 1920, height: 1080 })
await goto('#/finale')
const armed = await page.evaluate((names) => {
  // Visible to the audience: painted, and not inside anything faded out.
  const visible = (el) => {
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) return false
    for (let n = el; n instanceof Element; n = n.parentElement) {
      const cs = getComputedStyle(n)
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) {
        return false
      }
    }
    return true
  }
  const upper = names.map((n) => n.toUpperCase())
  const out = { names: [], scores: [], plus: [] }
  for (const el of document.querySelectorAll('body *')) {
    if (el.children.length) continue // leaf text only
    const text = (el.textContent ?? '').trim()
    if (!text || !visible(el)) continue
    if (upper.includes(text.toUpperCase())) out.names.push(text)
    if (/^\d+\.\d$/.test(text)) out.scores.push(text) // a score, as formatDeci prints one
    if (/^\+\s*\d+$/.test(text)) out.plus.push(text) // the key rail's overflow counter
  }
  const shown = (sel) => [...document.querySelectorAll(sel)].filter(visible)
  out.rails = shown('[data-key-rail]').length
  out.keys = shown('[data-key-glyph]').length
  out.crests = shown('[data-team-crest]').length
  return out
}, TEAM_NAMES)
check(`#/finale armed: no team name shown (${armed.names.join(', ') || 'none'})`, armed.names.length, 0)
check(`#/finale armed: no score shown (${armed.scores.join(', ') || 'none'})`, armed.scores.length, 0)
check(`#/finale armed: no key glyph shown (${armed.keys})`, armed.keys, 0)
check(`#/finale armed: no key overflow counter (${armed.plus.join(', ') || 'none'})`, armed.plus.length, 0)
check(`#/finale armed: no crest struck (${armed.crests})`, armed.crests, 0)
// …and the hardware IS there: one bare rail per column, so a team that holds
// no keys is not the only column missing one.
check(`#/finale armed: three bare key rails (${armed.rails})`, armed.rails, 3)
const railKeys = await page.evaluate(() =>
  [...document.querySelectorAll('[data-key-rail]')].map((el) => el.dataset.keyRail),
)
check(`#/finale armed: every rail empty (${railKeys.join(',')})`, railKeys.every((k) => k === '0'), true)

/*
 * Revealed, the same rails carry the keys the standings say each team holds.
 *
 * Note the trip through another route: `#/finale` to `#/finale?reveal=all` is
 * a same-document hash change, so the screen would still be sitting at the
 * stage the last navigation left it on.
 */
await goto('#/display')
await goto('#/finale?reveal=all')
const revealed = await page.evaluate(() => ({
  rails: document.querySelectorAll('[data-key-rail]').length,
  keys: document.querySelectorAll('[data-key-glyph]').length,
  crests: document.querySelectorAll('[data-team-crest]').length,
}))
check(`#/finale revealed: still three rails (${revealed.rails})`, revealed.rails, 3)
check(`#/finale revealed: keys hang (${revealed.keys})`, revealed.keys > 0, true)
check(`#/finale revealed: three crests struck (${revealed.crests})`, revealed.crests, 3)

/*
 * 11. Engraved nameplates carry the FULL team name, and it fits.
 *
 * The name-clip sweep above walks leaf text, so on a two-line plate it only
 * ever sees one line at a time — PINK JUNKYARD and WARRIORS are separate
 * elements, and only the second is a name it recognises. That let a plate
 * "pass" while holding half a name, and it could not tell a nickname from the
 * real thing at all. So read the lines back off each plate, rejoin them, and
 * measure every line's painted box (squeeze included) against the brass.
 */
for (const spec of [
  { route: '#/display', w: 1920, h: 1080, expect: 8 },
  { route: '#/finale?reveal=all', w: 1920, h: 1080, expect: 3 },
]) {
  await page.setViewportSize({ width: spec.w, height: spec.h })
  await goto('#/standings') // force a remount; see the note above
  await goto(spec.route)
  const plates = await page.evaluate(() =>
    [...document.querySelectorAll('[data-nameplate]')].map((plate) => {
      const pr = plate.getBoundingClientRect()
      const lines = [...plate.querySelectorAll('[data-nameplate-line]')]
      return {
        name: lines.map((l) => l.textContent.trim()).join(' ').trim(),
        overflow: lines.some((l) => {
          const r = l.getBoundingClientRect()
          return (
            r.left < pr.left - 1 ||
            r.right > pr.right + 1 ||
            r.top < pr.top - 1 ||
            r.bottom > pr.bottom + 1
          )
        }),
      }
    }),
  )
  const FULL = BOARD_NAMES.map((n) => n.toUpperCase())
  const unknown = plates.map((p) => p.name).filter((n) => !FULL.includes(n))
  check(`${spec.route} nameplate count (${plates.length})`, plates.length, spec.expect)
  check(
    `${spec.route} nameplates carry full team names${unknown.length ? ` (${unknown.join(' | ')})` : ''}`,
    unknown.length,
    0,
  )
  check(
    `${spec.route} no nameplate line overruns its brass`,
    plates.filter((p) => p.overflow).map((p) => p.name).join(' | '),
    '',
  )
}
await page.setViewportSize({ width: 390, height: 844 })

await browser.close()
if (failures > 0) {
  console.error(`\n${failures} definition-of-done check(s) failed`)
  process.exit(1)
}
console.log('\nAll definition-of-done checks passed')
