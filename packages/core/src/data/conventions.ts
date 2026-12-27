/**
 * Terms and phrases of the written export. Adding a language means adding an entry here
 * and a column of abbreviations to the stitch table. `{x}` marks a value filled in by the exporter.
 */
export interface Convention {
  id: string;
  title: string;
  /** Spelled-out names for the abbreviations key. Missing ones fall back to the canonical kind. */
  names: Record<string, string>;
  phrases: Record<PhraseKey, string>;
}

export type PhraseKey =
  | "materials" | "abbreviations" | "finishing" | "yarn" | "yarnNeed" | "yarnBalls" | "yarnLittle" | "stuffing" | "needle" | "marker" | "finishedSize" | "finishedFlat" | "hook" | "gauge" | "make" | "copyOf"
  | "start" | "round" | "rounds" | "row" | "rows" | "roundWord" | "rowWord"
  | "stitch" | "times" | "inc" | "incName" | "dec" | "decName" | "tog" | "togMany" | "togName"
  | "inMagicRing" | "inNext" | "toSpace" | "inSpace" | "inRing" | "inStitch" | "inLabel"
  | "bobble" | "bobbleName" | "popcorn" | "popcornName" | "puff" | "puffName" | "frontPost" | "backPost" | "frontPostName" | "backPostName" | "backLoop" | "frontLoop" | "repeat" | "aroundRound" | "aroundRow"
  | "asRows" | "skip" | "leave" | "join" | "color" | "startColor" | "turn" | "noTurn" | "countsAs" | "close" | "fastenOff"
  | "stuffLight" | "stuffMedium" | "stuffFirm" | "sew" | "sewFlat" | "sewUpright"
  | "placeRow" | "placeStitch" | "placeRange" | "placeLabel"
  | "placeSide" | "placeOtherSide" | "placeEnds" | "placeUnder" | "onto" | "ontoOne" | "ontoRow" | "ontoStart" | "ontoBack" | "inChain" | "inSkipped" | "inSkippedFront" | "inSkippedBehind" | "inYarn"
  | "chartRounds" | "chartBehind" | "chartUnrolled" | "chartAllUnrolled" | "chartRowsOdd" | "chartRowsEven" | "chartBorrowed" | "size" | "chartAsMade" | "chartSide" | "chartSpiral" | "chartSpace" | "chartRing" | "chartBelow" | "chartCrab" | "chartCrabFlat" | "chartCrabRow" | "chartSideCrab" | "chartSideCrabToo" | "chartLoose" | "chartLooseRounds" | "chartIntoChain" | "chartIntoRing" | "chartInc" | "inBelow" | "inBelowOne"
  | "eyes" | "googlyEyes" | "beads" | "cuts" | "fixEye" | "fixBead" | "glue" | "embroider"
  | "stKey" | "stName" | "roundKey" | "roundName" | "spaceKey" | "spaceName" | "loopKeyBack" | "loopNameBack" | "loopKeyFront" | "loopNameFront";

