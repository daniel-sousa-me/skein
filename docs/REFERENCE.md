# Skein language reference

Skein compiles a crochet pattern written as text into a checked stitch graph, a written pattern (US, UK, Portuguese) and a 3D model. This page is all you need to write one.

**How to work:** write the file, run `skein check file.skein`, repair from the diagnostics, then look at it with `skein sim` (measurements) and `skein render --format png` (pictures). `--view model` shows the chart symbol of every stitch in its place (× for sc, T for hdc, a T with one slash for dc and two for tr, an oval for ch, a dot for slst), `--color stitch` gives each kind its own colour, `--view preview` follows the yarn as in the finished piece, and `front`, `side` and `top` are drawn to scale. `--of head` takes one part by itself, and `--of head.R5` shows it as it is after row 5, to compare with the photos of a pattern. With errors, `render` still draws what comes before them. Every command takes `-` for stdin and `--json`.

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
header  := ('skein' INT)? 'pattern' STRING  yarn+  hook  gauge  sizes?  (input | let)*  def*  grid*     # other `name "text"` lines are kept as notes
yarn    := 'yarn' ID ':' WEIGHT COLOR (',' NUM 'g' '=' NUM 'm')?    # one ball: yarn main: worsted #d9c7a3, 50g = 90m
grid    := 'grid' ID ':' STRING ID (',' STRING ID)*  STRING+     # each line of the chart on a line of its own
sizes   := 'sizes' NAME (',' NAME)* ('make' NAME)?      let := 'let' ID '=' sum     # let body = panel x 2 + 4       def := 'def' ID '=' seq
hook    := 'hook' NUMBER 'mm'          gauge   := 'gauge' INT 'sc' 'x' INT 'rows' '=' NUMBER 'cm'
part    := 'part' ID ('x' INT)? '(' mode ')' ':'  (row | note)+  ending?  note*
mode    := 'rounds' ('spiral' | 'joined') | 'rows'
row     := 'R' INT ('-' 'R' INT)? ':' (seq count? | 'as' 'R' INT ('-' 'R' INT)?)
input   := 'input' ID '=' value 'from' value 'to' value ('by' value)? ('make' value)? (',' STRING)?     # value := NUMBER ('cm' | 'mm')?
seq     := item (',' item)*
item    := stitch | group | repeat | 'on' ref | 'skip' INT? | 'leave' | 'tch' INT ('as' KIND)? | 'join' | 'color' ID
stitch  := loop? KIND INT? target? label?  |  loop? KIND 'grid' ID  |  KIND 'to' INT ('evenly' | 'scattered')?
group   := '(' seq ')' target
repeat  := '[' seq ']' ('x' INT | 'around')          # one item needs no brackets: inc x6, inc around
target  := 'in' ('next' | 'sp' | 'ring' | 'ch' INT | 'skipped' ('front' | 'behind')? | 'below' INT? | ref)    # in ch 3: the 3rd chain from the hook
loop    := 'blo' | 'flo'   label   := '@' ID   count   := '(' INT ')'
ending  := 'close' | 'fasten off'                    # fasten off is the default
note    := 'note' STRING                             # on its own line: note "Place the eyes now." It is shown at that point of the written pattern
ref     := ID ('[' INT ']')? '.' ( ID | 'R' INT ('[' INT ('..' INT)? ']')? )
```

One statement per line. Indentation does not matter. **Credits:** `author "Ana Lima"`, `license CC BY-SA 4.0` and `source "https://example.org/ball"` say who designed the pattern, what others may do with it and where it was published. Skein shows them with the name. Known licences are `public domain`, `CC0`, `CC BY`, `CC BY-SA`, `CC BY-NC`, `CC BY-NC-SA`, `CC BY-ND`, `CC BY-NC-ND` (with a version), `personal use` and `all rights reserved`. Keep the licence that the original has. **Sizes:** after `sizes S, M, L`, any number of a part or cue may be given for each size, in that order: `sc 60/68/76`, `x6/7/8`, `(60/68/76)`, `R5-R20/24/28`, followed by `R21/25/29`. 0 leaves an item out of a size (`dec x0/1/2`), and a range that ends just before it begins leaves out the row (`R5-R4/5/5`). `make M` says which size to work, and `--size M` overrides it; without either it is the first. `check` reads all of them. Terms are always US.

## Numbers to choose

A pattern can leave numbers to whoever makes it: a hat for any head, a scarf of any length. Use this for what the pattern itself leaves open ("repeat until it measures 20 cm"), and write fixed numbers for the rest.

- **Inputs.** `input head = 54cm from 30cm to 64cm, "Around the head"` names a length that can be chosen between the two ends, in steps of 0.5 cm (`by 1cm` gives another step). Without a unit it is a whole number: `input stripes = 4 from 1 to 12`, and `from 0 to 1` is a yes or no. The first value is the one the pattern begins with, and may differ per size (`50/54/58cm`). The app shows a control for each input and writes the choice as `make 57cm` on the same line; `--set head=57cm` chooses for one run.
- **Sums.** `let brim = round(stitches(head x 0.9), 10)` works a number out. Sums take `+ - x /`, brackets, and `round(v)`, `up(v)`, `down(v)` (each with an optional multiple: `round(v, 6)` is the nearest multiple of 6), `min(a, b)`, `max(a, b)`. `stitches(length)` and `rows(length)` turn a length into a count with the gauge, and `width(count)` and `height(count)` go back; `rows(20cm, hdc)` and `height(12, dc)` are for taller stitches. A count must be whole, so round it. In a file with sizes, `/` between two plain numbers still lists them (`let n = 6/8`).
- **In a part or a cue,** a name stands where a number does (`sc brim`), and a sum goes in braces: `sc {row - 2}`, `x{crown}`, `({10 x row})`, `R{crown + 1}-R{crown + sides}`, `hat.R{crown}[{brim / 2}]`. In notes and other text, `{brim}` and `{width(brim)}` are filled in.
- **`row`** is the number of the row in hand, so one line can write rows that differ: `R2-R{crown}: [hdc {row - 2}, (hdc 2) in next] x10 ({10 x row})`.
- **`to`.** `dc to 42` works plain dc over the rest of the row, with as many increases or decreases as bring the row to 42 stitches, spread evenly. `dc to 42 scattered` shifts them from row to row so that they do not line up. It stands straight in a row, last but for `join`, never inside a repeat.
- **`as`.** `R6-R{high}: as R2-R5` works earlier rows of the same part again, in turn, as often as fit.

`check` tries each input at both ends and at steps between, in every size, and says which choice fails (`With head at 30 cm: …`). Clamp what could run out: `max(1, …)`. A count of 0 leaves an item or a row out, as with sizes.

## Stitches

| Kind | Stitch | UK | Portuguese | Height in sc rows |
| --- | --- | --- | --- | --- |
| `ch` | chain | ch | corr | none |
| `slst` | slip stitch | ss | pbx | 0.3 |
| `sc` | single crochet | dc | pb | 1 |
| `hdc` | half double crochet | htr | mpa | 1.5 |
| `dc` | double crochet | tr | pa | 2 |
| `tr` | treble crochet | dtr | pad | 3 |
| `dtr` | double treble crochet | trtr | pat | 4 |
| `esc` | extended sc, with one more chain in it | edc | pbe | 1.4 |
| `ehdc` | extended hdc | ehtr | mpae | 1.9 |
| `edc` | extended dc | etr | pae | 2.5 |
| `rsc` | crab stitch: sc worked backwards along the last edge | rdc | pcar | 0.8 |

- `sc 5` works one sc into each of the next 5 stitches. `ch 5` makes 5 chains. `inc` is `(sc 2) in next`. `dec` is `sc2tog`. For other stitches write `(hdc 2) in next` and `hdc2tog`.
- `sc3tog` works one stitch over the next 3. `dc3tog in next` is a cluster: 3 legs in one place, closed as one stitch. `bobble` and `popcorn` are 5 dc in the next stitch that stand out as a ball, and `puff` is 3 hdc: write `dc4bobble` or `hdc4puff` for other legs. In rows a bobble stands out at the back, and a popcorn at the front. `fpdc` and `bpdc` go around the post of the next stitch, from the front or the back, and so do `fpsc`, `bptr`, `fpdc2tog` and the like. Cables and crossed stitches skip some and go back to them: `skip 2, fptr 2, fptr 2 in skipped`, one into each. They cross in front of the stitches just made, or `in skipped behind`. Of several skips, the latest is filled first, so `skip 2, skip 1, fptr 2, sc in skipped behind, fptr 2 in skipped` keeps the middle one in place. `sc in below 2` is a spike stitch: it covers the next stitch, and goes into the one 2 rows under it. Mosaic crochet is `ch 1, skip 1` in one row, and `flo dc in below 2` over it when the other colour comes back, which finds the skipped stitch. `rsc` stands alone in the last row, and begins where the row before ended, without a turn. `def shell = (dc 5) in next` in the header names a group, to write as `shell` or `[skip 2, shell, skip 2, sc] x4`.
- `(dc 2, ch 2, dc 2) in sp` works the whole group into the next chain space. `ch 3, slst in ch 3` works back into the 3rd chain from the hook, which makes a picot.
- `mr 6` is a magic ring with 6 sc. It comes first in a rounds part. For other stitches start with `R0: ch 4, join`, then `R1: tch 2, hdc 10 in ring, join`.
- `color green` changes to another declared yarn from there on. Every part starts in the first yarn, so begin a part in another colour with `R1: color green, mr 6 (6)`. For a picture, write a chart above the parts: `grid heart: "." white, "x" red`, then its lines from the top as strings such as `".xx.xx."`. `R3-R8: tch 1, sc 4, sc grid heart, sc 4` works it: each row takes the next line from the bottom and reads it the right way, and after the top it begins again. For a pattern all around, write `[sc grid heart] x4`.
- `sc @tip` names a stitch, so that cues can use `part.tip`.

## Rules

1. **Targets.** A row sees the stitches of the previous row as a queue: in the order made for rounds, reversed for rows because the work is turned.
2. **Consumption.** A plain stitch takes the next target. `skip N` drops N. A group takes one. `sc2tog` takes two. `in sp` jumps to the next run of chains, dropping what lies before it, and takes the run. `in ring` and `in <ref>` take nothing.
3. **Completeness.** The queue must be empty at the end of the row, unless the row ends with `leave`.
4. **Turning chains.** `tch N` is not counted and cannot be worked into. `tch 3 as dc` counts as one dc, takes a target and can be worked into. A row may start with it inside a group: `(tch 3 as dc, dc 2, ch 2, dc 3) in sp`. A plain `ch` is always counted and can be worked into.
5. **Counts.** `(N)` states how many stitches the row makes, without `tch` (unless `as`) and `join`. It is optional, and worth writing because it catches mistakes.
6. **Rows.** Every row ends with a turn, which is not written. `R0` is the foundation chain. To work 20 sc: `R0: ch 21`, `R1: skip 1, sc 20`, `R2: tch 1, sc 20`.
7. **Joined rounds.** Every round ends with `join`. Start each with `tch` for the height of its stitches: 1 for sc, 2 for hdc, 3 for dc.
8. **Row ranges.** `R6-R11:` repeats the same row. Numbers must be consecutive, from R0 or R1.
9. **Repeats.** `x N` repeats N times. `around` repeats until the queue is empty and must come out even.
10. **Repeated parts.** `part ear x2` makes `ear[1]` and `ear[2]`.
11. **References.** `head.R4` is a row, `head.R4[4]` a stitch, `head.R4[4..9]` a range, `head.tip` a label. Numbers start at 1, in the order made.
12. **Working on finished pieces.** `R0: on leg[1].R4, ch 3, on leg[2].R4 (30)` starts a part on the last rounds of finished pieces above it, such as two legs. The next round works into all of them in that order: 12 + 3 + 12, and back along the other side of the 3 chains. `on leg[1].R4[1..11]` takes only those stitches, and `on leg[1].R4[7]` begins at stitch 7 and goes all the way round. Without chains the pieces touch. For three or more pieces with chains between them, end the round with chains too, and each chain is worked once. A `rows` part starts the same way on any stitches that nothing is worked into yet, such as the ones that `leave` left: `R0: on heart.R18[1..14] (14)`. It turns, so its next row begins at stitch 14, but on a round it goes on in the same direction. A round can also go across the last rows of two or more flat pieces, such as the front and the back of a jumper below its armholes: `R0: on front.R8, on back.R9 (44)`. It takes each piece from the right side, whichever way its last row was worked. For the ends of rows, write `on side of body`, or `on side of body.R3..R9` for some of them: one place for each row, so work `inc` into a row of dc. The side is the one that work without a turn comes to next. First in a part, that is where the last row ended, and `on other side of body` is across from it. A border in rounds goes all the way around: `R0: on body.R12, on side of body, on body.R0, on side of body`, where `on body.R0` is the free side of the foundation chain. For a ribbed brim, work a band in rows, `sew brim.R48 to brim.R0`, and start the hat with `R0: on side of brim`. Put 3 stitches into each corner, and `lay` both parts if it ruffles. End the pieces with `fasten off`, and do not `sew` them.

**Shaping.** In sc, 6 more stitches per round make a flat disc, fewer make a cone, the same number makes a tube, and many more make a ruffle. A round of N stitches is N × stitch width around. Decrease by 6 per round to close a ball.

## Shaping cues

Cues go in one `shape:` block at the end. They only affect the 3D model, its pictures and the finishing notes, never whether the pattern is valid.

| Cue | Meaning |
| --- | --- |
| `stuff head firm` | Fill a part: `light`, `medium` or `firm`. |
| `sew ear[1].R4 flat to head.R4[4]` | Sew an edge onto another part, centred on one stitch or along a whole row. `flat` presses the edge into a doubled line, along the row. `turn 90` at the end turns the part around the joint, and that line with it: `sew arm.R9 flat to body.R14[22] turn 90` sews an arm on upright, across the rounds. |
| `tie a.R1[1] to b.R1[1] 6cm` | Hold two stitches a distance apart (0 if left out). May end with `strength 0.5`. |
| `pin a.R1[1] at 3cm 4.5cm 0cm` | Pull a stitch toward x, y, z. May end with `strength 0.5`. |
| `stiff brim 2.5` | Bend less (above 1) or more (below 1). |
| `slant body 0.2` | Let every round move back by this part of a stitch, against the way of the work, as single crochet in a spiral does in a right hand. After 25 rounds, stitch 30 then stands where stitch 25 would. Use it when the original counts on it: ears or a split that come out turned from the legs below. |
| `lay square` | Keep a part flat, as on a table or after blocking. Without it, a flat piece may curl. |
| `up cup.R1 to cup.R12` | In pictures, the direction from the first stitches to the second is up. |
| `view 20 50` | Take pictures from 20 degrees around the model (0 is the front, 90 the right side) and 50 above it. The default is `view 30 25`. |
| `eye 9mm on head.R9[4]`, `bead 6mm #d9607a on head.R8[1]` | A black safety eye, and a round thing such as a nose or button. `eye 9mm #5b8a3c on …` has a coloured iris, and `eye 9mm googly on …` a loose pupil. |
| `cut ear #f0c419 2mm: -7 0, 7 0, 0 13` | A shape of felt or foam, with its colour, its thickness (2mm if left out) and the corners of its outline in mm. It is fastened at 0 0. |
| `glue ear to head.R4[3] standing` | Puts a cut shape on a stitch, flat on the fabric or `standing` on its edge. Then any of `turn 90` (around the stitch), `lean 20` (tips a standing one toward the next round) and `mirrored`. |
| `embroider red head.R5[9] to head.R4[12] to head.R5[15]` | A line of yarn over the fabric, from stitch to stitch. |

