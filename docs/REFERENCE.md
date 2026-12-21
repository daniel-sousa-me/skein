# Skein language reference

Skein compiles a crochet pattern written as text into a checked stitch graph, a written pattern (US, UK, Portuguese) and a 3D model. This page is all you need to write one.

**How to work:** write the file, run `skein check file.skein`, repair from the diagnostics, then look at it with `skein sim` (measurements) and `skein render --format png` (pictures). `--view model` shows every stitch, `--view preview` shows soft yarn as in the finished piece, and `front`, `side` and `top` are drawn to scale. Every command takes `-` for stdin and `--json`.

## A complete file

```
pattern "Mushroom"                      # comments start with #
yarn main: worsted #c8553d
hook 3.5mm
gauge 20 sc x 22 rows = 10cm            # one sc is 5 mm wide and 4.5 mm tall

part cap (rounds spiral):
  R1: mr 6 (6)                          # magic ring with 6 sc
  R2: inc x6 (12)
  R3: [sc, inc] x6 (18)
  R4-R6: sc 18 (18)
  R7: [sc, dec] x6 (12)
  close                                 # or: fasten off

part stem (rounds spiral):
  R1: mr 6 (6)
  R2-R5: sc 6 (6)
  fasten off

shape:
  stuff cap firm
  sew stem.R5 to cap.R7
```

## Grammar

```
file    := header part+ shape?
header  := ('skein' INT)? 'pattern' STRING  yarn+  hook  gauge     # other `name "text"` lines are kept as notes
yarn    := 'yarn' ID ':' WEIGHT COLOR
hook    := 'hook' NUMBER 'mm'
gauge   := 'gauge' INT 'sc' 'x' INT 'rows' '=' NUMBER 'cm'
part    := 'part' ID ('x' INT)? '(' mode ')' ':'  row+  ending?
mode    := 'rounds' ('spiral' | 'joined') | 'rows'
row     := 'R' INT ('-' 'R' INT)? ':' seq count?
seq     := item (',' item)*
item    := stitch | group | repeat | 'skip' INT? | 'leave' | 'tch' INT ('as' KIND)? | 'join' | 'color' ID
stitch  := loop? KIND INT? target? label?
group   := '(' seq ')' target
repeat  := '[' seq ']' ('x' INT | 'around')          # one item needs no brackets: inc x6, inc around
target  := 'in' ('next' | 'sp' | 'ring' | ref)
loop    := 'blo' | 'flo'                             # back or front loop only
label   := '@' ID
count   := '(' INT ')'
ending  := 'close' | 'fasten off'                    # fasten off is the default
ref     := ID ('[' INT ']')? '.' ( ID | 'R' INT ('[' INT ('..' INT)? ']')? )
```

One statement per line. Indentation does not matter. Terms are always US.

## Stitches

| Kind | Stitch | UK | Portuguese | Height in sc rows |
| --- | --- | --- | --- | --- |
| `ch` | chain | ch | corr | none |
| `slst` | slip stitch | ss | pbx | 0.3 |
| `sc` | single crochet | dc | pb | 1 |
| `hdc` | half double crochet | htr | mpa | 1.5 |
| `dc` | double crochet | tr | pa | 2 |
| `tr` | treble crochet | dtr | pad | 3 |

- `sc 5` works one sc into each of the next 5 stitches. `ch 5` makes 5 chains.
- `inc` is `(sc 2) in next`. `dec` is `sc2tog`. For other stitches write `(hdc 2) in next` and `hdc2tog`.
- `sc3tog` works one stitch over the next 3.
- `(dc 2, ch 2, dc 2) in sp` works the whole group into the next chain space.
- `mr 6` is a magic ring with 6 sc. It comes first in a rounds part. For other stitches start with `R0: ch 4, join`, then `R1: tch 2, hdc 10 in ring, join`.
- `color green` changes to another declared yarn from there on. Every part starts in the first yarn, so begin a part in another colour with `R1: color green, mr 6 (6)`.
- `sc @tip` names a stitch, so that cues can use `part.tip`.

## Rules