const english = {
  materials: "Materials", abbreviations: "Abbreviations", finishing: "Finishing",
  yarn: "Yarn: {name}, {weight}, {color}", yarnLittle: ", a little, to embroider with", stuffing: "Stuffing", needle: "Blunt yarn needle, to sew and to hide the ends", marker: "Stitch marker, or a bit of other yarn, for the start of each round", finishedSize: "Finished size: about {cm} cm ({in} in)", finishedFlat: "Finished size: about {cm} cm ({in} in), flat", yarnNeed: ", about {m} m ({yd} yd)", yarnBalls: ", or {g} g (balls of {ball} g: {n})", hook: "Hook: {mm} mm", make: "{part} (make {n})", copyOf: "{part} {i} of {n}",
  asRows: "{label}: repeat {rows}",
  start: "Beginning", round: "Rnd {n}", rounds: "Rnds {a}-{b}", row: "Row {n}", rows: "Rows {a}-{b}", roundWord: "round", rowWord: "row",
  stitch: "{st} {n}", times: "{st} {n}", inc: "inc", dec: "dec", tog: "{st}{n}tog", togMany: "{tog} {n}",
  inMagicRing: "{items} in magic ring", inNext: "{items} in next st", toSpace: "{st} to the next ch-sp", inSpace: "{items} in next ch-sp", inRing: "{items} in ring",
  inStitch: "{items} in st {i} of {row}", inLabel: "{items} in marked st \"{label}\"",
  bobble: "{n}-{st} bobble", bobbleName: "{n} {st} into one stitch, closed together as one", popcorn: "{n}-{st} popcorn", popcornName: "{n} {st} into one stitch, then take out the hook and pull the last loop through the first of them",
  puff: "{n}-{st} puff", puffName: "{n} half-made {st} with long loops into one stitch, closed together as one",
  frontPost: "fp{st}", backPost: "bp{st}", frontPostName: "{name} around the post, from the front", backPostName: "{name} around the post, from the back",
  backLoop: "{item} blo", frontLoop: "{item} flo", repeat: "{items} x{n}", aroundRound: "{items} around", aroundRow: "{items} across",
  leave: "leave remaining sts unworked", color: "change to {yarn}", startColor: "with {yarn}", turn: "turn", noTurn: "do not turn", countsAs: "{chains} (counts as {st})",
  close: "Cut the yarn, thread it through the last round and pull tight to close.", fastenOff: "Fasten off.",
  stuffLight: "{part}: stuff lightly.", stuffMedium: "{part}: stuff.", stuffFirm: "{part}: stuff firmly.",
  sew: "Sew {part} to {place}.", sewFlat: "Sew {part}, flattened, to {place}.", sewUpright: "Sew {part}, flattened and upright across the rows, to {place}.",
  placeRow: "{word} {n} of the {part}", placeStitch: "{word} {n} of the {part} at stitch {i}",
  placeRange: "{word} {n} of the {part} from stitch {i} to {j}", placeLabel: "the {part} at marked stitch \"{label}\"",
  placeSide: "the row ends along the side of the {part}", placeOtherSide: "the row ends along the other side of the {part}", placeEnds: "{place}, rows {a} to {b}", placeUnder: "the other side of the {ch} at the start of the {part}",
  onto: "{label}: join the pieces. The next round goes around {items} ({count})", ontoOne: "{label}: join the yarn. The next round goes around {items} ({count})", ontoRow: "{label}: join the yarn. The next row goes across {items} ({count})", ontoStart: "{word} {n} of the {part}, starting at stitch {i}", ontoBack: "the other side of the {ch}", inChain: "{items} in ch {n} from hook",
  inSkipped: "{items} in the skipped st(s)", inSkippedFront: "{items} in the skipped st(s), in front of the sts just made", inSkippedBehind: "{items} in the skipped st(s), behind the sts just made", inYarn: "{items} in {yarn}",
  eyes: "Safety eyes: {n} x {mm} mm{color}", googlyEyes: "Googly eyes: {n} x {mm} mm{color}", beads: "Beads or buttons: {n} x {mm} mm{color}",
  cuts: "Felt or foam for the {name}: {n} x, {mm} mm thick{color}", fixEye: "Fix one {mm} mm eye to {place}.", fixBead: "Fix one {mm} mm bead or button to {place}.",
  glue: "Glue the {name} to {place}.", embroider: "Embroider with {yarn}: {place}.",
  chartRounds: "Start in the middle. Each round begins at its number and goes counter-clockwise.",
  chartAllUnrolled: "Start at the bottom. The rounds are drawn as rows, one above the other. Each begins at its number, and all go from right to left.",
  chartUnrolled: "From round {n} on, the rounds are drawn as rows, one above the other, and all go from right to left. In grey, the round before.",
  chartRowsOdd: "Start at the bottom. Each row begins at its number: odd rows go from right to left, and even rows from left to right.",
  chartRowsEven: "Start at the bottom. Each row begins at its number: odd rows go from left to right, and even rows from right to left.",
  chartBorrowed: "Grey: stitches of a finished piece to work into.", chartAsMade: "Each sign names the stitch as you make it, on both sides of the work.", chartRing: "magic ring", inBelow: "{items} in st {n} rows below next st", inBelowOne: "{items} in st 1 row below next st", chartBelow: "A long stem ends on top of the stitch that it goes into, in a row further down. It covers the next stitch.", chartCrab: "Do not turn before the last round. It goes backwards, clockwise.", chartCrabFlat: "Do not turn before the last round. It goes backwards, from left to right.", chartCrabRow: "Do not turn before the last row. It goes backwards over the row before, with the same side facing you.", chartSideCrabToo: "The right side faces you in the rows that go from right to left, and in the last.", chartSideCrab: "The right side faces you in the rows that go from right to left, except the last.", chartLooseRounds: "Chains at the start of a round do not count as a stitch, unless the key says so.", chartIntoChain: "Stitches over a chain go into the chain itself.", chartIntoRing: "The first round goes into the ring.", chartLoose: "Chains at the start of a row do not count as a stitch, unless the key says so.", chartInc: "{n} {st} in the same stitch", size: "Size: {name}",
  chartSide: "The right side faces you in the rows that go from right to left.", chartBehind: "A round that goes behind the petals is drawn outside them. Each of its stitches stands in line with the stitch it goes into.", chartSpiral: "The rounds go on in a spiral, without a join.", chartSpace: "Stitches over a run of chains go into the space under it, around the chains.",
  stKey: "st(s)", stName: "stitch(es)", roundKey: "Rnd", roundName: "round", spaceKey: "ch-sp", spaceName: "chain space",
  loopKeyBack: "blo", loopNameBack: "back loop only", loopKeyFront: "flo", loopNameFront: "front loop only",
} as const;

