# Decisions

Where iteration 1 departs from its spec or had to fill a gap, and why.

## Language

- **Short repeats.** `inc x6` and `inc around` are accepted without brackets. The spec's examples use this form, but its grammar does not allow it.
- **Several stitches with a target.** `dc 3 in ring` and `hdc 2 in next` put all of them in the one place.
- **`tch N as K` uses up a target**, except in the round worked into a chain ring.
- **`in ring` straight after a chain ring** clears the queue, so the ring's own chains do not have to be skipped.
- **Turning chains in spiral rounds** are an error, except in the first round after a chain ring.
- **A part can start in another yarn** with `color green, mr 6`, and with several yarns the export says which one each part begins with.
- **`color` makes one context per yarn.** Working single stitches into another part is reported as unsupported, although the graph allows it.
- **A cue whose reference no longer resolves** is `E_UNKNOWN_REF` with severity `warning`, and the cue is dropped. The spec asks for both the code and the promise that cues never make a pattern invalid.
- **Added codes:** `E_VERSION` (newer file), `E_UNSUPPORTED` (listed in the spec's prose), `E_LIMIT` (more than 200,000 stitches) and `W_UNKNOWN_SITE`. The language cannot produce the last one yet, so it has no file in `examples/broken/`.
- **Joined pieces.** `R0: on leg[1].R4, ch 3, on leg[2].R4` only says what the next round is worked into, so every rule about rows holds from there on. Its count is what it offers, not what it makes. A single run of chains between two pieces is worked on both sides, as crocheters do. Any stitch can be used that nothing has been worked into yet. That one rule covers legs, straps, ears and the two lobes of a heart. A round across several flat pieces takes them all from the right side, because the pieces can have an odd and an even number of rows, and a garment has one outside.
- **`in ch 3`** counts back from the hook, as patterns do. Labels could name one such chain, but not a repeated one.
- **Granny square.** Rule 2 worked as written, so there is no special case. The example is a solid square, because the spec's rules make chain spaces the only way to reach a gap.

- **Sizes are settled right after the line is read.** `60/68/76` becomes the number for the size in hand before anything else sees it, so every later step works on a pattern of one size. The chosen size is written in the file (`make M`), so a shared link or a saved copy carries it.
- **A stitch into a row further down covers the next stitch.** It keeps both: where it goes in, for the yarn and the chart, and what it covers, for the fabric. Under a chain lies the stitch it skips, which is how mosaic crochet finds its place.
- **Numbers to choose** (`input`) are adjustable constants, and not a programming language. Everything is settled when the file is read, so the simulator, the charts and the views never see a sum. There are no conditions and no loops: a count of 0 leaves things out, `row` writes rows that differ, `to` spreads the shaping, `as` repeats rows.
- **An input always has a range**, so that every choice can be checked. `check` tries both ends and steps between, in every size, and names the choice a row fails for. A pattern to measure that only works at its first values is the main risk of the feature.
- **The choice is written in the file**, as `make` on the input's line, like the size. A shared file carries it, the value the pattern began with stays, and choosing is not counted as changing the pattern.
- **Measurements stand at the top of the overview, right above the start, until the first stitch.** There is no separate step to ask for them: it would show the same thing twice. Once the work has begun they are with the finished size, out of the way, because changing them then changes rows already made.
- **Lengths and counts are kept apart.** `stitches`, `rows`, `width` and `height` go between them with the gauge, and a length used as a count is an error. A count that is not whole is an error too, and not rounded silently: the pattern says how to round.
- **Sums stand in braces inside rows**, because `-`, `x`, `/` and brackets all mean something else there. In `let` and `input` lines they are bare.
- **`to` is replaced by plain stitches, increases and decreases** before anything else sees the row, so the written pattern and Make show what to work. Rows of one line that come out alike are merged into a range again.

## Simulator

- **Bending is not a distance spring.** A spring between stitches two apart has no stiffness against a small crease, so flat pieces buckled. Bending now measures how far a stitch stands out of the surface through its neighbours. Rounds are at ease as circles.
- **Yarn resists stretching far more than bunching**, and strain counts stretch only. With equal stiffness, discs domed and ruffles folded.
- **Seams.** The last and first stitch of a round are linked, although no yarn runs between them. In joined rounds, shear and bending also cross the join.
- **Row ends** are sites, `row-start` and `row-end`, with one place for each row. How many stitches go into a row of dc is up to the pattern, as it is on paper. A side is named by where the work comes to next, not as left or right, because those swap with every turn. A border starts in the plane of the piece it goes around, and is level there however far each row end is from the start.
- **Notes** stand between rows as text of their own, in the language of the file. They are steps in the work view, because that is when they matter, and they never change the model. What the model needs to know has a cue.
- **Bands.** A round along one edge of a piece worked in rows bends that piece into a ring, and so does a `sew` cue between two of its rows. Without the seam the ends stay open, which makes a slit.
- **Chain corners.** Chains get a soft outward spacing from the stitches beside them. Without it the corners of a granny square folded over. They stand out as a loop only where the stitches on both sides are worked into one place. Everywhere else they stay level with the row: a loop at every chain space turned a round of petals inside out.
- **Ring and cinch sizes.** A magic ring closes almost fully. A cinch closes to the natural size of its round or one stitch width, whichever is smaller. A quarter stitch width for both, as in the spec, strained the yarn.
- **Pieces under one round** are found from the anchors alone. Stitches of different pieces that the round takes one after the other lie side by side. The pieces start out standing next to each other, and the outline of both turns into a circle over a few rounds.
- **Rows** start out evenly spaced, like rounds, and the diagonals know when a stitch stands beside a taller one. Before that, two increases side by side folded a flat piece, and rows of alternating sc and dc shrank to a quarter of their width.
- **The written pattern** puts safety eyes and stuffing before the closing of the part that shuts them in, not under finishing, where the spec had them. Nobody can stuff a closed ball.
- **Yarn** is estimated from the stitches: 3.2 stitch widths around each top and 4.85 row heights for each leg of a one-row stitch. Two published figures fix these numbers: 1.8 inches of worsted for an sc ([Shiny Happy World](https://www.shinyhappyworld.com/2014/03/how-much-yarn-do-i-need.html)), here at an assumed 6 mm stitch, and 1.89 against 2.39 square inches per gram for sc and dc ([Interweave](https://interweave.com/article/knitting/yarn-usage-knitting-vs-crochet-experiment)). Both were read from search results, as the pages could not be opened. Each piece gets 30 cm for its tails, and a tenth is added. Expect it to be off by a quarter either way.
- **The work view** holds the piece by the stitch in hand: the hook moves from right to left, and the current row is on top. A flat circle faces the eye, and a round with a wall is seen from above. The whole round decides which, so the view does not flip halfway. Pieces that are not in hand stay out of the picture until the finishing.
- **Post stitches** are a site and not a kind, as the spec asked: `fpdc` is `dc` at `front-post`. They start 0.3 of a stitch down the post they go around and stand 0.4 of a stitch width out of the fabric, so ribs form by themselves. Both numbers are judged by eye.
- **Cables** go back to skipped stitches with `in skipped`. The tops of crossed stitches stand in a row like any others and only the posts cross, so the graph needs nothing new but which one lies in front. The simulator takes the fabric as if the stitches were not crossed, and lets the posts lean in it. A post that leans reaches less high, but it is never shorter than its row, because loops that go far are drawn up longer.
- **The colour map** in the work view shows this row and those below it as squares. It lies as the work does in the hands, so on the wrong side it shows the picture from the back.
- **Colour charts** (`grid`) are strings with one character for each stitch, because that is how a chart looks as text, and people and assistants can read and draw it. Which line a row takes, and from which side it is read, follows from the rows, so nobody has to mirror every second line by hand. The first row that uses a chart sees it from the front. The written pattern spells out the colours of every row.
- **Flat pieces in rows** are shown with the foundation at the bottom and from the right side, like charts and photos. The right side is the one a chart, a cable or a raised stitch is made on.
- **A round that ends with `leave` stays open** over the stitches it leaves: its last stitch is not beside its first, and it curves as if it went on. With `close`, or with fewer than two stitches left, it is shut as any other round.
- **Bobbles, popcorns and puffs** are clusters with a side to stand out on. They take the height of the row they are in, because a dc bobble among sc bends its legs until it fits. A bobble or popcorn is drawn as a ball that reaches over the rows above and below, and one made between two others comes to lie in front of them. Eyes and beads sit on top of the ball. Both looks draw its legs.
- **Clusters** are one stitch for the simulator, and only the pictures show their legs.
- **Picots** are kept apart from the fabric around them: they have no faces, add no height and do not stand up like a turning chain.
- **Flat first.** Pieces that only spread outward settle in their plane for 100 steps before they may bend.
- **Nudges, not guesses.** One stitch graph can take many shapes, and the simulator cannot tell which one is meant. A rule that decided by itself when a piece should lie flat was tried and removed: tuning defaults for one case spoils others. Defaults stay general, and the file says the rest with a cue. `lay` keeps a part flat, `up` and `view` choose the picture. With `lay`, pulling on a stitch in the viewer lifts only the fabric around it.
- **Stuffing** is divided by the part's radius, so `firm` means the same tightness at every size. Parts joined by one round are one bag with one pressure.
- **Cues have limited strength.** An impossible tie or pin strains the yarn and is reported, but cannot tear the model apart.
- **Rounds drift only when asked.** Single crochet in a spiral moves sideways by a part of a stitch in every round, and patterns count on it: a toy with two bumps over three feet had them five stitches further along after 24 rounds. The model has no such drift of its own, because the published examples were placed without it. `slant body 0.25` gives it to one part.
- **A flat seam follows `turn`.** `sew … flat … turn 90` lays the doubled edge up the column, over the fabric, and the written pattern says that it is sewn on upright. Before, only the starting pose turned, and the seam stayed along the row.
- **A model that stands on its head is turned over one fixed axis for pictures**, and then by the small angle that is left. The shortest turn from top to bottom goes a different way for every small lean, so an angle of `view` could show the front one time and the side the next.
- **The model frame** is held by turning the model back after every step, which answers the open question about rotation drift.
- **Momentum fades** after 300 steps. Some ruffles otherwise rocked for ever.
- **Bounds** include half a stitch width along the yarn at each end of a row.
- `SimResult` also carries `diagnostics`, and `CompileResult` carries the syntax tree.

## Pictures

- **Patterns with errors** are drawn up to them: each part up to its first bad row, without the parts that stand on what is missing. The viewer does this for a file that arrives with errors. While someone types, it keeps the last good version, because the model would jump with every key.
- **A part after a row** is cut from the pattern and solved again, open and without its stuffing, because the photos in a pattern show the work at that moment. A slice of the finished model would already have its later shape.
- **Two looks.** `model`, the default, puts the sign of each stitch from crochet charts in its place: a cross for sc, a T for hdc, one slash more for each step up from dc, an oval for ch and a dot for slst. Whoever crochets knows them already, and an increase shows as a V by itself. A thin line gives the order of work, and light fabric behind hides the far side. `preview` follows the yarn itself. The viewer has both, and a third, `Clear`: one plain bar for each stitch and one for its top, without fuzz or signs, which is the easiest to count. Make begins with it. The shape is the same in all.
- **The path of the yarn** (`render/tubes.ts`) is one strand for each piece. For every stitch it goes down behind, through the stitch below, up in front as two legs, around the post once for each yarn over, and forward into the V on top. The points are given in the frame of the stitch, so the strand follows any shape, and which points there are depends on the pattern alone. It is a drawing on top of the simulated shape and not simulated itself, so strands may cut into each other where the fabric is tight.
- **Colours for the kinds of stitch** (`--color stitch`) are an option, because the yarn's own colour matters more most of the time. The signs do not depend on them.
- **Light and perspective.** Both have a light from the upper left, shadows and a ground, and no scale bar, because perspective has no single scale. The other views are drawn to scale.
- **The preview is painted and not drawn.** Core has a small painter with a depth map, round shading and soft shadows, and packs the result as a PNG inside the SVG. Vector strokes could not shade a round strand, and made files of 8 MB and more. It uses only operations that agree on every engine. The other views are still vectors.
- **Accessories** (`eye`, `bead`, `cut` with `glue`, `embroider`) are only pictures and lines in the written pattern. They weigh nothing and do not touch the fabric. Core turns them into triangles, so pictures and viewer show the same thing. A flat glued shape stays flat, also on a curved surface. The pupils of googly eyes hang down.
- **Fabric behind the yarn** closes the gaps between stitches: dark in the preview, as between real loops, and a light tint of the yarn behind the symbols.

**Symbol charts** are checked in two ways. The tests read each chart back from the positions of its signs and compare it with the stitch graph. And readers who had never seen the patterns wrote them out from the picture, which showed what a test cannot: joins drawn on the wrong stitch, a crowded beginning of rounds, and a motif drawn as in a mirror. The last reading got every stitch, direction and count of three charts right. The signs follow the descriptions of [Yarnspirations](https://www.yarnspirations.com/how-to-read-crochet-chart-symbols.html), [Crochet Kim](https://crochetkim.com/crochet-symbols-charts/) and [Lion Brand](https://www.lionbrand.com/pages/how-to-crochet-chart). No agreed sign was found for extended and crab stitches, so those are this program's own, and the key explains them.

**Crab stitch** goes back along the row before without a turn, so the same side stays in front. The simulator treats it as the same row made forwards.

## Tools

- `skein view` needs the key in its address and refuses other origins, because the page can write to the file.
- If the file changes on disk during an edit in the viewer, the version on disk wins. Undo brings the edit back.
- The MCP `path` argument only reads `.skein` files.
- Diagnostics appear below their line in the editor and not on hover, so that phones show them.

**Sharing.** A link holds the whole pattern. Measured: bear 0.5, octopus 0.7 and Konqui 1.3 thousand characters, and a blanket with a picture of 150 by 200 stitches 2.0 thousand. That is short enough, so there is no server for short links.

## The app

- **One app for everybody.** It has no levels, modes or paths for kinds of people, and never asks how much somebody knows. What is on screen depends on what somebody is doing, and never on who they are. Detail sits one tap behind the thing it belongs to: the way to make a stitch behind its name, a round's note on the round.
- **The library is the front door.** People have several patterns on the go, so the app opens on theirs, with how far each is, and one way to add more: a file, pasted text, or a file dropped on the page. An example becomes one's own with the first change or stitch. Changes, progress and notes stay in the browser, and every pattern can go back to how it came.
- **A pattern has three views**: overview (what it is and takes), make (stitch by stitch) and read (text, chart, counts). They are the same on a phone and on a wide screen, with the model beside them.
- **The pattern file is behind the pattern**, under `More`. Files are mostly written by assistants, from outside, so the app is for looking at a pattern and crocheting with it. The file view keeps the editor, the format help and `Pull into shape`, which writes a `pin` into the file. The dialog for adding a pattern says where patterns come from, and copies the description of the format for an assistant.
- **No difficulty and no time estimate.** Neither can be told from a file. A card says how many stitches there are.
- **Names are written out** until somebody asks for abbreviations. The terms follow the language of the browser until they are chosen.
- **Make is a running list.** One row at a time without its neighbours left people without a sense of where they were. The list shows what is made, the open row and what comes, and the open row always rests in the same place. The model and the keys never move: only the list does.
- **Four keys of one size**: a stitch back and forward, a row back and forward, with the next stitch under the thumb. `Round back` goes to the start of this round first and then to the one before. After `Round done`, going back leads to the exact stitch it was tapped at, and after a jump there is a way back to the stitch left behind.
- **One tap is one stitch**, also in a chain, an increase or a corner. Taking a block at once lost the place inside it. A block stays together on the screen, and the stitch in hand stands out in it. The number beside it is how many stitches of the row are made: 0 at its start, and the count of the row only after the last one, so the stitch in hand is not counted before it is made. The counts of a repeat and of a run of the same stitch go the same way: the times and stitches that are done. The last number is the count of the row; chains that do not count are counted along and named beside it.
- **A hand-held piece shows only what is made.** Each row is solved by itself as it is after that row, because a slice of the finished model has its later shape. The next row is solved ahead of time.
- **Everything is said once.** Where two forms of the same thing are useful there is a switch and not both: the rows are in symbols or in words (symbols until somebody changes it), the way there is a small shape and not also a percentage. In symbols, only what a symbol cannot say is written beside it, such as `in the ring` or `first skip 2`.
- **A row in words is a list and not a sentence.** Each instruction has a line, a repeat, and what is worked in one place, is a block with its lines inside, to any depth, and what is in hand is marked. A skip or a change of colour has a line too, marked together with the stitch it belongs to. Core takes the row apart (`phrases`), so the screen never has to read its own text.
- **A row in symbols has the same blocks as in words.** Both are drawn from `phrases`. A repeat is drawn once, in a frame with its count, and fills up again each time around; what is worked in one place has a frame of its own; skips, turns and yarns have a sign. More than four of the same are one sign and a number, in every row, so a wide row stays readable on a phone. Signs, numbers and arrows are centred on one line, and the count of a repeat has a column of its own.
- **The flat chart is the printed one, coloured in.** Both draw what `inkOf` gives. In Make a stitch takes the colour of its yarn when it is made, the chart stays upright and moves to the work, and a tap goes to a stitch. It is laid out in the background, because a large piece in rounds takes seconds.
- **Sides are unrolled in a flat chart on purpose.** Rounds that no longer grow have no room around a circle, so they are drawn as rows below it, with a dotted line that leads there. Up to four such rounds stay in the circle, as in a leg or an ear.
- **A double tap takes a whole set.** After the first stitch of a run, a group, an increase or a repeat, a second quick tap on the key that goes on takes all of it, and each further tap the next larger set that begins there: `sc 3`, then one time around `[sc 3, inc]`, then all of its times. A single tap is not held back to wait for a second one, so the first stitch counts at once. Because quick taps to catch up look the same, the way back to where they began is offered. The keys of a keyboard or pedal stay one stitch each, since a held key repeats.
- **A step shows its place.** Eyes, beads, seams and embroidery turn the model until their place is in front, and a tap on the step does it again. A step that joins pieces names each of them, with its stitches, in symbols and in words.
- **Printed pages are designed, and are what the printer gets.** The viewer lays out whole pages of a real paper size and shows them beside the choices. The paper stays white: colour is in line art from crochet charts (an edging of shells, chains), with nothing behind the picture, because pages filled with colour soak, streak and use up ink. Plain has none of it. Cards of different sizes and shapes to colour in were tried and dropped: small paper does what cards did. Each page carries the name of the app.
- **The camera stays outside the yarn.** Closer than about three stitches it would cut the fabric open.
- **What is chosen once stays out of the way.** The look of the model (`Realistic`, `Simple`, `Symbols`, and while making a flat `Chart`) is behind the view button, and the switch between symbols and words is one button that shows the other form.
- **Buttons carry a symbol and no text**, with the name for screen readers and as a tooltip. Text stays where the words are the content: views, choices, names of stitches, and menus. The four keys are arrows that go the way things move: up and down through the rows, left and right along the stitches.
- **An arrow stands over the stitch in hand**, as large on every piece, because the stitch itself can be a few pixels wide. The rest of its row fades into the background in its own yarn colour. A loud colour for it looked like another yarn.
- **A flat row is held by half of its length and the four rows below it.** Single stitches at the end of a row, or in a fan, lean every way and turned the whole piece over.
- **A large piece settles in fewer pictures.** The next one waits until the last is on the screen and leaves time for taps, and above 5,000 stitches the yarn has fewer sides.
- **Yarn is three smooth plies, not a cloud of hairs.** Loose fibres cut out pixel by pixel looked frayed at every size. **Yarn takes up room.** Loops first move apart a little, and where strands still meet they are pressed flat against each other, halfway between them, and stay full on the other sides. Moving them further apart instead makes a mess of the stitches, and thinning them all around opens gaps. The solver's worker lays the yarn once the shape is there, so the screen never waits for it. The plies are kept faint, so that each strand reads as one, and fine fibres are only shading, which fades where they are smaller than a pixel. The light is that of a room, with a soft shadow. Gaps in fabric that is not stuffed are open.
- **The design comes from crochet itself.** Rows are lines of chart symbols, a made stitch keeps its symbol on a tile in the colour of its yarn, and a piece is a small shape with a bar for each row, which is also how far it is. Each pattern stands on the colour opposite to its yarn (`stage.ts`), so the model always stands out, and the library is a blanket of those squares. Three designs were drawn by separate assistants before one was built from the best of them.
- **A pattern says who made it and what its licence allows.** `author`, `license` and `source` in the header are shown with the name: on the card in the library, on the Overview and on printed pages. A licence with a known name is drawn as symbols for what it allows, with the sentences behind a tap.
- **A licence informs and does not lock.** A file on somebody's own device is theirs to change, and a lock on text is no lock. The licence matters when a pattern leaves: sharing and saving say what it asks, and a changed copy of another person's pattern says so, in an `adapted` line, before it goes. Whoever says that they are the author is asked no more.
- **The format is explained on pages of its own**, built from `docs/`: a guide for people, the reference, and a page for assistants, each also as plain text. What the app copies for an assistant is a short request with the address, so that an assistant always reads the current pages. An assistant without tools sees its work through `Copy a report`, which the person pastes back.
- **An assistant runs the tools before it hands a file over.** The page for assistants makes that the rule, and a skill makes it easy: instructions, the documentation and the command line tool as one file with a WebAssembly rasteriser, which runs on Node without installing anything. The build puts it beside the documentation as `skein-skill.zip`. Pasting a report back is only for assistants that cannot run code. Tools on a server, behind an MCP server, can come when there is a server.
- **Each making of a pattern is an entry of its own.** `Make another` begins the same pattern again, with its own progress, notes, photo, dates and name, and the Overview lists all that were made of it. What is finished moves to a shelf of its own, with its photo on the card. The library has no other shelves.
- **A newer file takes the place of an older one.** A file with the name of a pattern that is already there asks whether to replace it or to keep both. Progress and notes are kept by step, so they stay.
- **Patterns are in the large store of the browser**, one record each, with the photos. Progress, notes and settings are small and stay in the small one. Other tabs are told of every change. Nothing was moved over from earlier versions, as there were none in use.
- **The app can be installed**, and then opens without a connection and takes `.skein` files from the device. A worker keeps the files of the build: those with their content in their name are served from there, and all else is fetched first, so that a new version shows as soon as there is a connection.
- **Patterns that test the program are not for the public shelf.** Among them are the bear head and the little cat. They show under their own heading in development, on the Pages site (`VITE_SHELF=all`), and in a browser where `skein.shelf` is set to `all`, as the checks do.
- **Examples from other people carry their licence.** Only patterns in the public domain or under a licence that allows it are in the repository, each with its author, licence and source.
- **The examples stand under headings of what they are**: toys, flowers, things to wear, bags and cushions, squares and blankets, lace and mats. With dozens of them one long list says little, and headings need no search and no tags. A pattern goes in only if its picture shows what the book describes.
- **A round behind petals is drawn outside them in the chart**, and a line of text says so. On top of each other the rounds of a rose cannot be read.
- **Holes in lace stay open in every picture.** Only stuffing fills the gaps between the loops, on the command line as in the app.
- **No search.** The app is small enough to find things where they are.
- **A stitch in the guide opens a search for videos** and not one video, since those come and go. Only the name of the stitch leaves the browser, and only on a tap.
- **A mistake in the file never closes the app.** A test cuts and breaks every line of two examples, and a guard around the pattern leads back to the library. Text that is not in the format is refused when it is added, with the reason.
- **The design was reviewed again by three assistants** that only saw the screen: one with a phone, one for the looks and one with hard patterns. What is left from them is in the TODO.
- **Reviewed by people who only saw the screen**, played by assistants: three before the new layout, three after it, and two who went through a list of wishes on a phone and a laptop and wrote down where they looked first. In the last review every wish was found at the first or second look. What it found is corrected: round notes are listed in the overview, cards always show the finished piece, large charts open whole, and warnings are told in place.

## Checked against published patterns

Seven free patterns with photos were encoded from their published stitches. Their text and photos are not in this repository. None states a gauge, so shapes and proportions can be compared, but absolute sizes only roughly.

| Pattern | Published | Simulated |
| --- | --- | --- |
| [Beach ball](https://www.planetjune.com/beachball/), June Gilbank | Round, about 7 cm | 6.4 cm wide, 6.0 cm high at the default gauge |
| [Solid granny square](https://jototheworld.com/solid-granny-square-crochet-pattern), Jo to the World | Flat. Sides after rounds 2 to 5, as a share of the last: 0.46, 0.63, 0.83, 1 in light yarn and 0.43, 0.61, 0.79, 1 in medium | With `lay`, flat: 0.46, 0.64, 0.82, 1. Without it, it curls and does not settle within 1,500 steps |
| [Konqui](https://kde.org/fundraisers/yearend2025/thanks_paypal/konqipattern.pdf), Alicia F. Sela, CC BY-SA 3.0 | Pear-shaped head, body worked onto two legs, tail, arms, spine, googly eyes, foam antlers, stitched mouth | All of it, once the parts were placed by eye from the photo. The yarn stretches by 12% at most |
| [Octopus](https://jototheworld.com/crochet-octopus-pattern), Jo to the World | Egg-shaped head, eight stuffed legs, hat, eyes | The same shapes. The legs hang more steeply than in the photo |
| [Ripple blanket](https://jototheworld.com/easy-ripple-blanket-crochet-pattern), Jo to the World | 91 stitches are 30 inches wide, so a swatch of 41 is 34 cm | 32 to 34 cm, with waves in the same places. It narrows a little toward the last row |
| [Daisy coaster](https://jototheworld.com/daisy-flower-coaster-crochet-pattern), Jo to the World | Flat, twelve petals and twelve scallops | Flat, with twelve petals of three legs. The scallops are uneven |
| [Heart](https://jototheworld.com/crochet-heart-pattern), Jo to the World | Heart-shaped, 28 stitches at its widest, two lobes | A heart, once rows could go on from part of a row. Its border is left out |

The last four were tried after the simulator was finished for the others, to see whether it had been tuned to them. The octopus needed no change. The daisy showed the fault with chain spaces described above. The ripple showed that the fabric had a hole under every decrease, which the pictures and the stuffing now cover.

What the language could not say:

- **Starting in the last chain space** of the round before, as the square does. The rounds start one corner later, with the same stitches.

What the simulator gets wrong:

- **Petals on long chain loops**, such as `[sc, ch 5, skip 1] x6` with a group in each space, can fold over the middle.
- **Uneven joined pieces.** Among 73 generated tests of two to five joined pieces, about one in four stretches the yarn past 15%, mostly where a round starts in the middle of a piece, and one did not settle. The report says so in each case.

## Not verified yet

- No pattern has been crocheted and measured. Stitch heights are estimates.
- The Portuguese terms have not been reviewed by a native speaker.
- The small example ball simulates about 0.77 as high as wide, probably too flat. The larger beach ball comes out at 0.94.