1. **Targets.** A row sees the stitches of the previous row as a queue: in the order made for rounds, reversed for rows because the work is turned.
2. **Consumption.** A plain stitch takes the next target. `skip N` drops N. A group takes one. `sc2tog` takes two. `in sp` jumps to the next run of chains, dropping what lies before it, and takes the run. `in ring` and `in <ref>` take nothing.
3. **Completeness.** The queue must be empty at the end of the row, unless the row ends with `leave`.
4. **Turning chains.** `tch N` is not counted and cannot be worked into. `tch 3 as dc` counts as one dc, takes a target and can be worked into. A plain `ch` is always counted and can be worked into.
5. **Counts.** `(N)` states how many stitches the row makes, without `tch` (unless `as`) and `join`. It is optional, and worth writing because it catches mistakes.
6. **Rows.** Every row ends with a turn, which is not written. `R0` is the foundation chain. To work 20 sc: `R0: ch 21`, `R1: skip 1, sc 20`, `R2: tch 1, sc 20`.
7. **Joined rounds.** Every round ends with `join`. Start each with `tch` for the height of its stitches: 1 for sc, 2 for hdc, 3 for dc.
8. **Row ranges.** `R6-R11:` repeats the same row. Numbers must be consecutive, from R0 or R1.
9. **Repeats.** `x N` repeats N times. `around` repeats until the queue is empty and must come out even.
10. **Repeated parts.** `part ear x2` makes `ear[1]` and `ear[2]`.
11. **References.** `head.R4` is a row, `head.R4[4]` a stitch, `head.R4[4..9]` a range, `head.tip` a label. Numbers start at 1, in the order made.

**Shaping.** In sc, 6 more stitches per round make a flat disc, fewer make a cone, the same number makes a tube, and many more make a ruffle. A round of N stitches is N × stitch width around. Decrease by 6 per round to close a ball.

## Shaping cues

Cues go in one `shape:` block at the end. They only affect the 3D model, its pictures and the finishing notes, never whether the pattern is valid.

| Cue | Meaning |
| --- | --- |
| `stuff head firm` | Fill a part: `light`, `medium` or `firm`. |
| `sew ear[1].R4 flat to head.R4[4]` | Sew an edge onto another part, centred on one stitch or along a whole row. `flat` presses the edge into a doubled line. |
| `tie a.R1[1] to b.R1[1] 6cm` | Hold two stitches a distance apart (0 if left out). May end with `strength 0.5`. |
| `pin a.R1[1] at 3cm 4.5cm 0cm` | Pull a stitch toward x, y, z. May end with `strength 0.5`. |
| `stiff brim 2.5` | Bend less (above 1) or more (below 1). |
| `lay square` | Keep a part flat, as on a table or after blocking. Without it, a flat piece may curl. |
| `up cup.R1 to cup.R12` | In pictures, the direction from the first stitches to the second is up. |
| `view 20 50` | Take pictures from 20 degrees around the model (0 is the front, 90 the right side) and 50 above it. The default is `view 30 25`. |

The simulator cannot know everything you mean. When the shape is close but not right, nudge it with a cue: a weak `tie` or `pin` bends a part, `stiff` steadies it, and `sew` to another stitch turns it. `up` and `view` change only the pictures, not the model or its measurements.

In the model the first part starts at the origin and grows downward, +Y is up, and its first stitch lies toward +X. Seen from above, rounds run counter-clockwise, from +X toward -Z, so stitch 4 of 12 lies toward -Z. `skein inspect file part.R2[4]` prints where a stitch ended up, which is the best start for a `pin`. Every part except one should be sewn to something. Sewing a round to a round of the same size makes a smooth joint.

## Diagnostics

`E_` codes are errors, and `W_` codes are warnings. `check` does not simulate, so `W_STRAIN` and `W_NOT_CONVERGED` only appear in `sim`, `render` and `inspect`: always run `sim` too. If both appear, a pin or tie probably pulls through the model to the wrong side. In the examples, rows follow `part p (rounds spiral):`, `R1: mr 6` and `R2: inc x6`, and cues stand in the shape block below.