export const CONVENTIONS: Record<string, Convention> = {
  us: {
    id: "us", title: "US",
    names: { ch: "chain", slst: "slip stitch", sc: "single crochet", hdc: "half double crochet", dc: "double crochet", tr: "treble crochet", dtr: "double treble crochet", esc: "extended single crochet", ehdc: "extended half double crochet", edc: "extended double crochet", rsc: "reverse single crochet (crab stitch), worked backwards" },
    phrases: {
      ...english, gauge: "Gauge: {st} {n} x {rows} rows = {cm} cm",
      incName: "increase ({st} 2 in same st)", decName: "decrease ({st}2tog)", togName: "{st} {n} together",
      skip: "skip {n}", join: "join with {st} in first st",
    },
  },
  uk: {
    id: "uk", title: "UK",
    names: { ch: "chain", slst: "slip stitch", sc: "double crochet", hdc: "half treble crochet", dc: "treble crochet", tr: "double treble crochet", dtr: "triple treble crochet", esc: "extended double crochet", ehdc: "extended half treble crochet", edc: "extended treble crochet", rsc: "reverse double crochet (crab stitch), worked backwards" },
    phrases: {
      ...english, gauge: "Tension: {st} {n} x {rows} rows = {cm} cm",
      incName: "increase ({st} 2 in same st)", decName: "decrease ({st}2tog)", togName: "{st} {n} together",
      skip: "miss {n}", join: "join with {st} in first st",
    },
  },
  // European Portuguese. Needs a native review before release.
  pt: {
    id: "pt", title: "Português",
    names: { ch: "corrente", slst: "ponto baixíssimo", sc: "ponto baixo", hdc: "meio ponto alto", dc: "ponto alto", tr: "ponto alto duplo", dtr: "ponto alto triplo", esc: "ponto baixo estendido", ehdc: "meio ponto alto estendido", edc: "ponto alto estendido", rsc: "ponto caranguejo, trabalhado para trás" },
    phrases: {
      materials: "Materiais", abbreviations: "Abreviaturas", finishing: "Acabamentos",
      yarn: "Fio: {name}, {weight}, {color}", yarnLittle: ", um pouco, para bordar", stuffing: "Enchimento", needle: "Agulha de lã sem bico, para coser e esconder as pontas", marker: "Marcador de pontos, ou um pedaço de outro fio, para o início de cada volta", finishedSize: "Tamanho final: cerca de {cm} cm", finishedFlat: "Tamanho final: cerca de {cm} cm, em plano", yarnNeed: ", cerca de {m} m", yarnBalls: ", ou {g} g (novelos de {ball} g: {n})", hook: "Agulha: {mm} mm", gauge: "Amostra: {n} {st} x {rows} carreiras = {cm} cm", make: "{part} (fazer {n})", copyOf: "{part} {i} de {n}",
      asRows: "{label}: repetir as {rows}",
      start: "Início", round: "Volta {n}", rounds: "Voltas {a}-{b}", row: "Carreira {n}", rows: "Carreiras {a}-{b}", roundWord: "volta", rowWord: "carreira",
      stitch: "{n} {st}", times: "{n} {st}", inc: "aum", incName: "aumento (2 {st} no mesmo ponto)", dec: "dim", decName: "diminuição (2 {st} fechados juntos)",
      tog: "{n} {st} juntos", togMany: "{n} vezes {tog}", togName: "{n} {st} fechados juntos",
      inMagicRing: "{items} no anel mágico", inNext: "{items} no próximo pt", toSpace: "{st} até ao próximo esp de corr", inSpace: "{items} no próximo esp de corr", inRing: "{items} no anel",
      inStitch: "{items} no pt {i} da {row}", inLabel: "{items} no pt marcado \"{label}\"",
      bobble: "bolha de {n} {st}", bobbleName: "{n} {st} no mesmo ponto, fechados juntos", popcorn: "pipoca de {n} {st}", popcornName: "{n} {st} no mesmo ponto; tirar a agulha e puxar a última laçada pelo primeiro",
      puff: "puff de {n} {st}", puffName: "{n} {st} por acabar, com laçadas compridas, no mesmo ponto, fechados juntos",
      frontPost: "{st} em relevo à frente", backPost: "{st} em relevo atrás", frontPostName: "{name} à volta do ponto de baixo, pela frente", backPostName: "{name} à volta do ponto de baixo, por trás",
      backLoop: "{item} na alça de trás", frontLoop: "{item} na alça da frente", repeat: "{items} x{n}", aroundRound: "{items} até ao fim da volta", aroundRow: "{items} até ao fim da carreira",
      skip: "saltar {n}", leave: "deixar os restantes pts por trabalhar", join: "unir com {st} no primeiro pt", color: "mudar para {yarn}", startColor: "com {yarn}",
      turn: "virar", noTurn: "não virar", countsAs: "{chains} (conta como {st})",
      close: "Cortar o fio, passá-lo pela última volta e puxar para fechar.", fastenOff: "Rematar.",
      stuffLight: "{part}: encher com pouco enchimento.", stuffMedium: "{part}: encher.", stuffFirm: "{part}: encher com firmeza.",
      sew: "Coser {part} a: {place}.", sewFlat: "Coser {part}, em plano, a: {place}.", sewUpright: "Coser {part}, em plano e na vertical, a: {place}.",
      placeRow: "{part}, {word} {n}", placeStitch: "{part}, {word} {n}, ponto {i}", placeRange: "{part}, {word} {n}, do ponto {i} ao {j}", placeLabel: "{part}, ponto marcado \"{label}\"",
      placeSide: "{part}, pontas das carreiras ao longo do lado", placeOtherSide: "{part}, pontas das carreiras ao longo do outro lado", placeEnds: "{place}, carreiras {a} a {b}", placeUnder: "{part}, o outro lado das {ch} iniciais",
      onto: "{label}: unir as peças. A volta seguinte trabalha-se sobre: {items} ({count})", ontoOne: "{label}: unir o fio. A volta seguinte trabalha-se sobre: {items} ({count})", ontoRow: "{label}: unir o fio. A carreira seguinte trabalha-se sobre: {items} ({count})", ontoStart: "{part}, {word} {n}, a começar no ponto {i}", ontoBack: "o outro lado das {ch}", inChain: "{items} na {n}.ª corr a contar da agulha",
      inSkipped: "{items} nos pts saltados", inSkippedFront: "{items} nos pts saltados, pela frente dos que acabou de fazer", inSkippedBehind: "{items} nos pts saltados, por trás dos que acabou de fazer", inYarn: "{items} em {yarn}",
      eyes: "Olhos de segurança: {n} x {mm} mm{color}", googlyEyes: "Olhos móveis: {n} x {mm} mm{color}", beads: "Contas ou botões: {n} x {mm} mm{color}",
      cuts: "Feltro ou espuma para {name}: {n} x, {mm} mm de espessura{color}", fixEye: "Fixar um olho de {mm} mm em: {place}.", fixBead: "Fixar uma conta ou botão de {mm} mm em: {place}.",
      glue: "Colar {name} em: {place}.", embroider: "Bordar com {yarn}: {place}.",
      chartRounds: "Começar no centro. Cada volta começa no seu número e segue no sentido contrário ao dos ponteiros do relógio.",
      chartAllUnrolled: "Começar em baixo. As voltas estão desenhadas como carreiras, umas por cima das outras. Cada uma começa no seu número, e vão todas da direita para a esquerda.",
      chartUnrolled: "A partir da volta {n}, as voltas estão desenhadas como carreiras, umas por cima das outras, e vão todas da direita para a esquerda. A cinzento, a volta anterior.",
      chartRowsOdd: "Começar em baixo. Cada carreira começa no seu número: as ímpares vão da direita para a esquerda e as pares da esquerda para a direita.",
      chartRowsEven: "Começar em baixo. Cada carreira começa no seu número: as ímpares vão da esquerda para a direita e as pares da direita para a esquerda.",
      chartBorrowed: "A cinzento: pontos de uma peça já feita, sobre os quais se trabalha.", chartAsMade: "Cada símbolo indica o ponto tal como é feito, dos dois lados do trabalho.", chartRing: "anel mágico", inBelow: "{items} no pt {n} carreiras abaixo do seguinte", inBelowOne: "{items} no pt 1 carreira abaixo do seguinte", chartBelow: "Uma haste comprida termina no topo do ponto onde entra, numa carreira mais abaixo. Cobre o ponto seguinte.", chartCrab: "Não vire antes da última volta. Segue ao contrário, no sentido dos ponteiros do relógio.", chartCrabFlat: "Não vire antes da última volta. Segue ao contrário, da esquerda para a direita.", chartCrabRow: "Não vire antes da última carreira. Segue ao contrário sobre a carreira anterior, com o mesmo lado virado para si.", chartSideCrabToo: "O lado direito está virado para si nas carreiras que vão da direita para a esquerda, e na última.", chartSideCrab: "O lado direito está virado para si nas carreiras que vão da direita para a esquerda, exceto a última.", chartLooseRounds: "As correntinhas no início de uma volta não contam como ponto, salvo indicação na legenda.", chartIntoChain: "Os pontos sobre uma correntinha entram na própria correntinha.", chartIntoRing: "A primeira volta entra no anel.", chartLoose: "As correntinhas no início de uma carreira não contam como ponto, salvo indicação na legenda.", chartInc: "{n} {st} no mesmo ponto", size: "Tamanho: {name}",
      chartSide: "O lado direito está virado para si nas carreiras que vão da direita para a esquerda.", chartBehind: "Uma volta que passa por trás das pétalas é desenhada fora delas. Cada ponto fica alinhado com o ponto em que é trabalhado.", chartSpiral: "As voltas continuam em espiral, sem unir.", chartSpace: "Os pontos por cima de um grupo de correntes trabalham-se no espaço por baixo, à volta das correntes.",
      stKey: "pt(s)", stName: "ponto(s)", roundKey: "Volta", roundName: "volta", spaceKey: "esp de corr", spaceName: "espaço de correntes",
      loopKeyBack: "alça de trás", loopNameBack: "trabalhar só na alça de trás", loopKeyFront: "alça da frente", loopNameFront: "trabalhar só na alça da frente",
    },
  },
};

