# Writing a pattern for Skein

Skein reads crochet patterns from plain text files that end in `.skein`. From one file it makes a model you can turn, a list of what you need, a written pattern in US, UK or Portuguese terms, charts, and a counter that goes through the pattern one stitch at a time.

Most people let an assistant write the file from a pattern they have: see [Skein for assistants](assistants.html). This guide is for reading such a file, repairing it, and writing one by hand. It goes from a first ball to a toy in several pieces. The [reference](reference.html) lists everything.

## A first pattern

```
# A small stuffed ball.
pattern "Ball"
author "Ana Lima"
license CC BY-SA 4.0
yarn main: worsted #c8553d
hook 3.5mm
gauge 20 sc x 22 rows = 10cm

part ball (rounds spiral):
  R1: mr 6 (6)
  R2: inc x6 (12)
  R3: [sc, inc] x6 (18)
  R4-R7: sc 18 (18)
  R8: [sc, dec] x6 (12)
  R9: dec x6 (6)
  close

shape:
  stuff ball firm
```

A file has three sections: a header that says what the pattern is and what it takes, one or more parts with their rows, and at the end a `shape` block for stuffing and sewing.

Every line says one thing. Indentation is up to you, and whatever follows a `#` is a comment. A comment on the first line is shown as the description of the pattern.

## The header

| Line | Says |
| --- | --- |
| `pattern "Ball"` | The name. |
| `author "Ana Lima"` | Who designed it. |
| `license CC BY-SA 4.0` | What others may do with the pattern. See below. |
| `source "https://example.org/ball"` | Where it was published. |
| `yarn main: worsted #c8553d` | A yarn: a name of your choosing, its weight, and its colour. Add `, 50g = 90m` for the size of a ball, and Skein says how many balls it takes. |
| `hook 3.5mm` | The hook. |
| `gauge 20 sc x 22 rows = 10cm` | How large the stitches are, always measured in single crochet. |

`pattern`, at least one `yarn`, `hook` and `gauge` have to be there. Yarn weights are the usual names, such as `fingering`, `sport`, `dk`, `worsted`, `aran` and `bulky`. Any other line of the form `name "text"` is kept and shown as a note about the pattern.

### Licences

The licence is about the pattern itself: its text, charts and pictures. Skein shows it beside the name of the author, with a symbol for each thing it allows.

| Write | Pass copies on | Pass on a changed version | Sell it | Other conditions |
| --- | --- | --- | --- | --- |
| `public domain` | yes | yes | yes | |
| `CC0` | yes | yes | yes | |
| `CC BY 4.0` | yes | yes | yes | Name the author. |
| `CC BY-SA 4.0` | yes | yes | yes | Name the author. Changed versions keep this licence. |
| `CC BY-NC 4.0` | yes | yes | no | Name the author. |
| `CC BY-NC-SA 4.0` | yes | yes | no | Name the author. Changed versions keep this licence. |
| `CC BY-ND 4.0` | yes | no | yes | Name the author. |
| `CC BY-NC-ND 4.0` | yes | no | no | Name the author. |
| `personal use` | no | no | no | |
| `all rights reserved` | no | no | no | |

Other versions work the same way, such as `CC BY-SA 3.0`. Anything else you write after `license` is shown as it is. Skein does not lock anything: you can always change your own copy. It tells you what the licence says when a pattern is about to leave your device, and a changed copy of somebody else's pattern is marked with an `adapted` line before it is shared.

## Parts

A part is one piece of crochet, made in one go. Its first line names it and says how it is worked:

| First line | For |
| --- | --- |
| `part ball (rounds spiral):` | Rounds that go on without a seam, as in most toys. |
| `part hat (rounds joined):` | Rounds that each end with a slip stitch into their first stitch. |
| `part scarf (rows):` | Flat rows, turned after each one. |

`part ear x2 (rounds spiral):` makes the same piece twice. They are then called `ear[1]` and `ear[2]`.

