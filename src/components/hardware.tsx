import { Plate, Screw, BrassRail, KeyGlyph } from './chrome'
import { ArcBolt } from '../fx/Arc'

/**
 * Big-screen hardware: the parts that only make sense at projector scale.
 *
 * `/display` and `/finale` are the same class of machine — a panel bolted to a
 * wall, carrying columns that stand on brass footings, key rails overhead and
 * a contact rig around whichever column is winning. They share this file so
 * the two screens cannot drift apart materially; the layout constants stay in
 * the screens, because that is the only thing that actually differs.
 *
 * Everything here obeys the one light direction: top left.
 */

/** The fixed design canvas both display-class screens are laid out on. */
export const CANVAS_W = 1920
export const CANVAS_H = 1080

/** Ambient shading laid over a Plate's face to seat it at the reference tone. */
export function shade(from: number, to: number) {
  return (
    <div
      aria-hidden
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        background: `linear-gradient(180deg, rgba(17,13,10,${from}) 0%, rgba(17,13,10,${to}) 100%)`,
      }}
    />
  )
}

/*
 * Oxide speckle, not an overall wash: thresholded noise so it breaks into
 * grains rather than tinting the face, masked to the bottom lip of whatever
 * plate it is dropped into. Crevices and lower edges only.
 */
const OXIDE_GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='320' height='120'%3E%3Cfilter id='r'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.55' numOctaves='3' seed='11' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0.60 0 0 0 0 0.28 0 0 0 0 0.11 0 0 0 0.95 -0.54'/%3E%3C/filter%3E%3Crect width='320' height='120' filter='url(%23r)'/%3E%3C/svg%3E\")"

/** Rust creeping up from a plate's lower edge. `band` is its reach in px. */
export function oxide(band = 26, strength = 1) {
  return (
    <div
      aria-hidden
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: band,
        pointerEvents: 'none',
        opacity: strength,
        backgroundImage:
          OXIDE_GRAIN +
          ',radial-gradient(58% 120% at 14% 100%, rgba(148,72,30,0.5) 0%, transparent 72%)' +
          ',radial-gradient(40% 120% at 47% 100%, rgba(126,58,24,0.4) 0%, transparent 70%)' +
          ',radial-gradient(50% 120% at 82% 100%, rgba(140,66,28,0.46) 0%, transparent 74%)',
        backgroundSize: '320px 120px, auto, auto, auto',
        maskImage: 'linear-gradient(0deg, #000 0%, rgba(0,0,0,0.55) 45%, transparent 100%)',
      }}
    />
  )
}

/** A rectangular brass contact-post bracket with two screws. */
export function Bracket({ cx, top, w, h }: { cx: number; top: number; w: number; h: number }) {
  return (
    <Plate
      chamfer={3}
      rust
      style={{ position: 'absolute', left: cx - w / 2, top, width: w, height: h }}
    >
      <div
        aria-hidden
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background:
            'linear-gradient(160deg, rgba(255,238,211,0.3) 0%, transparent 34%),' +
            'linear-gradient(180deg, rgba(224,180,104,0.38) 0%, rgba(96,68,32,0.5) 100%),' +
            'linear-gradient(180deg, rgba(17,13,10,0.14) 0%, rgba(17,13,10,0.34) 100%)',
        }}
      />
      <div style={{ position: 'absolute', left: w / 2 - 5.5, top: 9, width: 11, height: 11 }}>
        <Screw slot={31} />
      </div>
      <div style={{ position: 'absolute', left: w / 2 - 5.5, top: h - 20, width: 11, height: 11 }}>
        <Screw slot={-18} />
      </div>
      {oxide(Math.min(14, Math.round(h * 0.3)), 0.6)}
    </Plate>
  )
}

/**
 * One side of the contact rig, exactly as the reference stacks it:
 *
 *   · a vertical brass mounting rail hard against the column's own edge;
 *   · a two-screw contact bracket at the TOP of that rail and another at the
 *     BOTTOM — the arc's two endpoints, painted over the bolt's ends so the
 *     filament goes behind the brass, with no separate cap on top;
 *   · a heavier stand-off bracket further out, high and low, with the dark
 *     rubber cable looping between the lower pair down to the footing;
 *   · the bolt running the rail's full height between the two contact posts.
 *
 * The rail stays hard against the column's side. Run it out into the corridor
 * and the two bolts read as a pair of separate lightning columns rather than as
 * current running up the winning column, which is the whole point of the rig.
 */
