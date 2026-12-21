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
- **Stuffing** is divided by the part's radius, so `firm` means the same tightness at every size.
- **Cues have limited strength.** An impossible tie or pin strains the yarn and is reported, but cannot tear the model apart.
- **The model frame** is held by turning the model back after every step, which answers the open question about rotation drift.
- **Momentum fades** after 300 steps. Some ruffles otherwise rocked for ever.
- **Bounds** include half a stitch width along the yarn at each end of a row.
- `SimResult` also carries `diagnostics`, and `CompileResult` carries the syntax tree.

## Tools

- `skein view` needs the key in its address and refuses other origins, because the page can write to the file.
- If the file changes on disk during an edit in the viewer, the version on disk wins. Undo brings the edit back.
- The MCP `path` argument only reads `.skein` files.
- Diagnostics appear below their line in the editor and not on hover, so that phones show them.

## Not verified yet

- No pattern has been crocheted and measured. Stitch heights are estimates.
- The Portuguese terms have not been reviewed by a native speaker.
- The simulated ball is flatter than a real one is likely to be: about 0.77 as high as wide.
