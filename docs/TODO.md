# To do

The order within a section is the order of priority. Finished work is deleted here, because the commit history and `DECISIONS.md` keep it.

Skein is an interface for patterns that exist. People and assistants write the pattern files from outside, with its tools to help. It does not read other formats, and does not aim to design patterns.

## Next

1. **Pictures in the stitch guide**: basic stitches show the loops on the hook after each step. Hands, the magic ring, increases and decreases are only in words, with a search for videos. The drawings need somebody who crochets to check them.
2. **Counting by voice** waits for speech recognition that runs on the device; browsers do not pass on the volume keys.

## Language

- Corner-to-corner blanket charts, where a cell is a block of stitches. The blocks grow diagonally, which neither the simulator nor the symbol chart can lay out yet.
- Loop stitches.
- Inputs in inches. They are in cm or mm for now, and the app shows the finished size in both.
- Inputs that are a choice from a list (a collar or none, one of three edgings), and parts that are left out by one. A yes or no can only set a count to 0 for now.
- Sums in `x` of a part (`part leg x{legs}`), and cues for each copy.
- Comparisons in sums (`if`), for shaping that changes its kind with the measurements.
- `to` inside a repeat, and with a stitch pattern instead of one plain stitch.
- A yarn's colour or weight as something to choose in the file.
- `on` for parts made `x2`.
- Rows for some sizes only have to be left out with an empty range, such as `R7-R6/7/7`, which is hard to read.

## Written pattern and tools

- The signs of symbol charts follow published descriptions. They have not been compared with the drawings of the Craft Yarn Council.
- The symbol chart in Read has its own thin lettering, small on a laptop, and a white page in dark mode. Its notes and key should be text of the app.
- Stuffing is a step just before a piece closes, when the opening may already be too small for it. It should come while a hand still fits, with a second one to top up.
- Text and symbol chart together on a wide screen.
- Stitch counts of all sizes side by side.
- Stitch counts beside the lines of the file.
- Who a hat or garment fits, which a pattern cannot say yet.
- Portuguese terms reviewed by a native speaker, and Brazilian terms.
- glTF export of the model.

## Library

Ideas from the brainstorm of the library, not yet chosen between:

- A shelf of what to make next, and tags once there are many patterns.
- All patterns, notes and progress in one file, to move to another device or to keep safe.
- A pattern opened from an address (`?url=`), and collections: a list of patterns that anybody can publish.
- The installed app is offered by a button only where the browser hands that over (Chrome, Edge). On an iPhone it is `Add to Home Screen` in the menu of Safari, which the app does not explain yet. Opening `.skein` files from the device works in Chrome and Edge on a computer.
- A link in plain text that an assistant can write, so that its file opens with one tap. Shared links are compressed, which needs code.
- The card of a pattern keeps its old picture after a newer file took its place, until the pattern is opened.
- A shopping list across patterns.
- Author, licence and source changed from the Overview, without the pattern file.
- `Save as a file` on a library card does not yet ask about changes, as `More` does.
- The documentation pages use the fonts of the device, and not the one of the app.

## Viewer

- See-through patches in the yarn on a phone, close up: the likely cause is fixed, but it could only be tried without a graphics card.
- `export --format html` still makes the older plain page, without the designs of the viewer.
- Panels that can be made wider.
- The app itself in Portuguese. Only patterns and the stitch guide are translated.

## Simulator and pictures

Good enough to work with. Improve it when a real pattern needs it, with a general rule.

- Patterns in the public domain that were written down but do not show well yet: a tam-o'-shanter of 1918, whose crown ruffles where 224 stitches are gathered into 112 and whose band needs 16 ties; a scalloped edging of 1883 (in the examples as a test pattern), whose 11 stitches on a loop of 5 chains come out as lumps; and Dillmont's close shell stitch, which is worked one way with the thread cut after each row, which the format cannot say.
- Not in the language yet, found while writing down published patterns: stitches into the free loops that `blo` or `flo` leave (flippers, legs), a slip stitch into a finished piece, a row through two layers at once, a puff whose first leg has no yarn over, and a decrease whose legs go into chains just made.
- Found while writing down 36 patterns from old books, and not in the language: a picot or a change of colour inside a group, a ring made in the middle of a row, stitches taller than `dtr`, neighbouring stitches that share a base (wedge and star stitch), and rounds that are turned.
- Petals and picots on chains strain the model more than yarn goes, up to 39% in the picot flower. They look right, but the model is too stiff there.
- `lay` on a tube collapses it. Chains skipped at the start of a round, and leaves worked along a chain in `R0`, crumple.
- Petals on long chain loops can fold over the middle.
- Chenille and velvet yarn are drawn like smooth yarn. A toy in plush yarn has thick, blurred stitches that close the gaps between them.
- A round that goes on from part of another with the same yarn, as where a head splits in two, is a part of its own: its rounds count from 1 again, and the part before it says `Fasten off`.
- Rounds that begin in the middle of a joined piece stretch the yarn.
- Parts pass through each other, and nothing rests on the ground: the octopus stands on tiptoe.
- In crowded places, such as the middle of a cluster, 1 to 3% of the yarn still lies inside other yarn. Pieces of about 9,000 stitches or more only press it flat, and do not move the loops first.
- Loops (`blo`, `flo`) make no ridge in the shape or the yarn. Only their symbol shows them.
- A turning chain that counts as a stitch is drawn as that stitch, and not as chains.
- The model view of a very large piece (8,000 stitches) is a 13 MB SVG.
- A four-legged animal as an example, in place of the cat on two legs.

## Trust

- Sizes and yarn are only compared with published figures. Patterns that state a size, a gauge and the yarn they take are the best check.