export function ContactRig({
  cx,
  dir,
  topY,
  botY,
  seed,
  /** Draw the bolt. False leaves the hardware standing (reduced motion). */
  arcs = true,
  /** One-shot discharge: bump to a new non-zero value to strike. */
  burst = 0,
  /** 0..1 on the bolt and its spill, for a rig that is powering up. */
  intensity = 1,
}: {
  cx: number
  dir: 1 | -1
  topY: number
  botY: number
  seed: number
  arcs?: boolean
  burst?: number
  intensity?: number
}) {
  // the rail runs between the two contact brackets and dies into them; a stub
  // poking past the lower one read as a dangling offcut against the wall
  const railTop = topY - 28
  const railBottom = botY + 20
  const standHi = topY + 108
  const standLo = botY + 36
  /*
   * The bolt's interior vertices, in the arc svg's own coordinates: four
   * unequal runs between the two posts, drifting out away from the column
   * and back. Unequal on purpose — the generator spaces its own vertices
   * evenly within whatever span it is handed, so equal pieces would rebuild
   * the same metronome the chain exists to break.
   */
  const run = botY - topY
  const knees = [
    /*
     * Chaos stays near 1 now that the knees carry the excursion. The
     * generator's vertex spacing is fixed at ~9px, so amplitude above about
     * 10 turns the run into a scribble rather than a discharge — the
     * reference's kinks are roughly as tall as they are long.
     */
    { t0: 0, t1: 0.3, ox0: 0, ox1: 16, chaos: 1.05 },
    { t0: 0.3, t1: 0.48, ox0: 16, ox1: -13, chaos: 0.85 },
    { t0: 0.48, t1: 0.77, ox0: -13, ox1: 9, chaos: 1 },
    { t0: 0.77, t1: 1, ox0: 9, ox1: 0, chaos: 0.9 },
  ].map(({ t0, t1, ox0, ox1, chaos }) => ({
    x1: 60 + (t0 === 0 ? 0 : dir * ox0),
    y1: 20 + run * t0,
    x2: t1 === 1 ? 66 : 60 + dir * ox1,
    y2: 20 + run * t1,
    chaos,
  }))

  return (
    <div style={{ position: 'absolute', left: 0, top: 0 }} aria-hidden>
      {/* vertical brass mounting rail */}
      <div
        className="brass-band grain"
        style={{
          position: 'absolute',
          left: cx - 7,
          top: railTop,
          width: 14,
          height: railBottom - railTop,
          borderRadius: 3,
          boxShadow:
            'inset 1px 0 0 rgba(255,244,214,0.55), inset -1px 0 0 rgba(40,26,12,0.7), 0 3px 6px rgba(0,0,0,0.6)',
        }}
      />

      {/*
       * Dark rubber cable looping out and down between the stand-offs, painted
       * FIRST so both ends tuck under the brackets it is bolted between — the
       * reference's loops disappear into the hardware, they don't lie on its
       * face.
       */}
      <svg
        style={{ position: 'absolute', left: 0, top: 0, width: CANVAS_W, height: CANVAS_H, overflow: 'visible' }}
      >
        {[
          { stroke: '#120c09', width: 13, dx: 0 },
          { stroke: 'rgba(146,124,104,0.5)', width: 2.6, dx: -1.5 },
        ].map(({ stroke, width, dx }) => (
          <path
            key={stroke}
            d={
              `M ${cx + dir * 44 + dx} ${standHi + 108 + dx}` +
              ` C ${cx + dir * 74 + dx} ${standHi + 152}, ${cx + dir * 72 + dx} ${standLo - 16},` +
              ` ${cx + dir * 44 + dx} ${standLo + 10 + dx}`
            }
            fill="none"
            stroke={stroke}
            strokeWidth={width}
            strokeLinecap="round"
          />
        ))}
      </svg>

      {/* the two stand-off brackets the cable is bolted between */}
      <Bracket cx={cx + dir * 44} top={standHi} w={46} h={118} />
      <Bracket cx={cx + dir * 44} top={standLo} w={46} h={46} />

      {/*
       * The bolt's light landing on the metal it crosses. Wide and soft: the
       * reference's bloom is still measurable 25px out from a 4px core, so most
       * of the arc's footprint is spill, not stroke.
       */}
      {arcs && (
        <div
          style={{
            position: 'absolute',
            left: cx - 104,
            top: topY - 56,
            width: 208,
            height: botY - topY + 112,
            pointerEvents: 'none',
            opacity: intensity,
            background:
              'radial-gradient(30% 50% at 50% 50%, rgba(47,217,208,0.30) 0%, rgba(47,217,208,0.13) 44%, rgba(47,217,208,0.05) 68%, transparent 88%)',
          }}
        />
      )}

      {/* the arc itself, terminating on the two visible brass posts */}
      {arcs && (
        <svg
          style={{
            position: 'absolute',
            left: cx - 60,
            top: topY - 20,
            width: 120,
            height: botY - topY + 40,
            overflow: 'visible',
          }}
        >
          {/*
           * Thin cyan filament, not a fat neon ribbon: the reference core is
           * ~4px of #98f9f8 sitting inside a broad ramp. weight scales every
           * stroke together, so the width comes down and the surrounding spill
           * (above) carries the bloom instead.
           *
           * Run in four unequal pieces through the knees above rather than as
           * one long bolt. The generator lays a fixed number of evenly spaced
           * vertices between its two endpoints and tapers the jitter to zero at
           * each of them, so a single call over this distance came out a
           * metronome. Chained, the trunk drifts laterally across its run and
           * the amplitude swells and pinches — which is what the reference bolt
           * does between the same two posts. The joints are interior vertices
           * of one conductor; the arc still terminates on the two brass posts
           * and nothing else.
           */}
          {knees.map((k, i) => (
            <ArcBolt
              key={i}
              x1={k.x1}
              y1={k.y1}
              x2={k.x2}
              y2={k.y2}
              seed={seed + i * 313}
              intensity={intensity}
              chaos={k.chaos}
              weight={1.2}
              strands={i === 0 || i === 2 ? 2 : 1}
              burst={burst}
              coreColor="#a6fcf7"
            />
          ))}
        </svg>
      )}

      {/*
       * The two contact brackets the bolt terminates on, painted OVER the arc's
       * ends: the filament strikes the bracket's own edge and goes behind the
       * brass — the same read the ceremony's handle posts make. No dome on top:
       * the bracket IS the post; a bead on its face reads as a push-pin and
       * covers the screws.
       */}
      <Bracket cx={cx} top={topY - 20} w={34} h={46} />
      <Bracket cx={cx} top={botY - 26} w={34} h={46} />
    </div>
  )
}