| Code | Raised when | Before | After |
| --- | --- | --- | --- |
| `E_SYNTAX` | The line does not parse | `R3: [sc, inc] (18)` | `R3: [sc, inc] x6 (18)` |
| `E_VERSION` | The file needs a newer tool | `skein 2` | `skein 1` |
| `E_UNKNOWN_STITCH` | A stitch is not in the table | `R3: htr 12` | `R3: hdc 12` |
| `E_UNSUPPORTED` | The technique is known but not implemented | `R3: fpdc 12` | `R3: dc 12` |
| `E_COUNT_MISMATCH` | `(N)` differs from the stitches made | `R3: [sc, inc] x6 (24)` | `R3: [sc, inc] x6 (18)` |
| `E_ROW_OVERRUN` | The row needs more targets than there are | `R3: sc 13` | `R3: sc 12` |
| `E_ROW_UNDERRUN` | Targets are left over | `R3: sc 10` | `R3: sc 10, leave` |
| `E_REPEAT_INDIVISIBLE` | `around` does not come out even | `R3: [sc 4, inc] around` | `R3: [sc 3, inc] around` |
| `E_NO_TARGET` | No chain space ahead, or no ring | `R3: sc 11, (sc 2) in sp` | `R3: sc 11, (sc 2) in next` |
| `E_ROW_NUMBER` | Row numbers are not consecutive | `R4: sc 12` | `R3: sc 12` |
| `E_MODE` | An item does not fit the mode or its place | `R3: tch 1, sc 12` | `R3: sc 12` |
| `E_UNKNOWN_REF` | A name, row, stitch or label does not exist. In a cue this is only a warning, and the cue is ignored | `stuff q firm` | `stuff p firm` |
| `E_DUPLICATE` | A part, yarn or label is defined twice | `R3: sc @a, sc @a, sc 10` | `R3: sc @a, sc @b, sc 10` |
| `E_LIMIT` | More than 200,000 stitches | `R3-R40: inc around` | `R3-R4: inc around` |
| `W_UNSEWN_PART` | One of several parts is not sewn on | `sew q.R1 to p.R1` missing | `sew q.R1 to p.R1` present |
| `W_UNKNOWN_SITE` | A stitch is worked into a place the simulator does not know | none: the language cannot write this yet | |
| `W_STRAIN` | Yarn is stretched by more than 15% | `tie p.R1[1] to p.R2[7] 9cm` | `tie p.R1[1] to p.R2[7] 1.5cm` |
| `W_NOT_CONVERGED` | The solver ran out of steps | `skein sim --max-steps 5` | `skein sim` |

One mistake gives one diagnostic: after an error, the next row is checked as if the stated count had been met. Fix errors from the top.

## Examples

### ball

```
# A small stuffed ball: magic ring, increases, decreases and a closed end.
pattern "Ball"
yarn main: worsted #c8553d
hook 3.5mm
gauge 20 sc x 22 rows = 10cm

part ball (rounds spiral):
  R1: mr 6 (6)
  R2: inc x6 (12)
  R3: [sc, inc] x6 (18)
  R4: [sc 2, inc] x6 (24)
  R5-R8: sc 24 (24)
  R9: [sc 2, dec] x6 (18)
  R10: [sc, dec] x6 (12)
  R11: dec x6 (6)
  close

shape:
  stuff ball firm
```

### disc

```
# A flat circle: 6 more stitches in every round.
pattern "Flat disc"
yarn main: worsted #3d7ea6
hook 3.5mm
gauge 20 sc x 22 rows = 10cm

part disc (rounds spiral):
  R1: mr 6 (6)
  R2: inc x6 (12)
  R3: [sc, inc] x6 (18)
  R4: [sc 2, inc] x6 (24)
  R5: [sc 3, inc] x6 (30)
  R6: [sc 4, inc] x6 (36)
  fasten off

shape:
  view 20 50
```

### cup

```
# A flat base that turns sharply into straight sides.
pattern "Cup"
yarn main: worsted #5b8c5a
hook 3.5mm
gauge 20 sc x 22 rows = 10cm

part cup (rounds spiral):
  R1: mr 6 (6)
  R2: inc x6 (12)
  R3: [sc, inc] x6 (18)
  R4: [sc 2, inc] x6 (24)
  R5-R12: sc 24 (24)
  fasten off

shape:
  up cup.R1 to cup.R12
  view 20 35
```

