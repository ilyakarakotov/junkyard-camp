import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import TeamCrest from '../components/TeamCrest'
import { Lamp, Plate, Well } from '../components/chrome'
import {
  ContactRig,
  KeyHanger,
  Nameplate,
  nameLines,
  oxide,
  shade,
} from '../components/hardware'
import { ArcBolt, ContactPost, usePrefersReducedMotion } from '../fx/Arc'
import { standings } from '../data/derive'
import {
  FINAL_STAGE,
  clampStage,
  countUpDeci,
  isRevealed,
  meterFill,
  podium,
  rankNumeral,
  rankTitle,
  revealStage,
} from '../data/finale'
import { formatDeci } from '../data/scoring'
import { useStore } from '../data/store'
import type { Standing, Team } from '../data/types'

/**
 * The finale (`/finale`): the closing ceremony's projector screen.
 *
 * A podium monument — second place left, the CHAMPION centre on a tall brass
 * pedestal, third place right — and nothing else. The other five teams are not
 * dimmed or collapsed, they are **absent**: this screen is run once, in front
 * of the whole camp, and a losing team's name in the corner of the champion's
 * photograph is the one thing it must never produce.
 *
 * It is the same machine as `/display` and shares its hardware
 * (`components/hardware.tsx`): the same plates, brackets, key rails, engraved
 * nameplates and segmented meters, one key light from the top left.
 *
 * The reveal is **operator-driven**, not timed. Click, tap, Space or
 * ArrowRight advances; ArrowLeft steps back, because the one time this screen
 * runs, somebody is going to press it twice by accident:
 *
 *   0 armed      · three dark columns, the champion's pedestal posts idling
 *   1 third      · the right column powers up
 *   2 second     · the left column powers up
 *   3 CHAMPION   · full discharge on the centre column, and it stays lit
 *
 * `?reveal=all` opens fully revealed with every flight skipped — that is what
 * scripts/check-material.mjs measures, since stage 0 is deliberately dark and
 * a mid-flight capture is not reproducible. `?stage=N` opens at one particular
 * step with the flights intact, for rehearsing a single beat.
 *
 * Totals come from `standings()`, the same derivation `/standings` and
 * `/display` print. This screen never re-adds anything.
 */

const W = 1920
const H = 1080
const PANEL_INSET = 22

/* ---- header ------------------------------------------------------------- */

const HDR_TOP = 40
const HDR_H = 132
const HDR_W = 700
const HDR_L_X = 48
const HDR_R_X = W - 48 - HDR_W // 1172

/* ---- the podium --------------------------------------------------------- */

/*
 * Three columns, laid out 2 · 1 · 3 and symmetric about 960. The champion is
 * wider, taller, higher off the ground and stands on the deepest pedestal:
 * every one of those is a separate cue, and a monument needs all of them.
 */
const CHAMP_W = 360
const SIDE_W = 340
const CHAMP_X = 780
const SECOND_X = 210
const THIRD_X = 1370

const CHAMP_TOP = 250
const SECOND_TOP = 372
const THIRD_TOP = 420
const CHAMP_BOTTOM = 852
const SECOND_BOTTOM = 892
const THIRD_BOTTOM = 918

/* Pedestals stand on the banner's top edge and share one base line. */
const BASE_Y = 992
const CHAMP_PED_TOP = 840
const SECOND_PED_TOP = 870
const THIRD_PED_TOP = 890
const CHAMP_PED_OVERHANG = 28
const SIDE_PED_OVERHANG = 20

const BANNER_TOP = 986
const BANNER_H = 64

/*
 * One pitch for all three meters. The channels are different heights — that is
 * the podium — so the slot COUNT differs and the pitch does not: three
 * different slot sizes on one screen reads as three different instruments.
 */
const PITCH = 16
const SLOT_H = PITCH - 6

/**
 * Each column's own instruments, measured from its top edge. `chInset` is the
 * margin between the channel and the column's edges — wider on the champion,
 * so its meter still reads as a channel CUT INTO a plate rather than as a
 * coloured panel with a brass border.
 *
 * `npH`/`npType` carry TWO lines, because the ceremony crowns a team by its
 * full name — PINK JUNKYARD WARRIORS, not WARRIORS. The nickname is what the
 * 390px board falls back to; a projector that fits the whole name (as
 * `/display` already does through `nameLines`) has no business shortening it
 * at the one moment the name is the point. The type is sized so two lines
 * clear the plate and the plate still stops short of the score below it.
 */