/* ---- Nameplates --------------------------------------------------------- */

/*
 * Oswald semibold uppercase advance widths, in em, measured off the rendered
 * face rather than estimated — a flat per-character guess over-squeezed
 * REVIVAL CO. by 15% because I and . are a third the width of M and W.
 */
const ADVANCE: Record<string, number> = {
  A: 0.538, B: 0.574, C: 0.553, D: 0.573, E: 0.438, F: 0.425, G: 0.572,
  H: 0.6, I: 0.29, J: 0.339, K: 0.552, L: 0.433, M: 0.695, N: 0.554,
  O: 0.576, P: 0.552, Q: 0.576, R: 0.583, S: 0.492, T: 0.438, U: 0.578,
  V: 0.522, W: 0.704, X: 0.508, Y: 0.49, Z: 0.43, ' ': 0.25, "'": 0.161,
  '.': 0.232, '-': 0.32,
}
const NAMEPLATE_TRACKING = 0.03 // em, matches the rendered letterSpacing

/** Rendered width of one nameplate line, in px, at `type`. */
export function lineWidth(line: string, type: number): number {
  let em = 0
  for (const ch of line) em += (ADVANCE[ch] ?? 0.55) + NAMEPLATE_TRACKING
  return em * type
}

/**
 * A name over two lines, split where the LONGER line comes out shortest.
 * Splitting before the last word instead put RUST REVIVAL over CO. — a line
 * wider than the plate can hold beside a line that wastes two thirds of it.
 */