A part ends with `fasten off`, which is assumed if nothing is written, or with `close`, which pulls the last round shut.

## Rows

Each row or round has a number, what to work, and how many stitches that makes:

```
R3: [sc, inc] x6 (18)
```

The number at the end is optional, but worth writing: if the row does not add up to it, Skein says so and shows the arithmetic. This catches most mistakes.

| Written | Means |
| --- | --- |
| `sc 5` | One single crochet into each of the next 5 stitches. |
| `inc` | Two single crochet into the next stitch. |
| `dec` | The next two stitches worked together. |
| `inc x6` | Six times. |
| `[sc 2, inc] x6` | The group in brackets, six times. |
| `[sc 2, inc] around` | The group, until the round is full. |
| `R4-R7: sc 18 (18)` | Four rounds that are the same. |
| `mr 6` | A magic ring with 6 single crochet in it. |
| `ch 12` | Twelve chains. |

Stitch names are always the US ones in the file: `ch`, `slst`, `sc`, `hdc`, `dc`, `tr`, `dtr`. Skein shows them in UK or Portuguese terms to whoever prefers those. The [reference](reference.html) has the rest, among them bobbles, popcorns, puffs, post stitches, clusters, spike stitches, crab stitch and cables.

For taller stitches, increases and decreases are written out:

| Written | Means |
| --- | --- |
| `(hdc 2) in next` | Two half double crochet into the next stitch. |
| `dc2tog` | Two double crochet worked together. |
| `(dc 5) in next` | A shell: five double crochet into one stitch. |
| `skip 2` | Leaves two stitches unworked. |
| `(dc 2, ch 2, dc 2) in sp` | A whole group into the next chain space. |
| `blo sc 12`, `flo sc 12` | Into the back loop only, or the front loop only. |

Every stitch of the row before has to be used: worked into, or skipped. If some are meant to stay free, end the row with `leave`.

## Rounds that are joined

Joined rounds begin with a turning chain as tall as their stitches, written `tch`, and end with `join`. A flat circle in half double crochet that begins with a ring of chains:

```
pattern "Coaster"
yarn main: worsted #40798c
hook 4mm
gauge 20 sc x 22 rows = 10cm

part coaster (rounds joined):
  R0: ch 4, join (4)
  R1: tch 2, hdc 10 in ring, join (10)
  R2: tch 2, [(hdc 2) in next] x10, join (20)
  R3: tch 2, [hdc, (hdc 2) in next] x10, join (30)

shape:
  lay coaster
```

`tch 2` is not counted as a stitch. Where the chain stands for the first stitch, as it often does with double crochet, write `tch 3 as dc`.

## Flat pieces in rows

A flat piece starts with a foundation chain, which is row 0. Every row after that begins with its turning chain. The turn itself is not written.

```
pattern "Dishcloth"
yarn main: worsted #e0a030
hook 4mm
gauge 20 sc x 22 rows = 10cm

part cloth (rows):
  R0: ch 21 (21)
  R1: skip 1, sc 20 (20)
  R2-R20: tch 1, sc 20 (20)

shape:
  lay cloth
```

## Colours

Declare every yarn in the header, and change with `color` where the new one begins:

```
yarn white: worsted #f4f1ea
yarn red: worsted #c8553d
```

```
  R4: color red, sc 18 (18)
  R5: color white, sc 18 (18)
```

A part starts in the first yarn of the header. For pictures in colour, such as tapestry crochet, a small chart of letters can be written once and worked with `sc grid heart`: the reference shows how.

## Notes

A line `note "Place the eyes now."` between two rows is shown at that point, in the written pattern and while making.

## Putting pieces together

The `shape` block at the end says what happens after the crochet. It changes the model and the finishing instructions, and never whether the pattern is right.

```
shape:
  stuff head firm
  sew ear[1].R4 flat to head.R4[4]
  sew ear[2].R4 flat to head.R4[14]
  eye 9mm on head.R9[4]
  eye 9mm on head.R9[9]
```