const fullEnglish: Partial<Record<PhraseKey, string>> = {
  round: "Round {n}", rounds: "Rounds {a}-{b}", stitch: "{n} {st}", times: "{st} {n} times", inc: "increase", dec: "decrease", tog: "{n} {st} closed together", togMany: "{tog}, {n} times",
  inMagicRing: "{items} into a magic ring", inNext: "{items} in the next stitch", toSpace: "{st} to the next chain space", inSpace: "{items} in the next chain space", inRing: "{items} in the ring",
  inStitch: "{items} in stitch {i} of {row}", inLabel: "{items} in the marked stitch \"{label}\"", frontPost: "front post {st}", backPost: "back post {st}",
  backLoop: "{item} in the back loop only", frontLoop: "{item} in the front loop only", repeat: "{items}, {n} times", aroundRound: "{items}, and repeat to the end of the round", aroundRow: "{items}, and repeat to the end of the row",
  leave: "leave the rest of the stitches unworked", inChain: "{items} in chain {n} from the hook", inSkipped: "{items} in the skipped stitches", inSkippedFront: "{items} in the skipped stitches, in front of those just made", inSkippedBehind: "{items} in the skipped stitches, behind those just made",
  inBelow: "{items}, {n} rows below the next stitch", inBelowOne: "{items}, 1 row below the next stitch", stKey: "stitch(es)", roundKey: "Round", spaceKey: "chain space", loopKeyBack: "back loop only", loopKeyFront: "front loop only",
};
/** Phrases for writing everything out, for those who do not know the abbreviations yet. */
export const FULL: Record<string, Partial<Record<PhraseKey, string>>> = {
  us: { ...fullEnglish, gauge: "Gauge: {n} {st} x {rows} rows = {cm} cm", skip: "skip {n}", join: "join with a {st} in the first stitch" },
  uk: { ...fullEnglish, gauge: "Tension: {n} {st} x {rows} rows = {cm} cm", skip: "miss {n}", join: "join with a {st} in the first stitch" },
  pt: {
    stitch: "{n} {st}", times: "{st} {n} vezes", inc: "aumento", dec: "diminuição", tog: "{n} {st} fechados juntos", togMany: "{tog}, {n} vezes",
    inNext: "{items} no próximo ponto", toSpace: "{st} até ao próximo espaço de correntes", inSpace: "{items} no próximo espaço de correntes", inStitch: "{items} no ponto {i} da {row}", inLabel: "{items} no ponto marcado \"{label}\"",
    repeat: "{items}, {n} vezes", leave: "deixar os restantes pontos por trabalhar", join: "unir com {st} no primeiro ponto", inChain: "{items} na {n}.ª corrente a contar da agulha",
    inSkipped: "{items} nos pontos saltados", inSkippedFront: "{items} nos pontos saltados, pela frente dos que acabou de fazer", inSkippedBehind: "{items} nos pontos saltados, por trás dos que acabou de fazer",
    inBelow: "{items} no ponto {n} carreiras abaixo do seguinte", inBelowOne: "{items} no ponto 1 carreira abaixo do seguinte", stKey: "ponto(s)", spaceKey: "espaço de correntes",
  },
};
