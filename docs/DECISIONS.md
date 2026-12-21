# Decisions

Where iteration 1 departs from its spec or had to fill a gap, and why.

## Language

- **Short repeats.** `inc x6` and `inc around` are accepted without brackets. The spec's examples use this form, but its grammar does not allow it.
- **Several stitches with a target.** `dc 3 in ring` and `hdc 2 in next` put all of them in the one place.
- **`tch N as K` uses up a target**, except in the round worked into a chain ring.
- **`in ring` straight after a chain ring** clears the queue, so the ring's own chains do not have to be skipped.
- **Turning chains in spiral rounds** are an error, except in the first round after a chain ring.
- **A part can start in another yarn** with `color green, mr 6`, and with several yarns the export says which one each part begins with.
- **`color` makes one context per yarn.** Working into another part is reported as unsupported, although the graph allows it.
- **A cue whose reference no longer resolves** is `E_UNKNOWN_REF` with severity `warning`, and the cue is dropped. The spec asks for both the code and the promise that cues never make a pattern invalid.
- **Added codes:** `E_VERSION` (newer file), `E_UNSUPPORTED` (listed in the spec's prose), `E_LIMIT` (more than 200,000 stitches) and `W_UNKNOWN_SITE`. The language cannot produce the last one yet, so it has no file in `examples/broken/`.
- **Granny square.** Rule 2 worked as written, so there is no special case. The example is a solid square, because the spec's rules make chain spaces the only way to reach a gap.

## Simulator

- **Bending is not a distance spring.** A spring between stitches two apart has no stiffness against a small crease, so flat pieces buckled. Bending now measures how far a stitch stands out of the surface through its neighbours. Rounds are at ease as circles.
- **Yarn resists stretching far more than bunching**, and strain counts stretch only. With equal stiffness, discs domed and ruffles folded.
- **Seams.** The last and first stitch of a round are linked, although no yarn runs between them. In joined rounds, shear and bending also cross the join.
- **Chain corners.** Loops of chains get a soft outward spacing from the stitches beside them. Without it the corners of a granny square folded over.
- **Ring and cinch sizes.** A magic ring closes almost fully. A cinch closes to the natural size of its round or one stitch width, whichever is smaller. A quarter stitch width for both, as in the spec, strained the yarn.
- **Flat first.** Pieces that only spread outward settle in their plane for 100 steps before they may bend.
- **Nudges, not guesses.** One stitch graph can take many shapes, and the simulator cannot tell which one is meant. A rule that decided by itself when a piece should lie flat was tried and removed: tuning defaults for one case spoils others. Defaults stay general, and the file says the rest with a cue. `lay` keeps a part flat, `up` and `view` choose the picture. With `lay`, pulling on a stitch in the viewer lifts only the fabric around it.
- **Stuffing** is divided by the part's radius, so `firm` means the same tightness at every size.
- **Cues have limited strength.** An impossible tie or pin strains the yarn and is reported, but cannot tear the model apart.
- **The model frame** is held by turning the model back after every step, which answers the open question about rotation drift.
- **Momentum fades** after 300 steps. Some ruffles otherwise rocked for ever.
- **Bounds** include half a stitch width along the yarn at each end of a row.
- `SimResult` also carries `diagnostics`, and `CompileResult` carries the syntax tree.

## Pictures

- **Two looks.** `model`, the default, is sharp and keeps every stitch and gap visible, for working on a pattern. `preview` shows plump, fuzzy yarn and the V that the legs of a real stitch make, for seeing what the finished piece will look like. The viewer has a switch between them. The shape is the same in both.
- **Light and perspective.** Both have a light from the upper left, shadows and a ground, and no scale bar, because perspective has no single scale. The other views are drawn to scale.
- **Shadows** are kept simple. The nearest yarn to the light is noted on a coarse grid, and the ground shadow is a blurred outline. Both use only operations that agree on every engine.
- **A dark skin** behind the yarn closes the gaps between stitches, because the model draws yarn thinner than it is.

## Tools

- `skein view` needs the key in its address and refuses other origins, because the page can write to the file.
- If the file changes on disk during an edit in the viewer, the version on disk wins. Undo brings the edit back.
- The MCP `path` argument only reads `.skein` files.
- Diagnostics appear below their line in the editor and not on hover, so that phones show them.

## Checked against published patterns

Three free patterns with photos were encoded from their published stitches. Their text and photos are not in this repository. None states a gauge, so shapes and proportions can be compared, but absolute sizes only roughly.

| Pattern | Published | Simulated |
| --- | --- | --- |
| [Beach ball](https://www.planetjune.com/beachball/), June Gilbank | Round, about 7 cm | 6.4 cm wide, 6.0 cm high at the default gauge |
| [Solid granny square](https://jototheworld.com/solid-granny-square-crochet-pattern), Jo to the World | Flat. Sides after rounds 2 to 5, as a share of the last: 0.46, 0.63, 0.83, 1 in light yarn and 0.43, 0.61, 0.79, 1 in medium | With `lay`, flat: 0.46, 0.64, 0.82, 1. Without it, it curls and does not settle within 1,500 steps |
| [Konqui](https://kde.org/fundraisers/yearend2025/thanks_paypal/konqipattern.pdf), Alicia F. Sela, CC BY-SA 3.0 | Pear-shaped head, two legs, tail, arms | The same shapes, once the parts were sewn on by eye from the photo |

What the language could not say:

- **Legs joined into a body.** Konqui's body is worked straight into both legs. A round cannot be worked into another part, so the body starts from its own chain and the legs are sewn on.
- **Starting in the last chain space** of the round before, as the square does. The rounds start one corner later, with the same stitches.

What the simulator gets wrong:

- **Picots.** Konqui's spine is a row of `ch 3, hdc` loops worked back into their own first chain. It can be written with labels, but it strains the yarn by 71% and does not settle. The spine is left out of the comparison.

## Not verified yet

- No pattern has been crocheted and measured. Stitch heights are estimates.
- The Portuguese terms have not been reviewed by a native speaker.
- The small example ball simulates about 0.77 as high as wide, probably too flat. The larger beach ball comes out at 0.94.