For a flat shape, y points to the next round and x along the round. Accessories have no weight and do not push on the fabric, and the measured size leaves them out. The written pattern lists them under materials and finishing.

The simulator cannot know everything you mean. When the shape is close but not right, nudge it with a cue: a weak `tie` or `pin` bends a part, `stiff` steadies it, and `sew` to another stitch turns it. `up` and `view` change only the pictures, not the model or its measurements.

In the model the first part starts at the origin and grows downward (pictures show flat pieces in rows upright, from the right side), so a toy worked from the feet up needs `up body.R1 to body.R9`. +Y is up, and its first stitch lies toward +X. Seen from above, rounds run counter-clockwise, from +X toward -Z, so stitch 4 of 12 lies toward -Z. `skein inspect file part.R2[4]` prints where a stitch ended up, which is the best start for a `pin`. Every part except one should be sewn to something. Sewing a round to a round of the same size makes a smooth joint.

## Diagnostics

`E_` codes are errors, and `W_` codes are warnings. `check` does not simulate, so `W_STRAIN` and `W_NOT_CONVERGED` only appear in `sim`, `render` and `inspect`: always run `sim` too. If both appear, a pin or tie probably pulls through the model to the wrong side. In the examples, rows follow `part p (rounds spiral):`, `R1: mr 6` and `R2: inc x6`, and cues stand in the shape block below.

