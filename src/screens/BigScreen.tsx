import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import TeamCrest from '../components/TeamCrest'
import { Plate, Well } from '../components/chrome'
import {
  ContactRig,
  KeyHanger,
  Nameplate,
  nameLines,
  oxide,
  shade,
} from '../components/hardware'
import { usePrefersReducedMotion } from '../fx/Arc'
import { dayScores, standings } from '../data/derive'
import { formatDeci } from '../data/scoring'
import { useStore } from '../data/store'
import type { Standing, Team } from '../data/types'

/**
 * The evening gathering display. 16:9, landscape, read from across a room.
 *
 * The whole screen is one machine: a mounting panel bolted to the wall,
 * carrying two brass title plates and eight team columns. Each column is a
 * tall brushed plate standing on its own brass footing, with a recessed
 * segmented meter cut into it — one slot per point, so the standings are
 * countable from the back of a hall rather than read off a numeral.
 *
 * The board is DAY-scoped, not cumulative: one slot = 1.0 point, the channel
 * holds ten slots (6.0 of base plus four keys), and every column shares that
 * scale so the meters are directly comparable.
 *
 * Laid out at a fixed 1920x1080 and scaled to fit, so proportions are exact on
 * any projector rather than reflowing into something the design never saw.
 */

const W = 1920
const H = 1080

/* ---- the machine ------------------------------------------------------- */

const PANEL_INSET = 22

/* Header plates, with the key-rail gap between them centred over the leader. */
const HDR_TOP = 40
const HDR_H = 168
const HDR_L_X = 48
const HDR_L_W = 816 // 48 .. 864
const HDR_R_X = 1256
const HDR_R_W = 616 // 1256 .. 1872

/* ---- the columns ------------------------------------------------------- */

const COL_W = 160
const LEADER_W = 192
/*
 * Eight columns on the 8px grid inside a 48..1872 band, laid out 4 · leader · 3.
 * The leader is wider and sits centred in the composition (1060), with a
 * matching 156px corridor either side for its brackets, cables and arcs.
 */
const LEFT_X = [48, 248, 448, 648]
const LEADER_X = 964
const RIGHT_X = [1312, 1512, 1712]

const COL_TOP = 368
const LEADER_TOP = 296 // the leader stands 72px proud of the others
const COL_BOTTOM = 912

const FOOT_TOP = 900
const FOOT_H = 92
const FOOT_OVERHANG = 14

/*
 * The mounting shelf the eight footings stand on. Without it the bottom of the
 * panel fell to wall level and the columns stood on nothing — the reference
 * puts a lit brass ledge there, and it is the screen's lowest depth layer.
 * The footings overlap its top edge, so its bevel line shows in the gaps.
 */
const SHELF_TOP = 894
const SHELF_H = 142

/*
 * The meter channel is identical in all eight columns — same top, same bottom,
 * same slot count — or the meters stop being comparable, which is the only
 * reason the meter exists. The leader's extra height goes into its head.
 */
const CH_TOP = 560
const CH_BOTTOM = 896
const CH_INSET = 20
/*
 * One slot per point of the OVERALL camp total: 24.0 of base across the four
 * scoring days, plus keys. 30 slots covers base + six keys; past that the
 * meter saturates while the numerals stay exact (noted, accepted).
 */
const CAP = 30
const PITCH = (CH_BOTTOM - CH_TOP) / CAP
const SLOT_H = PITCH - 6

/* Key rails: the leader's hangs in the open gap between the title plates. */
const RAIL_TOP = 216
const LEADER_RAIL_TOP = 62