### swatch-sc

```
# A flat square in single crochet, turned after every row.
pattern "Swatch in sc"
yarn main: worsted #d9c7a3
hook 4mm
gauge 20 sc x 22 rows = 10cm

part swatch (rows):
  R0: ch 21 (21)
  R1: skip 1, sc 20 (20)
  R2-R20: tch 1, sc 20 (20)
  fasten off

shape:
  view 20 10
```

### swatch-dc

```
# Tall stitches: each turning chain of 3 stands in for the first dc of its row.
pattern "Swatch in dc"
yarn main: worsted #b48ead
hook 4mm
gauge 20 sc x 22 rows = 10cm

part swatch (rows):
  R0: ch 20 (20)
  R1-R10: tch 3 as dc, dc 19 (20)
  fasten off

shape:
  view 20 10
```

### ruffle

```
# Doubling every round makes far more fabric than a flat circle can hold, so it ruffles.
pattern "Ruffle"
yarn main: worsted #d1495b
hook 3.5mm
gauge 20 sc x 22 rows = 10cm

part ruffle (rounds spiral):
  R1: mr 6 (6)
  R2-R5: inc around
  fasten off

shape:
  view 20 40
```

### granny

```
# A solid granny square: corners are worked into chain spaces.
pattern "Granny square"
yarn main: worsted #e0a030
hook 4mm
gauge 20 sc x 22 rows = 10cm

part square (rounds joined):
  R0: ch 4, join (4)
  R1: tch 3 as dc, dc 2 in ring, ch 2, [dc 3 in ring, ch 2] x3, join (20)
  R2: tch 3 as dc, dc 2, (dc 2, ch 2, dc 2) in sp, [dc 3, (dc 2, ch 2, dc 2) in sp] x3, join (36)
  R3: tch 3 as dc, dc 4, (dc 2, ch 2, dc 2) in sp, dc 2, [dc 5, (dc 2, ch 2, dc 2) in sp, dc 2] x3, join (52)
  fasten off

shape:
  lay square
  view 20 50
```

### beanie

```
# A small hat in half double crochet, worked from the crown down to an open brim.
pattern "Beanie"
yarn main: worsted #40798c
hook 4mm
gauge 20 sc x 22 rows = 10cm

part hat (rounds joined):
  R0: ch 4, join (4)
  R1: tch 2, hdc 10 in ring, join (10)
  R2: tch 2, [hdc 2 in next] x10, join (20)
  R3: tch 2, [hdc, hdc 2 in next] x10, join (30)
  R4: tch 2, [hdc 2, hdc 2 in next] x10, join (40)
  R5: tch 2, [hdc 3, hdc 2 in next] x10, join (50)
  R6: tch 2, [hdc 4, hdc 2 in next] x10, join (60)
  R7-R18: tch 2, hdc 60, join (60)
  fasten off

shape:
  stiff hat 1.5
```

### bear

```
# A stuffed head with two ears, sewn on flat and tied 6 cm apart at the tips.
pattern "Bear head"
yarn brown: worsted #8a5a3c
hook 3.5mm
gauge 20 sc x 22 rows = 10cm

part head (rounds spiral):
  R1: mr 6 (6)
  R2: inc x6 (12)
  R3: [sc, inc] x6 (18)
  R4: [sc 2, inc] x6 (24)
  R5: [sc 3, inc] x6 (30)
  R6-R11: sc 30 (30)
  R12: [sc 3, dec] x6 (24)
  R13: [sc 2, dec] x6 (18)
  R14: [sc, dec] x6 (12)
  R15: dec x6 (6)
  close

part ear x2 (rounds spiral):
  R1: mr 6 (6)
  R2: inc x6 (12)
  R3-R4: sc 12 (12)

shape:
  stuff head firm
  sew ear[1].R4 flat to head.R4[4]
  sew ear[2].R4 flat to head.R4[14]
  tie ear[1].R1[1] to ear[2].R1[1] 6cm
  view 0 15
```