`head.R4` is round 4 of the head, and `head.R4[4]` is its 4th stitch, counted from 1 in the order made. The most used lines:

| Line | Does |
| --- | --- |
| `stuff head firm` | Fills a part: `light`, `medium` or `firm`. |
| `sew ear[1].R4 flat to head.R4[4]` | Sews an edge to a stitch or to a whole round of another part. `flat` presses the edge shut first. |
| `eye 9mm on head.R9[4]` | A safety eye. `bead` is any other round thing, with a colour. |
| `embroider pink head.R10[5] to head.R10[8]` | A line of yarn over the fabric. |
| `lay square` | Keeps a flat piece flat, as after blocking. |
| `view 20 50` | Where the picture of the pattern is taken from. |

Yarn is soft, and the model cannot always guess how a piece is meant to sit. Where it comes close but not right, a `tie` between two stitches, a `pin`, or `stiff` nudges it. In the app, `Pull into shape` in the pattern file view turns a dragged stitch into a `pin`.

## Several sizes

```
sizes S, M, L make M
```

After this line in the header, any number may be given once for each size: `sc 60/68/76`, `x6/7/8`, `(60/68/76)`, `R5-R20/24/28`.

## Made to measure

Some patterns leave a number to you: "as wide as the head", "repeat until it is long enough". An `input` line names such a number and how far it can go, and the rows are worked out from it.

```
# A plain hat for any head: give its measurements, and the rounds follow.
pattern "Hat to measure"
license public domain
yarn main: worsted #7a5c8f
hook 4mm
gauge 16 sc x 18 rows = 10cm
input head = 54cm from 30cm to 64cm, "Around the head"
input depth = 20cm from 10cm to 28cm, "From the crown to the brim"
# A little smaller than the head, so that it stays on.
let brim = round(stitches(head x 0.9), 10)
let crown = brim / 10
let sides = max(1, round(rows(depth, hdc)) - crown)

part hat (rounds joined):
  R0: ch 4, join (4)
  R1: tch 2, hdc 10 in ring, join (10)
  R2-R{crown}: tch 2, [hdc {row - 2}, (hdc 2) in next] x10, join ({10 x row})
  note "The crown is done: {crown} rounds, {brim} stitches, about {width(brim)} around."
  R{crown + 1}-R{crown + sides}: tch 2, hdc {brim}, join ({brim})
  fasten off

shape:
  stiff hat 1.5
```

- `input` gives the value the pattern begins with, then the smallest and the largest. The app shows a control for it in the overview, and the model, the rounds and the amount of yarn follow.
- `let` works out the numbers that the rows need. `stitches(...)` and `rows(...)` turn a length into a count with the gauge. A count must be whole, so it is rounded: `round(..., 10)` gives a multiple of 10.
- In a row, a sum goes in braces, and `row` is the number of the row in hand. So one line writes the whole crown, and the next as many rounds as the depth needs.
- In a note, `{crown}` and `{width(brim)}` are filled in.

Two more words help with shaping. `dc to 42` works the rest of a row in dc and adds or removes as many stitches as bring it to 42, spread evenly. `R6-R{high}: as R2-R5` works rows 2 to 5 again and again, which suits stripes and stitch patterns.

Skein tries each input at both ends and in between, and says which choice a row fails for. The [reference](reference.html) has the details.

## When something is wrong

Skein reads the whole file and reports each problem with its line, what it found, and a suggestion:

```
E_COUNT_MISMATCH  line 9, row 3 of part "head"
Row 3 makes 18 stitches out of the 12 it works into, but the count says 24.
Hint: The row uses all 12 stitches of row 2, so the count is the likely mistake: write (18).
```

In the app, the problems are listed under the pattern file, and the model shows everything up to the first of them. Repair them from the top, because one mistake can cause others further down.

## More

- The [reference](reference.html) has the full grammar, every stitch, the rules for rows, every line of the `shape` block, and each problem with a repair.
- [Skein for assistants](assistants.html) says how an assistant writes a file from a pattern, checks it and improves it.