export default function BigScreen() {
  const { teams, days, events, activeDay, ready } = useStore()
  const [scale, setScale] = useState(1)
  const reduced = usePrefersReducedMotion()

  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H))
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])

  const byId = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams])
  /*
   * The columns are the camp's OVERALL standings — one brick per point of the
   * total — and each column also prints today's number beside it (§6.4).
   * `standings` returns best-first already.
   */
  const scores = useMemo(() => standings(events, days, teams), [events, days, teams])
  const todayByTeam = useMemo(
    () => new Map(dayScores(events, activeDay.id, teams).map((s) => [s.teamId, s.totalDeci])),
    [events, activeDay.id, teams],
  )

  const leader = scores[0]
  const rest = scores.slice(1)
  const placed: { score: Standing; x: number; leader: boolean }[] = []
  rest.slice(0, 4).forEach((s, i) => placed.push({ score: s, x: LEFT_X[i], leader: false }))
  if (leader) placed.push({ score: leader, x: LEADER_X, leader: true })
  rest.slice(4, 7).forEach((s, i) => placed.push({ score: s, x: RIGHT_X[i], leader: false }))

  /*
   * FLIP: when the order changes, a column first renders translated back to
   * its previous slot, then slides home on the next frame. Transform-only, so
   * it costs no layout; reduced motion snaps straight to the new slot.
   */
  const prevX = useRef<Map<string, number>>(new Map())
  const [lag, setLag] = useState<Map<string, number>>(new Map())
  useLayoutEffect(() => {
    const next = new Map<string, number>()
    for (const p of placed) {
      const prev = prevX.current.get(p.score.teamId)
      if (prev !== undefined && prev !== p.x) next.set(p.score.teamId, prev - p.x)
    }
    prevX.current = new Map(placed.map((p) => [p.score.teamId, p.x]))
    if (next.size === 0 || reduced) return
    setLag(next)
    const raf = requestAnimationFrame(() =>
      requestAnimationFrame(() => setLag(new Map())),
    )
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scores, reduced])

  if (!ready) return <div className="min-h-dvh" style={{ background: 'var(--color-bg)' }} />

  const [themeName, themeLine] = activeDay.theme.split('—').map((s) => s.trim())

  return (
    /*
     * Fixed to the viewport rather than min-h-dvh: the 1080-tall child is
     * bigger than the screen on a laptop, so under min-height it would stretch
     * the container and push the footings below the fold. Pinned to the
     * viewport, the oversized child centres and the overflow clips evenly.
     */
    <div
      className="flex items-center justify-center overflow-hidden"
      style={{ position: 'fixed', inset: 0, background: 'var(--color-bg)' }}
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
          {shade(0.66, 0.85)}
        </Plate>

        {/*
         * ---- the mounting shelf ----
         * Drawn before the columns so the eight footings overlap its top edge
         * and it reads as one continuous ledge running behind them. Its face
         * stays at the panel's mid tone rather than falling into the vignette:
         * a shelf you cannot see is a depth layer you have thrown away.
         */}
        <Plate
          chamfer={10}
          screws
          screwInset={20}
          rust
          style={{
            position: 'absolute',
            left: PANEL_INSET + 6,
            top: SHELF_TOP,
            width: W - (PANEL_INSET + 6) * 2,
            height: SHELF_H,
          }}
        >
          {shade(0.44, 0.6)}
          {/* key light on the ledge, decaying away from its top-left corner */}
          <div
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              background:
                'radial-gradient(120% 200% at 5% 0%, rgba(255,244,220,0.15) 0%, rgba(255,240,212,0.05) 38%, transparent 66%)',
            }}
          />
          <div
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              boxShadow:
                'inset 0 2px 0 rgba(255,248,228,0.74), inset 2px 0 0 rgba(255,240,212,0.24),' +
                'inset 0 -3px 0 rgba(255,238,208,0.13), inset 0 -7px 9px rgba(0,0,0,0.45)',
            }}
          />
          {oxide(30, 0.45)}
        </Plate>

        {/* ---- title plates ---- */}
        <Plate
          chamfer={16}
          screws
          screwInset={18}
          rust
          style={{ position: 'absolute', left: HDR_L_X, top: HDR_TOP, width: HDR_L_W, height: HDR_H }}
        >
          {shade(0.12, 0.4)}
          {oxide(24, 0.5)}
          <div style={{ position: 'absolute', left: 40, top: 22 }}>
            <div
              className="display-title"
              style={{
                fontSize: 76,
                lineHeight: 1,
                letterSpacing: '0.015em',
                color: 'var(--color-text)',
                textShadow: '0 3px 0 rgba(24,14,6,0.8), 0 6px 12px rgba(0,0,0,0.6)',
              }}
            >
              JUNKYARD REDEMPTION
            </div>
            <div
              className="display-title"
              style={{
                marginTop: 12,
                fontSize: 28,
                lineHeight: 1,
                letterSpacing: '0.1em',
                color: 'var(--color-text)',
                textShadow: '0 2px 0 rgba(24,14,6,0.8), 0 4px 8px rgba(0,0,0,0.55)',
              }}
            >
              SOL KIDS CAMP
            </div>
          </div>
        </Plate>

        <Plate
          chamfer={16}
          screws
          screwInset={18}
          rust
          style={{ position: 'absolute', left: HDR_R_X, top: HDR_TOP, width: HDR_R_W, height: HDR_H }}
        >
          {shade(0.12, 0.4)}
          {oxide(24, 0.5)}
          <div style={{ position: 'absolute', right: 40, top: 22, textAlign: 'right' }}>
            <div
              className="display-title"
              style={{
                fontSize: 76,
                lineHeight: 1,
                letterSpacing: '0.015em',
                color: 'var(--color-text)',
                textShadow: '0 3px 0 rgba(24,14,6,0.8), 0 6px 12px rgba(0,0,0,0.6)',
              }}
            >
              {activeDay.name.toUpperCase()} · {(themeName ?? '').toUpperCase()}
            </div>
            <div
              className="display-title"
              style={{
                marginTop: 12,
                fontSize: 28,
                lineHeight: 1,
                letterSpacing: '0.06em',
                color: 'var(--color-text)',
                textShadow: '0 2px 0 rgba(24,14,6,0.8), 0 4px 8px rgba(0,0,0,0.55)',
              }}
            >
              {(themeLine ?? '').toUpperCase()}
            </div>
          </div>
        </Plate>

        {/* ---- eight columns, 4 · leader · 3; rank changes slide (FLIP) ---- */}
        {placed.map(({ score, x, leader: isLeader }) => {
          const team = byId.get(score.teamId)
          if (!team) return null
          const dx = lag.get(score.teamId)
          return (
            <div
              key={score.teamId}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                transform: dx !== undefined && dx !== 0 ? `translateX(${dx}px)` : undefined,
                transition:
                  dx === undefined && !reduced
                    ? 'transform 520ms cubic-bezier(0.22, 0.9, 0.3, 1)'
                    : undefined,
              }}
            >
              <Column
                score={score}
                team={team}
                x={x}
                isLeader={isLeader}
                todayDeci={todayByTeam.get(score.teamId) ?? 0}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Column({
  score,
  team,
  x,
  isLeader,
  todayDeci,
}: {
  score: Standing
  team: Team
  x: number
  isLeader: boolean
  todayDeci: number
}) {
  const color = `var(--color-team-${team.colorToken})`
  const top = isLeader ? LEADER_TOP : COL_TOP
  const w = isLeader ? LEADER_W : COL_W
  const crestSize = isLeader ? 116 : 96
  const scoreSize = isLeader ? 112 : 92
  const lines = nameLines(team.name)
  /*
   * The nameplate is INSET 10px a side, not overhanging: a plate bolted to the
   * column has to have column metal under its screws. Overhanging it left only
   * 16px of wall between neighbouring nameplates against 40px between the
   * column plates, so the eight machines read as one continuous strip. In the
   * reference the dark column is visibly wider than the brass plate on both
   * sides. Screws come down to 10px to match — the reference's are ~7px on a
   * 143px plate, where mine were 13px on 184px.
   */
  const npW = w - 20
  const npH = 54
  const npTop = isLeader ? 52 : 42
  /*
   * ONE type size on all eight nameplates. Auto-sizing per column made the same
   * list read at three different weights — RUST REVIVAL CO. visibly lighter
   * than INNOCENT beside it — which is the opposite of the identical-row-heights
   * rule. 22px is what the reference plates measure.
   */
  const NAMEPLATE_TYPE = 22

  // Integer tenths throughout: whole slots, then a partial for the remainder.
  const litSlots = Math.floor(score.totalDeci / 10)
  const partial = score.totalDeci % 10
  /*
   * How far up the channel the light reaches, so the coloured spill onto the
   * plate and the footing tracks the meter rather than being painted on.
   */
  const litPct = ((litSlots + (partial > 0 ? 0.5 : 0)) / CAP) * 100

  return (
    <>
      {/* ---- key rail above the column, only if this team holds keys ---- */}
      {score.keys > 0 && (
        <KeyHanger
          x={x}
          w={w}
          keys={score.keys}
          top={isLeader ? LEADER_RAIL_TOP : RAIL_TOP}
          /*
           * The leader's rail bridges the whole gap between the two title
           * plates, as the reference's does, so both its ends land on
           * something. Sized to the column it hung over, it floated in the
           * middle of a 392px hole with 90px of bare wall either side — a rod
           * bolted to nothing, which is the hardware equivalent of an
           * unmotivated glow. The span is symmetric about 1060, the leader
           * column's own centre line, so the keys stay over their team.
           */
          span={
            isLeader
              ? { left: HDR_L_X + HDR_L_W, width: HDR_R_X - (HDR_L_X + HDR_L_W) }
              : undefined
          }
        />
      )}

      {/* ---- the column body ---- */}
      <Plate
        chamfer={14}
        screws
        screwInset={16}
        rust
        style={{ position: 'absolute', left: x, top, width: w, height: COL_BOTTOM - top }}
      >
        {shade(isLeader ? 0.2 : 0.36, isLeader ? 0.46 : 0.62)}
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
       * Engraved nameplate. Screws come down to 10px to match the reference's
       * ~7px on a 143px plate.
       */}
      <Nameplate
        lines={lines}
        width={npW}
        height={npH}
        type={NAMEPLATE_TYPE}
        style={{ left: x + 10, top: top + npTop }}
      />

      {/* ---- the column's instruments, laid over its plate ---- */}
      <div style={{ position: 'absolute', left: x, top, width: w, height: COL_BOTTOM - top }}>

        {/* the score, in the column head above the meter */}
        <div
          className="numeral"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: isLeader ? 110 : 96,
            textAlign: 'center',
            fontSize: scoreSize,
            lineHeight: 1.05,
            color: 'var(--color-text)',
            fontVariantNumeric: 'tabular-nums',
            textShadow: '0 3px 0 rgba(20,11,4,0.7), 0 6px 12px rgba(0,0,0,0.6)',
          }}
        >
          {formatDeci(score.totalDeci)}
        </div>

        {/*
         * The lit slots are emitters, so they have to land colour on the metal
         * around them: a wash climbing the plate exactly as far as the fill
         * does. Without it the channel read as a decal on a warm-grey plate.
         */}
        <div
          aria-hidden
          style={{
            position: 'absolute',
            left: -10,
            right: -10,
            top: CH_TOP - top - 18,
            height: CH_BOTTOM - CH_TOP + 26,
            pointerEvents: 'none',
            background:
              `radial-gradient(66% ${Math.max(12, litPct + 6)}% at 50% 100%,` +
              ` color-mix(in oklab, ${color} 29%, transparent) 0%,` +
              ` color-mix(in oklab, ${color} 12%, transparent) 52%, transparent 86%)`,
          }}
        />

        {/*
         * Leader only: the channel's own walls are lit tubes, brass-collared at
         * both ends, so the current visibly runs *through* the meter instead of
         * only beside it. This is the strongest read in the concept art.
         */}
        {isLeader &&
          ([-1, 1] as const).map((side) => (
            <div key={side} aria-hidden>
              <div
                style={{
                  position: 'absolute',
                  left: side === -1 ? CH_INSET - 9 : undefined,
                  right: side === 1 ? CH_INSET - 9 : undefined,
                  top: CH_TOP - top - 8,
                  width: 6,
                  height: CH_BOTTOM - CH_TOP + 14,
                  borderRadius: 3,
                  background:
                    'linear-gradient(90deg, rgba(35,150,145,0.85) 0%, #d3fffb 40%,' +
                    '#2fd9d0 74%, rgba(20,104,100,0.9) 100%)',
                  boxShadow:
                    '0 0 5px rgba(47,217,208,0.95), 0 0 16px rgba(47,217,208,0.6),' +
                    '0 0 40px rgba(47,217,208,0.34), 0 0 76px rgba(47,217,208,0.16)',
                }}
              />
              {[CH_TOP - top - 12, CH_BOTTOM - top - 2].map((cy) => (
                <div
                  key={cy}
                  className="brass-band"
                  style={{
                    position: 'absolute',
                    left: side === -1 ? CH_INSET - 12 : undefined,
                    right: side === 1 ? CH_INSET - 12 : undefined,
                    top: cy,
                    width: 11,
                    height: 10,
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
            left: CH_INSET,
            width: w - CH_INSET * 2,
            top: CH_TOP - top,
            height: CH_BOTTOM - CH_TOP,
            boxShadow: isLeader
              ? 'inset 2px 3px 6px rgba(0,0,0,0.92), 0 0 0 1px rgba(47,217,208,0.5), 0 0 22px rgba(47,217,208,0.28)'
              : undefined,
          }}
        >
          {Array.from({ length: CAP }, (_, i) => {
            const lit = i < litSlots
            const half = !lit && i === litSlots && partial > 0
            if (!lit && !half) {
              return (
                <div
                  key={i}
                  style={{
                    position: 'absolute',
                    left: 4,
                    right: 4,
                    bottom: i * PITCH + 3,
                    height: SLOT_H,
                    borderRadius: 5,
                    background: 'linear-gradient(180deg, #150e0c 0%, #211714 100%)',
                    boxShadow:
                      'inset 0 2px 4px rgba(0,0,0,0.9), inset 0 -1px 0 rgba(122,102,90,0.8),' +
                      'inset -1px 0 0 rgba(96,80,70,0.45)',
                  }}
                />
              )
            }
            return (
              <div
                key={i}
                style={{
                  position: 'absolute',
                  left: 4,
                  width: half ? `calc(50% - 4px)` : 'calc(100% - 8px)',
                  bottom: i * PITCH + 3,
                  height: SLOT_H,
                  borderRadius: 5,
                  /*
                   * A bright inner face, as the reference segments have: the
                   * upper third of the slot is where the emitter is hottest,
                   * and it is what makes the fill readable from the back of a
                   * hall rather than a flat coloured brick.
                   */
                  background: `linear-gradient(180deg, color-mix(in oklab, ${color} 44%, #fff) 0%, color-mix(in oklab, ${color} 78%, #fff) 24%, ${color} 48%, ${color} 74%, color-mix(in oklab, ${color} 70%, #000) 100%)`,
                  boxShadow: `inset 0 1px 0 rgba(255,255,255,0.7), inset 0 -2px 3px rgba(0,0,0,0.35), 0 0 10px ${color}, 0 0 24px color-mix(in oklab, ${color} 48%, transparent)`,
                }}
              />
            )
          })}
        </Well>
      </div>

      {/* medallion overhanging the plate's top edge */}
      <div
        style={{
          position: 'absolute',
          left: x + (w - crestSize) / 2,
          top: top - Math.round(crestSize * 0.64),
        }}
      >
        <TeamCrest teamId={team.id} size={crestSize} glow={isLeader ? 1 : 0.5} />
      </div>

      {/* ---- the footing: what the column stands on ---- */}
      <Plate
        chamfer={6}
        screws
        screwInset={14}
        rust
        style={{
          position: 'absolute',
          left: x - FOOT_OVERHANG,
          top: FOOT_TOP,
          width: w + FOOT_OVERHANG * 2,
          height: FOOT_H,
        }}
      >
        {/*
         * Bronze, not chrome. The face used to sit ~40L above the reference's,
         * which made the eight footings the brightest and coolest thing on a
         * screen that is meant to read warm.
         */}
        {shade(0.4, 0.58)}
        {/*
         * A narrow specular streak — a highlight raked across brass, not a
         * full-face gradient. Same rake on all eight; the key light is top left.
         */}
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
        {/*
         * The meter's light landing on the ledge 8px beneath it. Drawn over the
         * top bevel, not under it: the reference's footing lip is visibly
         * colour-cast, because coloured light falls on a specular edge the same
         * as on anything else. Tight — the lower two thirds stay bronze.
         */}
        <div
          aria-hidden
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background:
              `radial-gradient(46% 42% at 50% -8%, color-mix(in oklab, ${color} 44%, transparent) 0%,` +
              ` color-mix(in oklab, ${color} 16%, transparent) 46%, transparent 80%)`,
          }}
        />
        {oxide(14, 0.5)}
        {/*
         * TODAY's total, engraved into the footing: the second number §6.4 asks
         * for, clear of the meter and the big overall numeral in the head.
         * Dark cut with a lit lower lip, like the nameplate type.
         */}
        <div
          aria-hidden
          className="font-mono uppercase"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: '50%',
            transform: 'translateY(-50%)',
            textAlign: 'center',
            fontSize: isLeader ? 26 : 22,
            letterSpacing: '0.14em',
            color: 'rgba(34,22,6,0.9)',
            textShadow: '0 1.5px 0 rgba(255,247,222,0.6)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          Today {formatDeci(todayDeci)}
        </div>
      </Plate>

      {/*
       * The leader's contact rig: a brass mounting rail hard against each side
       * of the column, a contact bracket top and bottom, and the bolt running
       * between them. Teal arcs, leader only — no arcs on any other column.
       */}
      {isLeader &&
        ([
          { cx: x - 5, seed: 21, dir: -1 as const },
          { cx: x + w + 5, seed: 61, dir: 1 as const },
        ]).map(({ cx, seed, dir }) => (
          <ContactRig
            key={cx}
            cx={cx}
            dir={dir}
            /* upper post level with the score, lower with the last slot */
            topY={432}
            botY={826}
            seed={seed}
          />
        ))}
    </>
  )
}