const CHAMP_LAYOUT = { np: 70, npH: 68, npType: 28, score: 142, scoreSize: 140, ch: 300, crest: 168, chInset: 42 }
const SIDE_LAYOUT = { np: 56, npH: 62, npType: 25, score: 122, scoreSize: 108, ch: 246, crest: 136, chInset: 54 }

/** How far the recessed bay each column stands in reaches past its plate. */
const BAY = 42

interface Slot {
  place: 1 | 2 | 3
  x: number
  w: number
  top: number
  bottom: number
  pedTop: number
  pedOverhang: number
  layout: typeof CHAMP_LAYOUT
}

/*
 * The slots carry GEOMETRY only. What each one is called is engraved from the
 * rank `standings()` computed for the row standing in it — see `rankTitle`.
 */
const SLOTS: Slot[] = [
  {
    place: 2,
    x: SECOND_X,
    w: SIDE_W,
    top: SECOND_TOP,
    bottom: SECOND_BOTTOM,
    pedTop: SECOND_PED_TOP,
    pedOverhang: SIDE_PED_OVERHANG,
    layout: SIDE_LAYOUT,
  },
  {
    place: 1,
    x: CHAMP_X,
    w: CHAMP_W,
    top: CHAMP_TOP,
    bottom: CHAMP_BOTTOM,
    pedTop: CHAMP_PED_TOP,
    pedOverhang: CHAMP_PED_OVERHANG,
    layout: CHAMP_LAYOUT,
  },
  {
    place: 3,
    x: THIRD_X,
    w: SIDE_W,
    top: THIRD_TOP,
    bottom: THIRD_BOTTOM,
    pedTop: THIRD_PED_TOP,
    pedOverhang: SIDE_PED_OVERHANG,
    layout: SIDE_LAYOUT,
  },
]

/**
 * A score counting up in whole tenths. `instant` covers both reduced motion
 * and the audit query — in either case the numerals arrive at their final
 * value with no flight at all.
 */