export function nameLines(name: string): string[] {
  const words = name.toUpperCase().split(' ')
  if (words.length === 1) return words
  let best: string[] = []
  let bestMax = Infinity
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')]
    const max = Math.max(lineWidth(pair[0], 1), lineWidth(pair[1], 1))
    if (max < bestMax) {
      bestMax = max
      best = pair
    }
  }
  return best
}

/**
 * Engraved brass nameplate bolted to a column. The name has to survive being
 * read from the back of a hall, so the brass face is lit up to its bright band
 * rather than left on the body gradient — dark type on mid-brass is what made
 * the short names vanish — and the cut is deep: near-black letter, hard cream
 * highlight along the bottom lip.
 *
 * A line that still overruns gets a hair of scaleX rather than a smaller font:
 * that keeps cap height and stroke weight identical across every plate.
 */
export function Nameplate({
  lines,
  width,
  height,
  type,
  screwSize = 10,
  style,
}: {
  lines: string[]
  width: number
  height: number
  type: number
  screwSize?: number
  style?: React.CSSProperties
}) {
  const avail = width - 36 // 3px of brass either side of the screws
  const squeeze = Math.min(1, avail / Math.max(...lines.map((l) => lineWidth(l, type))))
  return (
    /* `data-nameplate*` is how the gates read a wrapped name back off a plate
       and measure it against the brass it is cut into (scripts/check-dod.mjs) */
    <div data-nameplate="" style={{ position: 'absolute', width, height, ...style }}>
      <div
        className="brass-band grain"
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: 3,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow:
            'inset 0 1px 0 rgba(255,248,226,0.75), inset 1px 0 0 rgba(255,244,214,0.4),' +
            'inset 0 -2px 0 rgba(40,26,12,0.75), 0 4px 7px rgba(0,0,0,0.6)',
        }}
      >
        {/* lift the face onto the lit part of the brass so the cut reads */}
        <div
          aria-hidden
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 3,
            pointerEvents: 'none',
            background:
              'linear-gradient(178deg, rgba(255,238,205,0.52) 0%, rgba(255,230,186,0.36) 46%,' +
              'rgba(236,200,142,0.34) 78%, rgba(202,164,106,0.30) 100%)',
          }}
        />
        {/*
         * Wrapped rather than positioned by class: the nameplate face is a flex
         * column, so an absolutely-positioned screw with no offsets falls to
         * its static position — the centre of the stack, on top of the name.
         * The wrapper gives it a containing block at the edge.
         */}
        <div
          style={{
            position: 'absolute',
            left: 5,
            top: height / 2 - screwSize / 2,
            width: screwSize,
            height: screwSize,
          }}
        >
          <Screw slot={22} size={screwSize} />
        </div>
        <div
          style={{
            position: 'absolute',
            right: 5,
            top: height / 2 - screwSize / 2,
            width: screwSize,
            height: screwSize,
          }}
        >
          <Screw slot={-51} size={screwSize} />
        </div>
        {lines.map((l) => (
          <span
            key={l}
            data-nameplate-line=""
            className="font-display font-semibold uppercase"
            style={{
              position: 'relative',
              display: 'inline-block',
              fontSize: type,
              lineHeight: 1.12,
              letterSpacing: '0.03em',
              whiteSpace: 'nowrap',
              transform: squeeze < 1 ? `scaleX(${squeeze.toFixed(3)})` : undefined,
              color: '#221606',
              textShadow: '0 1.5px 0 rgba(255,247,222,0.85)',
            }}
          >
            {l}
          </span>
        ))}
      </div>
    </div>
  )
}

/* ---- Key rails ---------------------------------------------------------- */

/*
 * Key size is set against the reference, not against the rail. In
 * 06-big-screen.jpg a hanging key measures ~73 CSS px from the top of its bow
 * to the tip of its bit, with a bow ~33px across — it is the second-largest
 * object on the wall after the score numerals, because on this screen the camp
 * is decided on keys and the board is read from the back of a hall.
 *
 * KeyGlyph draws 46 viewBox units tall for `size` wide, of which the inked
 * glyph occupies y=2.4..41.2, so the visible run is size * 2.3 * 38.8/46.
 */