| Code | Raised when | Before | After |
| --- | --- | --- | --- |
| `E_SYNTAX` | The line does not parse | `R3: [sc, inc] (18)` | `R3: [sc, inc] x6 (18)` |
| `E_VERSION` | The file needs a newer tool | `skein 2` | `skein 1` |
| `E_UNKNOWN_STITCH` | A stitch is not in the table | `R3: htr 12` | `R3: hdc 12` |
| `E_UNSUPPORTED` | The technique is known but not implemented | `R3: bullion 12` | `R3: sc 12` |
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
# A small stuffed ball: rounds that grow, and then shrink until they close.
pattern "Ball"
license public domain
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
# A flat circle, with 6 more stitches in every round.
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
# A flat square, turned after every row.
pattern "Square in short stitches"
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
# A flat square that grows quickly, with three chains at the start of each row.
pattern "Square in tall stitches"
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
# Twice as many stitches in every round, so it cannot lie flat and ruffles.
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
# A solid granny square, with its corners worked into chain spaces.
pattern "Granny square"
license public domain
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
# A small hat, from the crown down to an open brim.
pattern "Beanie"
license public domain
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
# A stuffed head with two round ears.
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

### cat

```
# A little cat, made in one piece from the feet up, with felt ears and a stitched face.
pattern "Little cat"
yarn grey: worsted #8f98a3
yarn pink: worsted #d9607a
hook 3.5mm
gauge 20 sc x 22 rows = 10cm

part leg x2 (rounds spiral):
  R1: mr 6 (6)
  R2: inc x6 (12)
  R3-R5: sc 12 (12)

part body (rounds spiral):
  R0: on leg[1].R5, ch 3, on leg[2].R5 (30)
  R1-R7: sc 30 (30)
  R8: [sc 3, dec] around (24)
  R9: [sc 2, dec] around (18)
  R10: [sc 2, inc] around (24)
  R11: [sc 3, inc] around (30)
  R12-R17: sc 30 (30)
  R18: [sc 3, dec] around (24)
  R19: [sc 2, dec] around (18)
  R20: [sc, dec] around (12)
  R21: dec around (6)
  close

part tail (rounds spiral):
  R1: mr 6 (6)
  R2-R12: sc 6 (6)

shape:
  stuff leg firm
  stuff body firm
  sew tail.R12 to body.R6[14]
  up body.R1 to body.R20
  view 68 12
  eye 8mm on body.R15[26]
  eye 8mm on body.R15[4]
  bead 6mm #d9607a on body.R14[30]
  embroider pink body.R13[27] to body.R12[30] to body.R13[3]
  cut ear #8f98a3 2mm: -7 0, 7 0, 1 13, -1 13
  glue ear to body.R19[16] standing
  glue ear to body.R19[3] standing
```