function useCountUp(target: number, active: boolean, instant: boolean, duration = 900): number {
  const [deci, setDeci] = useState(active ? target : 0)
  useEffect(() => {
    if (!active) {
      setDeci(0)
      return
    }
    if (instant) {
      setDeci(target)
      return
    }
    const t0 = performance.now()
    let raf = 0
    const step = (t: number) => {
      const dt = t - t0
      setDeci(countUpDeci(target, dt, duration))
      if (dt < duration) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, active, instant, duration])
  return deci
}

export default function Finale() {
  const { teams, days, events, ready } = useStore()
  const [params] = useSearchParams()
  const reduced = usePrefersReducedMotion()
  const [scale, setScale] = useState(1)

  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H))
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])

  /*
   * `?reveal=all` is the audit door: the gates screenshot a fully-lit screen
   * because an armed one is meant to be dark, and a dark screen cannot be told
   * apart from a broken one by a material statistic.
   */
  const audit = params.get('reveal') === 'all'
  const requested = params.get('stage')
  const [stage, setStage] = useState(() =>
    audit ? FINAL_STAGE : clampStage(Number(requested ?? 0)),
  )
  /*
   * Reduced motion and the audit door both land on final values immediately:
   * no count-up, no staggered ignition, no rise. Everything else still shows,
   * because the state IS the information (§Motion).
   */
  const instant = reduced || audit

  const step = useCallback((d: number) => setStage((s) => clampStage(s + d)), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Spacebar' || e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault()
        step(1)
      } else if (e.key === 'ArrowLeft' || e.key === 'Backspace') {
        e.preventDefault()
        step(-1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step])

  const rows = useMemo(() => podium(standings(events, days, teams)), [events, days, teams])
  const byId = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams])

  /*
   * The champion's discharge fires once, on arrival at the last stage. Bumping
   * a counter (rather than passing a boolean) means stepping back and forward
   * again strikes it again — which is exactly what a nervous operator will do.
   */
  const [burst, setBurst] = useState(0)
  useEffect(() => {
    if (stage === FINAL_STAGE && !instant) setBurst((b) => b + 1)
  }, [stage, instant])

  if (!ready) return <div className="min-h-dvh" style={{ background: 'var(--color-bg)' }} />

  const finalDay = days.filter((d) => d.scored).at(-1)
  const themeLine = (finalDay?.theme ?? '').split('—').map((s) => s.trim()).slice(-1)[0] ?? ''
  const champion = rows[0]
  const revealedCount = Math.min(stage, rows.length)

  /*
   * What the operator is told to press for next, named the same way the
   * pedestal it is about to light will be engraved — so a tied podium does not
   * promise a second place that the standings say nobody holds.
   */
  const nextUp = rows.find((_, i) => revealStage(i + 1) === stage + 1)
  const hint =
    stage >= FINAL_STAGE || !nextUp
      ? 'Reveal complete'
      : `Press to reveal · ${rankTitle(nextUp.rank)}`

  return (
    <div
      className="flex items-center justify-center overflow-hidden"
      style={{ position: 'fixed', inset: 0, background: 'var(--color-bg)' }}
      onClick={() => step(1)}
      role="presentation"
    >
      <div
        style={{
          width: W,
          height: H,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          position: 'relative',
          flexShrink: 0,
          // the wall, which shows only as a band at the extreme edges
          background:
            'radial-gradient(120% 90% at 50% 22%, transparent 42%, rgba(0,0,0,0.7) 100%),' +
            'radial-gradient(90% 60% at 18% 0%, rgba(150,106,58,0.12) 0%, transparent 55%),' +
            'linear-gradient(180deg, #221a14 0%, #1a140e 55%, #130f0a 100%)',
        }}
      >
        {/* ---- the mounting panel everything is bolted to ---- */}
        <Plate
          chamfer={20}
          screws
          screwInset={20}
          rust
          style={{ position: 'absolute', inset: PANEL_INSET }}
        >
          {shade(0.58, 0.8)}
        </Plate>

        {/* ---- title plates ---- */}
        <TitlePlate x={HDR_L_X} lines={['JUNKYARD REDEMPTION', 'SOL KIDS CAMP']} />
        <TitlePlate
          x={HDR_R_X}
          align="right"
          lines={['FINAL STANDINGS', themeLine.toUpperCase()]}
        />

        {/* ---- the three columns ---- */}
        {SLOTS.map((slot) => {
          const row = rows[slot.place - 1]
          const team = row ? byId.get(row.teamId) : undefined
          if (!row || !team || !champion) return null
          return (
            <PodiumColumn
              key={slot.place}
              slot={slot}
              row={row}
              team={team}
              championDeci={champion.totalDeci}
              revealed={isRevealed(slot.place, stage)}
              instant={instant}
              burst={slot.place === 1 ? burst : 0}
              arcs={!reduced}
            />
          )
        })}

        {/* ---- the podium banner ---- */}
        <Plate
          chamfer={10}
          screws
          screwInset={16}
          rust
          style={{
            position: 'absolute',
            left: 48,
            top: BANNER_TOP,
            width: W - 96,
            height: BANNER_H,
          }}
        >
          {shade(0.34, 0.54)}
          {/* the key light raking the banner, decaying away from its top-left */}
          <div
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              background:
                'radial-gradient(120% 220% at 5% 0%, rgba(255,244,220,0.16) 0%, rgba(255,240,212,0.05) 40%, transparent 68%)',
            }}
          />
          <div
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              boxShadow:
                'inset 0 2px 0 rgba(255,248,228,0.76), inset 2px 0 0 rgba(255,240,212,0.24),' +
                'inset 0 -3px 0 rgba(255,238,208,0.12), inset 0 -7px 9px rgba(0,0,0,0.45)',
            }}
          />
          {oxide(18, 0.5)}
          <div
            className="font-display font-semibold uppercase"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: '50%',
              transform: 'translateY(-50%)',
              textAlign: 'center',
              fontSize: 34,
              letterSpacing: '0.2em',
              color: '#221606',
              textShadow: '0 1.5px 0 rgba(255,247,222,0.8)',
            }}
          >
            Camp Champions · Sol Kids Camp 2026
          </div>

          {/*
           * Eight sockets for the eight teams that ran, three of which this
           * board is allowed to light. No names, no colours, no order: the
           * five that are not here are a count, and nothing else.
           */}
          <div
            aria-hidden
            style={{ position: 'absolute', left: 30, top: BANNER_H / 2 - 9, display: 'flex', gap: 6 }}
          >
            {Array.from({ length: 8 }, (_, i) => (
              <Lamp key={i} on={i < revealedCount} size={18} intensity={0.9} />
            ))}
          </div>

          {/* the operator's readout, cut into the banner's right end */}
          <Well
            radius={3}
            style={{
              position: 'absolute',
              right: 26,
              top: BANNER_H / 2 - 17,
              width: 396,
              height: 34,
            }}
          >
            <div
              className="font-mono uppercase"
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 15,
                letterSpacing: '0.2em',
                color: stage >= FINAL_STAGE ? 'var(--color-lamp-hot)' : 'var(--color-lamp-dim)',
                textShadow:
                  stage >= FINAL_STAGE ? '0 0 10px rgba(237,144,64,0.5)' : undefined,
              }}
            >
              {hint}
            </div>
          </Well>
        </Plate>
      </div>
    </div>
  )
}