const KEY_W = 38
const KEY_INK = KEY_W * 2.3 * (38.8 / 46) // 73px — the reference measurement
/*
 * The drop leaves room for the hook and still lands the key's bit clear of the
 * medallion bezel below.
 */
const DROP = 13

/** Total height a KeyHanger occupies, rail top to key tip. */
export const KEY_HANGER_H = DROP + KEY_INK

/**
 * Keys hang from a short brass rail directly above the column that holds them.
 * The keys are the emitters here: their gold light lands on the rail and the
 * plate below, and nowhere else.
 *
 * `lit` false hangs cold key silhouettes — a rail whose keys have not been
 * revealed yet. Cold keys throw no light and carry no crackle.
 */
export function KeyHanger({
  x,
  w,
  keys,
  top,
  span,
  lit = true,
}: {
  x: number
  w: number
  keys: number
  top: number
  /** Explicit rail extent, when the rail has to reach fixed hardware. */
  span?: { left: number; width: number }
  lit?: boolean
}) {
  const drawn = Math.min(keys, 3)
  const overflow = keys - drawn
  const pitch = 52
  const railLeft = span ? span.left : x - 12
  const railW = span ? span.width : w + 24
  return (
    <div
      style={{ position: 'absolute', left: railLeft, top, width: railW, height: 108 }}
      aria-hidden
      /* the finale's armed-state gate counts rails and keys separately */
      data-key-rail={drawn}
    >
      <BrassRail height={13} style={{ width: railW }}>
        {/*
         * The reference's rail is a turned rod, not a flat strip: a hard
         * specular line along the upper quarter, the underside falling to
         * shadow. Same key light as everything else, top left.
         */}
        <div
          aria-hidden
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 3,
            pointerEvents: 'none',
            background:
              'linear-gradient(180deg, rgba(255,248,226,0.5) 0%, rgba(255,240,208,0.14) 24%,' +
              'rgba(0,0,0,0) 50%, rgba(34,20,8,0.34) 82%, rgba(24,14,6,0.5) 100%)',
          }}
        />
        {/* the two collars the rod is bolted through at each end */}
        {([0, 1] as const).map((end) => (
          <div
            key={end}
            className="brass-band"
            aria-hidden
            style={{
              position: 'absolute',
              left: end === 0 ? 17 : undefined,
              right: end === 1 ? 17 : undefined,
              top: -4,
              width: 12,
              height: 21,
              borderRadius: 2,
              boxShadow:
                'inset 0 1px 0 rgba(255,248,226,0.85), inset 1px 0 0 rgba(255,242,212,0.4),' +
                'inset -1px -1px 0 rgba(38,24,10,0.75), 0 2px 3px rgba(0,0,0,0.55)',
            }}
          />
        ))}
      </BrassRail>
      {/* the keys' light pooling on the rail */}
      {lit && drawn > 0 && (
        <div
          style={{
            position: 'absolute',
            left: railW / 2 - 74,
            top: -8,
            width: 148,
            height: 52,
            pointerEvents: 'none',
            background:
              'radial-gradient(50% 60% at 50% 40%, rgba(255,198,61,0.24) 0%, rgba(255,198,61,0.07) 50%, transparent 78%)',
          }}
        />
      )}
      {Array.from({ length: drawn }, (_, i) => {
        const cx = railW / 2 + (i - (drawn - 1) / 2) * pitch
        return (
          <div key={i}>
            {/* the brass collar the key hangs from — one end of the crackle */}
            <div
              className="brass-band"
              style={{
                position: 'absolute',
                left: cx - 8,
                top: 1,
                width: 16,
                height: 16,
                borderRadius: 2,
                boxShadow:
                  'inset 0 1px 0 rgba(255,248,226,0.7), inset -1px -1px 0 rgba(40,26,12,0.7), 0 2px 3px rgba(0,0,0,0.55)',
              }}
            />
            {/* The brass hook the key's bow is threaded on. */}
            <svg
              viewBox="0 0 16 22"
              style={{
                position: 'absolute',
                left: cx - 11,
                top: 4,
                width: 22,
                height: 30,
                overflow: 'visible',
              }}
            >
              <path
                d="M 8 0 C 8 6, 4 8, 4 12 C 4 16, 8 17, 9 14"
                fill="none"
                stroke="#7a5a24"
                strokeWidth="3.4"
                strokeLinecap="round"
              />
              <path
                d="M 8 0 C 8 6, 4 8, 4 12 C 4 16, 8 17, 9 14"
                fill="none"
                stroke="#e2c186"
                strokeWidth="1.3"
                strokeLinecap="round"
                transform="translate(-0.7,-0.7)"
              />
            </svg>
            {/*
             * The key's own emission landing on the hook, the collar and the
             * rail above it. Static: it is gold on a board read from across a
             * room, and a flickering bolt at that size is noise.
             */}
            {lit && (
              <div
                style={{
                  position: 'absolute',
                  left: cx - 48,
                  top: DROP - 22,
                  width: 96,
                  height: KEY_INK + 48,
                  pointerEvents: 'none',
                  background:
                    'radial-gradient(38% 42% at 50% 44%, rgba(255,244,208,0.34) 0%,' +
                    'rgba(255,198,61,0.22) 34%, rgba(255,198,61,0.07) 62%, transparent 84%)',
                }}
              />
            )}
            <div style={{ position: 'absolute', left: cx - KEY_W / 2, top: DROP }}>
              <KeyGlyph hanging lit={lit} size={KEY_W} />
            </div>
            {/*
             * The key crackles gold, as the concept art shows. This is the one
             * carve-out CLAUDE.md grants outside the ceremony, and it holds to
             * all three of its conditions: each bolt terminates on two visible
             * brass parts — the rail collar above (x cx±8, y 1..17) and the
             * key's own collar bar below (x cx±8, y 70..76) — it stays inside
             * the key's own bloom, and it touches no meter, column or score.
             * Gold appears nowhere else on a display-class screen.
             */}
            {lit && (
              <svg
                aria-hidden
                style={{
                  position: 'absolute',
                  left: cx - 46,
                  top: 0,
                  width: 92,
                  height: DROP + KEY_INK + 16,
                  overflow: 'visible',
                }}
              >
                {/*
                 * Three unequal segments a side, kneeing out around the bow and
                 * back down to the key's collar bar. The knees are deliberately
                 * different left from right and unevenly spaced down the drop:
                 * two mirrored runs of near-equal length draw a clean lozenge
                 * around the key, which reads as an ornament, not as current.
                 *
                 * The joints are interior vertices of one conductor; the
                 * endpoints are still only the two brass parts.
                 */}
                {(
                  [
                    { side: -1, xs: [39, 25, 35, 38], ys: [12, 30, 47, 73] },
                    { side: 1, xs: [53, 68, 58, 54], ys: [10, 38, 60, 73] },
                  ] as const
                ).map(({ side, xs, ys }) => (
                  <g key={side}>
                    {[0, 1, 2].map((s) => (
                      <ArcBolt
                        key={s}
                        x1={xs[s]}
                        y1={ys[s]}
                        x2={xs[s + 1]}
                        y2={ys[s + 1]}
                        seed={i * 31 + side * 7 + s * 313}
                        intensity={0.9}
                        chaos={1.3}
                        weight={0.28}
                        color="var(--color-key)"
                        coreColor="var(--color-key-hot)"
                      />
                    ))}
                  </g>
                ))}
              </svg>
            )}
          </div>
        )
      })}
      {overflow > 0 && (
        <div
          className="numeral"
          style={{
            position: 'absolute',
            left: railW / 2 + ((drawn - 1) / 2) * pitch + KEY_W / 2 + 10,
            top: DROP + KEY_INK / 2 - 22,
            fontSize: 40,
            color: lit ? 'var(--color-key)' : 'var(--color-text-dim)',
            fontVariantNumeric: 'tabular-nums',
            textShadow: lit ? '0 0 10px rgba(255,198,61,0.5)' : undefined,
          }}
        >
          +{overflow}
        </div>
      )}
    </div>
  )
}