/** One of the two mirrored header plates. Same construction as `/display`. */
function TitlePlate({
  x,
  lines,
  align = 'left',
}: {
  x: number
  lines: [string, string]
  align?: 'left' | 'right'
}) {
  return (
    <Plate
      chamfer={16}
      screws
      screwInset={18}
      rust
      style={{ position: 'absolute', left: x, top: HDR_TOP, width: HDR_W, height: HDR_H }}
    >
      {shade(0.12, 0.4)}
      {oxide(24, 0.5)}
      <div
        style={{
          position: 'absolute',
          left: align === 'left' ? 40 : undefined,
          right: align === 'right' ? 40 : undefined,
          top: 22,
          textAlign: align,
        }}
      >
        <div
          className="display-title"
          style={{
            fontSize: 60,
            lineHeight: 1,
            letterSpacing: '0.015em',
            color: 'var(--color-text)',
            textShadow: '0 3px 0 rgba(24,14,6,0.8), 0 6px 12px rgba(0,0,0,0.6)',
          }}
        >
          {lines[0]}
        </div>
        <div
          className="display-title"
          style={{
            marginTop: 14,
            fontSize: 24,
            lineHeight: 1,
            letterSpacing: '0.08em',
            color: 'var(--color-text)',
            textShadow: '0 2px 0 rgba(24,14,6,0.8), 0 4px 8px rgba(0,0,0,0.55)',
          }}
        >
          {lines[1]}
        </div>
      </div>
    </Plate>
  )
}

function PodiumColumn({
  slot,
  row,
  team,
  championDeci,
  revealed,
  instant,
  burst,
  arcs,
}: {
  slot: Slot
  row: Standing
  team: Team
  championDeci: number
  revealed: boolean
  instant: boolean
  burst: number
  arcs: boolean
}) {
  const { place, x, w, top, bottom, pedTop, pedOverhang, layout } = slot
  const isChampion = place === 1
  const color = `var(--color-team-${team.colorToken})`

  const chInset = layout.chInset
  const chTop = top + layout.ch
  /*
   * The channel stops clear of the pedestal, not at the column's own bottom
   * edge: the column stands ON its pedestal and is overlapped by it, so a
   * meter run down to the plate's edge loses its last slots behind brass —
   * which on a scaled meter is the difference between reading full and
   * reading nearly full.
   */
  const chBottom = Math.min(bottom - 18, pedTop - 12)
  const slots = Math.floor((chBottom - chTop) / PITCH)
  const fill = meterFill(row.totalDeci, championDeci, slots)
  const litPct = ((fill.lit + (fill.partial ? 0.5 : 0)) / slots) * 100

  const deci = useCountUp(row.totalDeci, revealed, instant)

  const ease = 'cubic-bezier(0.22, 0.9, 0.3, 1)'
  const fade = (ms: number, delay = 0) =>
    instant ? undefined : `opacity ${ms}ms ${ease} ${delay}ms`

  /* Key rails: the champion's hangs in the gap between the title plates. */
  const railTop = isChampion ? 44 : top - 190
  const railSpan = isChampion
    ? { left: HDR_L_X + HDR_W, width: HDR_R_X - (HDR_L_X + HDR_W) }
    : undefined

  const crestSize = layout.crest
  const crestTop = top - Math.round(crestSize * 0.64)

  return (
    <div style={{ position: 'absolute', left: 0, top: 0 }}>
      {/*
       * ---- the key rail above the column ----
       *
       * The rail is wall hardware and hangs on EVERY column at EVERY stage,
       * bare. The keys are not.
       *
       * The rails sit above the concealment scrim, which starts at the crest,
       * so anything hanging from one is legible while the screen is still
       * armed — and this camp is decided on keys. A rail carrying three keys
       * beside two carrying one all but names the winner before a word is
       * said, and a team with none got no rail at all, which named it just as
       * loudly by its absence. So: identical empty rails until a column is
       * revealed, and its keys arrive lit, with the rest of its reveal. A
       * team that holds none keeps the bare rail it started with.
       */}
      <KeyHanger
        x={x}
        w={w}
        keys={revealed ? row.keys : 0}
        top={railTop}
        span={railSpan}
        lit={revealed}
      />

      {/*
       * Everything that stands ON the pedestal, and rises off it as the
       * champion powers up. Transform only, and only on the centre column —
       * the two flanks are already standing where they will finish, so the
       * movement belongs to the one team it is about.
       *
       * The PEDESTAL itself is deliberately outside this: it is the one part
       * bolted to the floor. Riding the rise, its base crossed the banner's
       * top edge and the banner — painted after it — cut the bottom off the
       * word CHAMPION for the whole of stages 0 to 2, on the one engraving the
       * audience is reading while it waits.
       */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          transform: isChampion && !revealed ? 'translateY(18px)' : undefined,
          transition:
            isChampion && !instant
              ? 'transform 900ms cubic-bezier(0.34, 1.56, 0.64, 1)'
              : undefined,
        }}
      >
        {/*
         * The bay this column stands in: a shallow recess cut into the mounting
         * panel, so the monument has somewhere to stand proud OF. Without it the
         * three columns are stickers on a flat sheet — the panel, the bay, the
         * column and its instruments are the screen's four depth layers.
         */}
        <Well
          radius={10}
          style={{
            position: 'absolute',
            left: x - BAY,
            top: top - 34,
            width: w + BAY * 2,
            height: BASE_Y - (top - 34),
          }}
        >
          <div
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: 10,
              pointerEvents: 'none',
              background:
                'linear-gradient(180deg, rgba(41,30,22,0.9) 0%, rgba(28,20,14,0.86) 46%, rgba(18,12,8,0.9) 100%)',
              boxShadow:
                'inset 0 3px 7px rgba(0,0,0,0.85), inset 2px 0 5px rgba(0,0,0,0.6),' +
                'inset 0 -2px 0 rgba(255,238,208,0.16), inset -2px 0 0 rgba(255,236,204,0.1)',
            }}
          />
        </Well>

        {/* ---- the column body ---- */}
        <Plate
          chamfer={14}
          screws
          screwInset={16}
          rust
          style={{ position: 'absolute', left: x, top, width: w, height: bottom - top }}
        >
          {shade(isChampion ? 0.18 : 0.3, isChampion ? 0.44 : 0.58)}
          {/*
           * The ambient shading would swallow the plate's own chamfer, so the
           * key-light specular is re-struck over it: a crisp warm line along the
           * top and left edges only, one light direction, top left.
           */}
          <div
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              boxShadow:
                'inset 0 2px 0 rgba(255,243,220,0.62), inset 2px 0 0 rgba(255,238,211,0.26),' +
                'inset 0 -2px 3px rgba(0,0,0,0.5), inset -2px 0 3px rgba(0,0,0,0.35)',
            }}
          />
        </Plate>

        {/*
         * Engraved nameplate, bolted to the column's head — and BLANK until this
         * column is revealed. The scrim alone is not enough: an audience reads a
         * name through 90% of anything, and the one thing this screen sells is
         * not knowing yet.
         */}
        <Nameplate
          lines={revealed ? nameLines(team.name) : ['']}
          width={w - 24}
          height={layout.npH}
          type={layout.npType}
          screwSize={12}
          style={{ left: x + 12, top: top + layout.np }}
        />

        {/* ---- the column's instruments ---- */}
        <div style={{ position: 'absolute', left: x, top, width: w, height: bottom - top }}>
          {/* the score arrives with the reveal — an armed column reads nothing */}
          <div
            className="numeral"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: layout.score,
              opacity: revealed ? 1 : 0,
              transition: fade(240),
              textAlign: 'center',
              fontSize: layout.scoreSize,
              lineHeight: 1.05,
              color: 'var(--color-text)',
              fontVariantNumeric: 'tabular-nums',
              textShadow: '0 3px 0 rgba(20,11,4,0.7), 0 6px 12px rgba(0,0,0,0.6)',
            }}
          >
            {/* not "0.0" at zero opacity — an unrevealed score is not in the
                document at all; the opacity only carries its fade in */}
            {revealed ? formatDeci(deci) : ''}
          </div>

          {/*
           * The lit slots are emitters, so they land colour on the metal around
           * them: a wash climbing the plate exactly as far as the fill does.
           */}
          <div
            aria-hidden
            style={{
              position: 'absolute',
              left: -10,
              right: -10,
              top: layout.ch - 18,
              height: chBottom - chTop + 26,
              pointerEvents: 'none',
              opacity: revealed ? 1 : 0,
              transition: fade(700, 260),
              background:
                `radial-gradient(66% ${Math.max(12, litPct + 6)}% at 50% 100%,` +
                ` color-mix(in oklab, ${color} 31%, transparent) 0%,` +
                ` color-mix(in oklab, ${color} 13%, transparent) 52%, transparent 86%)`,
            }}
          />

          {/*
           * Champion only: the channel's own walls are lit tubes, brass-collared
           * at both ends, so the current visibly runs *through* the meter instead
           * of only beside it. This is the strongest read in the concept art.
           */}
          {isChampion &&
            ([-1, 1] as const).map((side) => (
              <div
                key={side}
                aria-hidden
                style={{ opacity: revealed ? 1 : 0, transition: fade(500, 120) }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: side === -1 ? chInset - 10 : undefined,
                    right: side === 1 ? chInset - 10 : undefined,
                    top: layout.ch - 8,
                    width: 6,
                    height: chBottom - chTop + 14,
                    borderRadius: 3,
                    background:
                      'linear-gradient(90deg, rgba(35,150,145,0.85) 0%, #d3fffb 40%,' +
                      '#2fd9d0 74%, rgba(20,104,100,0.9) 100%)',
                    boxShadow:
                      '0 0 5px rgba(47,217,208,0.95), 0 0 16px rgba(47,217,208,0.6),' +
                      '0 0 40px rgba(47,217,208,0.34), 0 0 76px rgba(47,217,208,0.16)',
                  }}
                />
                {[layout.ch - 12, layout.ch + (chBottom - chTop) - 2].map((cy) => (
                  <div
                    key={cy}
                    className="brass-band"
                    style={{
                      position: 'absolute',
                      left: side === -1 ? chInset - 13 : undefined,
                      right: side === 1 ? chInset - 13 : undefined,
                      top: cy,
                      width: 12,
                      height: 11,
                      borderRadius: 2,
                      boxShadow:
                        'inset 0 1px 0 rgba(255,248,226,0.8), inset -1px -1px 0 rgba(40,26,12,0.7),' +
                        '0 1px 2px rgba(0,0,0,0.6)',
                    }}
                  />
                ))}
              </div>
            ))}

          {/* ---- the meter: a recessed channel of discrete slots ---- */}
          <Well
            radius={4}
            style={{
              position: 'absolute',
              left: chInset,
              width: w - chInset * 2,
              top: layout.ch,
              height: chBottom - chTop,
            }}
          >
            {Array.from({ length: slots }, (_, i) => {
              const lit = i < fill.lit
              const half = !lit && i === fill.lit && fill.partial
              return (
                <div key={i}>
                  {/* the empty recess is always cut; the fill lights up inside it */}
                  <div
                    style={{
                      position: 'absolute',
                      left: 4,
                      right: 4,
                      bottom: i * PITCH + 3,
                      height: SLOT_H,
                      borderRadius: 4,
                      background: 'linear-gradient(180deg, #150e0c 0%, #211714 100%)',
                      boxShadow:
                        'inset 0 2px 4px rgba(0,0,0,0.9), inset 0 -1px 0 rgba(122,102,90,0.8),' +
                        'inset -1px 0 0 rgba(96,80,70,0.45)',
                    }}
                  />
                  {(lit || half) && (
                    <div
                      style={{
                        position: 'absolute',
                        left: 4,
                        width: half ? 'calc(50% - 4px)' : 'calc(100% - 8px)',
                        bottom: i * PITCH + 3,
                        height: SLOT_H,
                        borderRadius: 4,
                        opacity: revealed ? 1 : 0,
                        /*
                         * Bottom-up ignition: each slot lights a beat after the
                         * one below it, so the meter fills rather than switching
                         * on. Opacity only — the geometry never moves.
                         */
                        transition: fade(200, 90 + i * 42),
                        background: `linear-gradient(180deg, color-mix(in oklab, ${color} 44%, #fff) 0%, color-mix(in oklab, ${color} 78%, #fff) 24%, ${color} 48%, ${color} 74%, color-mix(in oklab, ${color} 70%, #000) 100%)`,
                        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.7), inset 0 -2px 3px rgba(0,0,0,0.35), 0 0 10px ${color}, 0 0 24px color-mix(in oklab, ${color} 48%, transparent)`,
                      }}
                    />
                  )}
                </div>
              )
            })}
          </Well>
        </div>

        {/*
         * Medallion overhanging the plate's top edge. Before the reveal the
         * bezel is there and the crest is not: an unfilled socket, not a dimmed
         * emblem — half the camp can name a team from its glyph alone.
         */}
        <div style={{ position: 'absolute', left: x + (w - crestSize) / 2, top: crestTop }}>
          {revealed ? (
            <TeamCrest teamId={team.id} size={crestSize} glow={isChampion ? 1 : 0.7} />
          ) : (
            <BlankMedallion size={crestSize} />
          )}
        </div>
      </div>

      {/* ---- the pedestal ---- */}
      <Plate
        chamfer={8}
        screws
        screwInset={16}
        rust
        style={{
          position: 'absolute',
          left: x - pedOverhang,
          top: pedTop,
          width: w + pedOverhang * 2,
          height: BASE_Y - pedTop,
        }}
      >
        {shade(0.26, 0.46)}
        {/* a narrow specular streak raked across brass — key light, top left */}
        <div
          aria-hidden
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background:
              'linear-gradient(118deg, transparent 37%, rgba(255,246,222,0.44) 40.5%, rgba(255,238,208,0.16) 44%, rgba(255,234,200,0.05) 49%, transparent 55%)',
          }}
        />
        <div
          aria-hidden
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            boxShadow: 'inset 0 2px 0 rgba(255,248,226,0.82), inset 0 -2px 3px rgba(0,0,0,0.55)',
          }}
        />
        {/* the meter's light landing on the pedestal's lit top lip */}
        <div
          aria-hidden
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            opacity: revealed ? 1 : 0,
            transition: fade(700, 260),
            background:
              `radial-gradient(46% 42% at 50% -8%, color-mix(in oklab, ${color} 44%, transparent) 0%,` +
              ` color-mix(in oklab, ${color} 16%, transparent) 46%, transparent 80%)`,
          }}
        />
        {oxide(16, 0.5)}
        {/*
         * The rank, cut into the pedestal face — taken from the rank
         * `standings()` computed, not from which slot this column stands in.
         * Two teams level are BOTH `01 · CHAMPION`, exactly as `/standings`
         * prints them, and the rank they consume between them is skipped.
         */}
        <div
          className="numeral"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: isChampion ? 14 : 8,
            textAlign: 'center',
            fontSize: isChampion ? 84 : 46,
            lineHeight: 1,
            color: 'rgba(30,19,5,0.92)',
            fontVariantNumeric: 'tabular-nums',
            textShadow: '0 2px 0 rgba(255,247,222,0.55)',
          }}
        >
          {rankNumeral(row.rank)}
        </div>
        <div
          className="font-mono uppercase"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: isChampion ? 16 : 18,
            textAlign: 'center',
            fontSize: isChampion ? 19 : 14,
            letterSpacing: '0.2em',
            color: 'rgba(30,19,5,0.92)',
            textShadow: '0 1.5px 0 rgba(255,247,222,0.72)',
          }}
        >
          {rankTitle(row.rank)}
        </div>
      </Plate>

      {/*
       * The armed state: the column stands in shadow until it is revealed. A
       * scrim over the metal, not an opacity on it — the plate keeps its bevel
       * and its screws, it simply has no light on it yet.
       *
       * It has to carry a z-index. `.grain > *` lifts a plate's content to 1
       * and `.screw` sits at 2, and none of those elements creates a stacking
       * context of its own — so they paint in THIS one, and an ordinary
       * later-sibling scrim ends up underneath the engraved type it is meant
       * to be hiding. That put every team's name on a screen whose entire job
       * is keeping them secret for another thirty seconds.
       */}
      <div
        aria-hidden
        style={{
          position: 'absolute',
          zIndex: 3,
          left: x - pedOverhang - 6,
          top: crestTop - 6,
          width: w + pedOverhang * 2 + 12,
          height: BASE_Y - crestTop + 6,
          pointerEvents: 'none',
          opacity: revealed ? 0 : 1,
          transition: fade(760),
          background:
            'linear-gradient(180deg, rgba(9,6,4,0.85) 0%, rgba(9,6,4,0.76) 60%, rgba(9,6,4,0.68) 100%)',
        }}
      />

      {/* ---- the champion's contact rig ---- */}
      {isChampion && (
        <>
          {/*
           * Two brass posts on the pedestal's face with a faint bolt idling
           * between them, from the moment the screen is armed. It is the one
           * thing alive on a dark stage, and it is motivated: the current has
           * two visible terminals and jumps the gap between them.
           */}
          {arcs && !revealed && (
            <div
              aria-hidden
              style={{ position: 'absolute', zIndex: 4, left: x + w / 2 - 88, top: pedTop + 72, width: 176, height: 32 }}
            >
              {/* the bolt's own light, landing on the pedestal it crosses */}
              <div
                style={{
                  position: 'absolute',
                  inset: -14,
                  pointerEvents: 'none',
                  background:
                    'radial-gradient(46% 60% at 50% 50%, rgba(47,217,208,0.20) 0%, rgba(47,217,208,0.07) 48%, transparent 78%)',
                }}
              />
              <svg style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
                <ArcBolt
                  x1={16}
                  y1={16}
                  x2={160}
                  y2={16}
                  seed={733}
                  intensity={0.62}
                  chaos={1.15}
                  weight={0.8}
                />
                <ContactPost cx={16} cy={16} r={7} />
                <ContactPost cx={160} cy={16} r={7} />
              </svg>
            </div>
          )}

          {/*
           * The full rig, once the champion is revealed: a brass mounting rail
           * hard against each side of the column, a two-screw contact bracket
           * at each end of it, and the discharge running between them. It
           * strikes on reveal and then settles into the steady leading-column
           * state `/display` holds all evening. Arcs live on this column and
           * nowhere else on the screen.
           */}
          {revealed &&
            ([
              { cx: x - 5, seed: 21, dir: -1 as const },
              { cx: x + w + 5, seed: 61, dir: 1 as const },
            ]).map(({ cx, seed, dir }) => (
              <ContactRig
                key={cx}
                cx={cx}
                dir={dir}
                /* upper post level with the score, lower with the last slot */
                topY={top + 190}
                botY={chBottom - 24}
                seed={seed}
                arcs={arcs}
                burst={burst}
              />
            ))}
        </>
      )}
    </div>
  )
}

/**
 * An empty medallion bezel: two brass rings, four seat screws at the
 * diagonals, and a dark well where the crest will be. Same silhouette as
 * `TeamCrest` so the reveal swaps one part for another rather than growing a
 * new object, and the same key light — lit top left, shadowed bottom right.
 */
function BlankMedallion({ size }: { size: number }) {
  const at = (r: number, deg: number) => {
    const a = (deg * Math.PI) / 180
    return { x: 32 + Math.cos(a) * r, y: 32 + Math.sin(a) * r }
  }
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden style={{ display: 'block' }}>
      <defs>
        <linearGradient id="bm-ring" x1="0.14" y1="0.04" x2="0.86" y2="0.96">
          <stop offset="0%" stopColor="#c9ad78" />
          <stop offset="34%" stopColor="#9d8050" />
          <stop offset="72%" stopColor="#6b5129" />
          <stop offset="100%" stopColor="#3a2a12" />
        </linearGradient>
        <radialGradient id="bm-well" cx="0.62" cy="0.68" r="0.82">
          <stop offset="0%" stopColor="#2a2019" />
          <stop offset="52%" stopColor="#1a120e" />
          <stop offset="100%" stopColor="#0b0705" />
        </radialGradient>
      </defs>
      {/* the shadow the coin casts on the plate, down and right */}
      <circle cx="32.9" cy="33.4" r="25.2" fill="rgba(12,6,1,0.55)" />
      <circle cx="32" cy="32" r="25" fill="url(#bm-ring)" />
      <circle cx="32" cy="32" r="25" fill="none" stroke="rgba(26,14,4,0.55)" strokeWidth="0.8" />
      {/* key light along the upper-left of the bezel */}
      <path
        d="M 10.6 24.5 A 23 23 0 0 1 39 9.8"
        fill="none"
        stroke="rgba(255,244,214,0.55)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="32" cy="32" r="20.6" fill="none" stroke="rgba(24,13,4,0.7)" strokeWidth="1.4" />
      {/* the empty well, with the shadow its top-left wall throws across it */}
      <circle cx="32" cy="32" r="18.4" fill="url(#bm-well)" />
      <path
        d="M 14.5 25.6 A 18.4 18.4 0 0 1 40 14.6"
        fill="none"
        stroke="rgba(6,3,1,0.75)"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M 50.1 39.4 A 18.4 18.4 0 0 1 25 50.1"
        fill="none"
        stroke="rgba(255,238,205,0.16)"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      {/* four bezel screws, on the diagonals */}
      {[45, 135, 225, 315].map((deg) => {
        const p = at(22.8, deg)
        return (
          <g key={deg}>
            <circle cx={p.x} cy={p.y} r="2.3" fill="rgba(10,6,2,0.6)" />
            <circle cx={p.x - 0.25} cy={p.y - 0.25} r="2.1" fill="#a5854e" />
            <path
              d={`M ${p.x - 1.4} ${p.y - 0.5} L ${p.x + 1.3} ${p.y + 0.6}`}
              stroke="rgba(24,13,4,0.85)"
              strokeWidth="0.7"
              strokeLinecap="round"
            />
          </g>
        )
      })}
    </svg>
  )
}
