import type { Terms } from "../export/written.js";
import type { Pattern, Stitch } from "../types.js";
import { CONVENTIONS } from "./conventions.js";

/** How to do one thing, in small steps. `level` is 1 for what a first project has, up to 3. */
export interface Guide { id: string; title: string; steps: string[]; note?: string; level: 1 | 2 | 3 }

type Text = [title: string, steps: string[], note?: string];
/** `{sc}` and the like stand for the names of stitches, which differ between US and UK terms. */
const GUIDES: Record<string, { level: 1 | 2 | 3; en: Text; pt: Text }> = {
  hold: { level: 1,
    en: ["Hold the hook and the yarn", ["Hold the hook like a pencil, or like a knife on bread. Both are fine.", "Let the yarn from the ball run over the first finger of your other hand.", "With the thumb and middle finger of that hand, hold the work right below the hook.", "Lift the first finger a little to keep the yarn tight. Everything else is the hook catching this yarn."], "Loose, even stitches come with practice. The first hour always looks a bit wild."],
    pt: ["Segurar a agulha e o fio", ["Segure a agulha como um lápis, ou como uma faca. As duas formas servem.", "Deixe o fio que vem do novelo passar por cima do indicador da outra mão.", "Com o polegar e o dedo médio dessa mão, segure o trabalho mesmo por baixo da agulha.", "Levante um pouco o indicador para manter o fio esticado. Tudo o resto é a agulha a apanhar este fio."], "Os pontos regulares vêm com a prática. A primeira hora sai sempre um pouco torta."] },
  yo: { level: 1,
    en: ["Yarn over", ["Hold the yarn tight behind the hook.", "Move the hook under the yarn, so that the yarn lies over it from back to front.", "Turn the hook a little, so that its head catches the yarn. Now it can be pulled through."], "Patterns also write it as “yo”."],
    pt: ["Fio por cima da agulha", ["Mantenha o fio esticado por trás da agulha.", "Passe a agulha por baixo do fio, para que ele fique por cima dela, de trás para a frente.", "Rode um pouco a agulha, para que a cabeça apanhe o fio. Agora pode puxá-lo."], "Também se chama laçada."] },
  top: { level: 1,
    en: ["Find the next stitch", ["Look at the edge you work into from above. Each stitch has a V on top, like a small plait.", "One V is one stitch. Count them to check your row.", "Put the hook under both strands of the V, unless the pattern says otherwise."]],
    pt: ["Encontrar o ponto seguinte", ["Veja de cima a borda em que trabalha. Cada ponto tem um V no topo, como uma pequena trança.", "Um V é um ponto. Conte-os para verificar a carreira.", "Meta a agulha por baixo dos dois fios do V, a não ser que o padrão diga outra coisa."]] },
  numbers: { level: 1,
    en: ["Numbers in a pattern", ["“6 {sc}” means one in each of the next 6 stitches.", "Square brackets hold what is repeated: “[{sc}, increase], 6 times” means both of them, 6 times over.", "The number in round brackets at the end, such as (12), is how many stitches the row has when it is done. Count them to check.", "Many rows can stand together: “Rounds 6-11” means the same round 6 times."]],
    pt: ["Os números num padrão", ["“6” antes de um ponto quer dizer um em cada um dos 6 seguintes.", "Os parênteses retos têm o que se repete: “[{sc}, aumento], 6 vezes” são os dois, 6 vezes.", "O número entre parênteses no fim, como (12), é quantos pontos a carreira tem quando está feita. Conte-os para verificar.", "Várias carreiras podem estar juntas: “Voltas 6-11” é a mesma volta 6 vezes."]] },
  weight: { level: 1,
    en: ["Yarn thickness", ["The label of a ball has a small picture of yarn with a number from 0, very fine, to 7, very thick.", "Worsted or aran is number 4, and dk or light worsted is number 3. Thicker yarn makes a larger piece.", "The label also shows a hook size that suits the yarn. For toys, take a hook one or two sizes smaller, so that the filling does not show."], "Any yarn works for a toy. It only gets larger or smaller."],
    pt: ["Espessura do fio", ["O rótulo do novelo tem um pequeno desenho com um número de 0, muito fino, a 7, muito grosso.", "Worsted ou aran é o número 4, e dk é o número 3. Fio mais grosso faz uma peça maior.", "O rótulo indica também uma agulha que serve para o fio. Para bonecos, use uma ou duas medidas abaixo, para que o enchimento não se veja."], "Qualquer fio serve para um boneco. Só fica maior ou mais pequeno."] },
  knot: { level: 1,
    en: ["Slip knot", ["Make a loop with the yarn, with the short end behind it.", "Pull a bit of the yarn from the ball through the loop.", "Put this new loop on the hook and pull it snug. It should still slide."]],
    pt: ["Nó corrediço", ["Faça um anel com o fio, com a ponta curta por trás.", "Puxe um pouco do fio que vem do novelo por dentro do anel.", "Ponha esta laçada na agulha e aperte-a. Deve continuar a deslizar."]] },
  ch: { level: 1,
    en: ["{Ch}", ["Lay the yarn over the hook, from back to front.", "Pull it through the loop on the hook. That is one {ch}."], "The loop on the hook does not count as a {ch}. The very first loop is a slip knot."],
    pt: ["{Ch}", ["Passe o fio por cima da agulha, de trás para a frente.", "Puxe-o pela laçada que está na agulha. Está feita uma {ch}."], "A laçada na agulha não conta. A primeira de todas é um nó corrediço."] },
  slst: { level: 1,
    en: ["{Slst}", ["Put the hook into the stitch, under both strands of the V on top.", "Yarn over the hook.", "Pull it through the stitch and through the loop on the hook, in one go."]],
    pt: ["{Slst}", ["Meta a agulha no ponto, por baixo dos dois fios do V.", "Fio por cima da agulha.", "Puxe-o pelo ponto e pela laçada da agulha, de uma só vez."]] },
  sc: { level: 1,
    en: ["{Sc}", ["Put the hook into the stitch, under both strands of the V on top.", "Yarn over the hook, and pull it through the stitch. There are 2 loops on the hook.", "Yarn over again, and pull it through both loops."]],
    pt: ["{Sc}", ["Meta a agulha no ponto, por baixo dos dois fios do V.", "Fio por cima da agulha, e puxe-o pelo ponto. Há 2 laçadas na agulha.", "Fio por cima outra vez, e puxe-o pelas duas laçadas."]] },
  hdc: { level: 1,
    en: ["{Hdc}", ["Yarn over the hook first.", "Put the hook into the stitch, yarn over, and pull it through. There are 3 loops on the hook.", "Yarn over, and pull it through all 3 loops."]],
    pt: ["{Hdc}", ["Primeiro, fio por cima da agulha.", "Meta a agulha no ponto, fio por cima, e puxe-o. Há 3 laçadas na agulha.", "Fio por cima, e puxe-o pelas 3 laçadas."]] },
  dc: { level: 1,
    en: ["{Dc}", ["Yarn over the hook first.", "Put the hook into the stitch, yarn over, and pull it through. There are 3 loops on the hook.", "Yarn over, and pull it through 2 loops. There are 2 left.", "Yarn over, and pull it through the last 2."]],
    pt: ["{Dc}", ["Primeiro, fio por cima da agulha.", "Meta a agulha no ponto, fio por cima, e puxe-o. Há 3 laçadas na agulha.", "Fio por cima, e puxe-o por 2 laçadas. Ficam 2.", "Fio por cima, e puxe-o pelas últimas 2."]] },
  tr: { level: 2,
    en: ["{Tr}", ["Yarn over the hook twice.", "Put the hook into the stitch, yarn over, and pull it through. There are 4 loops on the hook.", "Yarn over and pull it through 2 loops. Do this 3 times, until 1 loop is left."]],
    pt: ["{Tr}", ["Fio por cima da agulha duas vezes.", "Meta a agulha no ponto, fio por cima, e puxe-o. Há 4 laçadas na agulha.", "Fio por cima e puxe-o por 2 laçadas. Faça-o 3 vezes, até ficar 1 laçada."]] },
  dtr: { level: 2,
    en: ["{Dtr}", ["Yarn over the hook 3 times.", "Put the hook into the stitch, yarn over, and pull it through. There are 5 loops on the hook.", "Yarn over and pull it through 2 loops. Do this 4 times, until 1 loop is left."]],
    pt: ["{Dtr}", ["Fio por cima da agulha 3 vezes.", "Meta a agulha no ponto, fio por cima, e puxe-o. Há 5 laçadas na agulha.", "Fio por cima e puxe-o por 2 laçadas. Faça-o 4 vezes, até ficar 1 laçada."]] },
  esc: { level: 2,
    en: ["{Esc}", ["Put the hook into the stitch, yarn over, and pull it through. There are 2 loops on the hook.", "Yarn over, and pull it through the first loop only. This is the extra step.", "Yarn over, and pull it through both loops."]],
    pt: ["{Esc}", ["Meta a agulha no ponto, fio por cima, e puxe-o. Há 2 laçadas na agulha.", "Fio por cima, e puxe-o só pela primeira laçada. É este o passo a mais.", "Fio por cima, e puxe-o pelas duas laçadas."]] },
  ehdc: { level: 2,
    en: ["{Ehdc}", ["Yarn over the hook, put it into the stitch, yarn over, and pull it through. There are 3 loops on the hook.", "Yarn over, and pull it through the first loop only. This is the extra step.", "Yarn over, and pull it through all 3 loops."]],
    pt: ["{Ehdc}", ["Fio por cima da agulha, meta-a no ponto, fio por cima, e puxe-o. Há 3 laçadas na agulha.", "Fio por cima, e puxe-o só pela primeira laçada. É este o passo a mais.", "Fio por cima, e puxe-o pelas 3 laçadas."]] },
  edc: { level: 2,
    en: ["{Edc}", ["Yarn over the hook, put it into the stitch, yarn over, and pull it through. There are 3 loops on the hook.", "Yarn over, and pull it through the first loop only. This is the extra step.", "Yarn over, and pull it through 2 loops. Do this twice."]],
    pt: ["{Edc}", ["Fio por cima da agulha, meta-a no ponto, fio por cima, e puxe-o. Há 3 laçadas na agulha.", "Fio por cima, e puxe-o só pela primeira laçada. É este o passo a mais.", "Fio por cima, e puxe-o por 2 laçadas. Faça-o duas vezes."]] },
  rsc: { level: 3,
    en: ["Crab stitch", ["Do not turn the work.", "Put the hook into the next stitch backwards: the one to the right, or to the left if you hold the hook in your left hand.", "Yarn over, and pull it through. There are 2 loops on the hook.", "Yarn over, and pull it through both loops."], "It feels awkward at first, because you work away from where you would go."],
    pt: ["Ponto caranguejo", ["Não vire o trabalho.", "Meta a agulha no ponto seguinte para trás: o da direita, ou o da esquerda se segura a agulha com a mão esquerda.", "Fio por cima, e puxe-o. Há 2 laçadas na agulha.", "Fio por cima, e puxe-o pelas duas laçadas."], "Ao princípio parece estranho, porque se trabalha ao contrário."] },
  mr: { level: 1,
    en: ["Magic ring", ["Make a loop with the yarn, and leave a tail as long as your hand.", "Put the hook into the loop, catch the yarn from the ball, and pull it through.", "Make 1 {ch} to hold it. It does not count.", "Work the stitches of the first round into the loop, around both strands.", "Pull the tail to close the hole."], "If it will not behave, make 2 {ch} and work all the stitches into the first one you made."],
    pt: ["Anel mágico", ["Faça um anel com o fio, e deixe uma ponta do comprimento da mão.", "Meta a agulha no anel, apanhe o fio que vem do novelo, e puxe-o.", "Faça 1 {ch} para segurar. Não conta.", "Trabalhe os pontos da primeira volta dentro do anel, à volta dos dois fios.", "Puxe a ponta para fechar o buraco."], "Se não resultar, faça 2 {ch} e trabalhe todos os pontos na primeira que fez."] },
  ring: { level: 1,
    en: ["Into the ring", ["Find the hole in the middle of the ring of {ch} stitches.", "Put the hook into the hole, and not into a {ch}.", "Work all the stitches of the round there. Push them together if they get tight."]],
    pt: ["No anel", ["Procure o buraco no meio do anel de correntes.", "Meta a agulha no buraco, e não numa {ch}.", "Trabalhe aí todos os pontos da volta. Junte-os se ficarem apertados."]] },
  inc: { level: 1,
    en: ["Increase", ["Make a stitch as usual.", "Make another one into the same place. Where there was 1 stitch, there are now 2."]],
    pt: ["Aumento", ["Faça um ponto como de costume.", "Faça outro no mesmo sítio. Onde havia 1 ponto, há agora 2."]] },
  dec: { level: 1,
    en: ["Decrease", ["Begin a stitch, and stop before its last step, so that its last loop stays on the hook.", "Begin the next stitch in the next place, and stop at the same point.", "Yarn over, and pull it through all the loops. Where there were 2 stitches, there is now 1."], "On toys, put the hook through only the front strand of both stitches. It leaves a smaller gap."],
    pt: ["Diminuição", ["Comece um ponto, e pare antes do último passo, para que a última laçada fique na agulha.", "Comece o ponto seguinte no lugar seguinte, e pare na mesma altura.", "Fio por cima, e puxe-o por todas as laçadas. Onde havia 2 pontos, há agora 1."], "Em bonecos, meta a agulha só no fio da frente dos dois pontos. O buraco fica mais pequeno."] },
  cluster: { level: 2,
    en: ["Stitches closed together", ["Begin each stitch, and stop before its last step, so that its last loop stays on the hook.", "Do this for all of them.", "Yarn over, and pull it through all the loops at once."]],
    pt: ["Pontos fechados juntos", ["Comece cada ponto, e pare antes do último passo, para que a última laçada fique na agulha.", "Faça-o com todos.", "Fio por cima, e puxe-o por todas as laçadas de uma vez."]] },
  bobble: { level: 2,
    en: ["Bobble", ["Begin a {dc}, and stop before its last step.", "Begin the others in the same stitch, and stop each at the same point.", "Yarn over, and pull it through all the loops at once. The ball stands out at the back."]],
    pt: ["Bolha", ["Comece um {dc}, e pare antes do último passo.", "Comece os outros no mesmo ponto, e pare cada um na mesma altura.", "Fio por cima, e puxe-o por todas as laçadas de uma vez. A bola fica saliente atrás."]] },
  popcorn: { level: 2,
    en: ["Popcorn", ["Make all its stitches into the same place, each of them complete.", "Take the hook out of the loop, and put it through the top of the first of them.", "Pick up the loop again, and pull it through."]],
    pt: ["Pipoca", ["Faça todos os pontos no mesmo sítio, cada um completo.", "Tire a agulha da laçada, e meta-a no topo do primeiro.", "Apanhe outra vez a laçada, e puxe-a."]] },
  puff: { level: 2,
    en: ["Puff stitch", ["Yarn over, put the hook into the stitch, yarn over, and pull up a long loop.", "Do this again in the same stitch, as often as the pattern says.", "Yarn over, and pull it through all the loops at once."]],
    pt: ["Ponto puff", ["Fio por cima, meta a agulha no ponto, fio por cima, e puxe uma laçada comprida.", "Repita no mesmo ponto, as vezes que o padrão indicar.", "Fio por cima, e puxe-o por todas as laçadas de uma vez."]] },
  blo: { level: 2,
    en: ["Back loop only", ["Look at the V on top of the stitch.", "Put the hook under the strand that is farther from you, and not under both.", "Finish the stitch as usual. The other strand stays as a ridge."]],
    pt: ["Só na alça de trás", ["Veja o V no topo do ponto.", "Meta a agulha por baixo do fio mais afastado de si, e não dos dois.", "Acabe o ponto como de costume. O outro fio fica como um relevo."]] },
  flo: { level: 2,
    en: ["Front loop only", ["Look at the V on top of the stitch.", "Put the hook under the strand that is nearer to you, and not under both.", "Finish the stitch as usual."]],
    pt: ["Só na alça da frente", ["Veja o V no topo do ponto.", "Meta a agulha por baixo do fio mais perto de si, e não dos dois.", "Acabe o ponto como de costume."]] },
  frontPost: { level: 3,
    en: ["Front post stitch", ["Begin as for the usual stitch, with its yarn overs.", "Do not go into the top. Put the hook in from the front, behind the upright of the stitch below, and out at the front again.", "Yarn over, pull it around the upright, and finish the stitch. It stands out towards you."]],
    pt: ["Ponto em relevo à frente", ["Comece como no ponto normal, com as laçadas dele.", "Não entre no topo. Meta a agulha pela frente, por trás da haste do ponto de baixo, e faça-a sair outra vez à frente.", "Fio por cima, puxe-o à volta da haste, e acabe o ponto. Fica saliente para si."]] },
  backPost: { level: 3,
    en: ["Back post stitch", ["Begin as for the usual stitch, with its yarn overs.", "Do not go into the top. Put the hook in from the back, in front of the upright of the stitch below, and out at the back again.", "Yarn over, pull it around the upright, and finish the stitch. It sinks away from you."]],
    pt: ["Ponto em relevo atrás", ["Comece como no ponto normal, com as laçadas dele.", "Não entre no topo. Meta a agulha por trás, pela frente da haste do ponto de baixo, e faça-a sair outra vez atrás.", "Fio por cima, puxe-o à volta da haste, e acabe o ponto. Fica recuado."]] },
  cable: { level: 3,
    en: ["Crossed stitches", ["Skip the stitches that the pattern says, and work the next ones.", "Go back, and work into the skipped ones, in front of those you just made or behind them."]],
    pt: ["Pontos cruzados", ["Salte os pontos que o padrão indica, e trabalhe os seguintes.", "Volte atrás, e trabalhe nos que saltou, pela frente dos que acabou de fazer ou por trás."]] },
  spike: { level: 3,
    en: ["Stitch into a row below", ["Do not go into the next stitch. Find the place straight below it, as many rows down as the pattern says.", "Put the hook in there, yarn over, and pull up a loop as tall as the row you are on.", "Finish the stitch without pulling tight. It covers the next stitch, so leave that one out."]],
    pt: ["Ponto numa carreira abaixo", ["Não entre no ponto seguinte. Procure o lugar mesmo por baixo, tantas carreiras abaixo como o padrão indica.", "Meta aí a agulha, fio por cima, e puxe uma laçada até à altura da carreira em que está.", "Acabe o ponto sem apertar. Ele cobre o ponto seguinte, por isso não trabalhe esse."]] },
  space: { level: 1,
    en: ["Into a chain space", ["Find the gap under the {ch} stitches of the row before.", "Put the hook into the gap, and not into a {ch}.", "Finish the stitch as usual. It wraps around the {ch}."]],
    pt: ["Num espaço de correntes", ["Procure o buraco por baixo das correntes da carreira anterior.", "Meta a agulha no buraco, e não numa {ch}.", "Acabe o ponto como de costume. Ele envolve a {ch}."]] },
  turn: { level: 1,
    en: ["Turn", ["At the end of the row, turn the work over like a page.", "Make the {ch} stitches that the row begins with. They bring the hook up to the height of the row.", "Work back over the row you just made."]],
    pt: ["Virar", ["No fim da carreira, vire o trabalho como uma página.", "Faça as correntes com que a carreira começa. Levam a agulha à altura da carreira.", "Trabalhe de volta sobre a carreira que acabou de fazer."]] },
  join: { level: 1,
    en: ["Join the round", ["At the end of the round, put the hook into the top of its first stitch.", "Make a {slst} there. The round is now closed."]],
    pt: ["Fechar a volta", ["No fim da volta, meta a agulha no topo do primeiro ponto.", "Faça aí um {slst}. A volta está fechada."]] },
  spiral: { level: 1,
    en: ["Rounds without a join", ["At the end of a round, go straight on into its first stitch.", "Put a marker, such as a bit of other yarn, into the first stitch of each round, and move it up as you go."]],
    pt: ["Voltas em espiral", ["No fim da volta, continue logo no primeiro ponto dela.", "Ponha um marcador, como um pedaço de outro fio, no primeiro ponto de cada volta, e vá subindo-o."]] },
  color: { level: 2,
    en: ["Change colour", ["Work the last stitch in the old colour up to its last step.", "Do that last step with the new yarn.", "Go on with the new yarn. Leave the old one hanging, or cut it if you no longer need it."]],
    pt: ["Mudar de cor", ["Trabalhe o último ponto da cor antiga até ao último passo.", "Faça esse passo com o fio novo.", "Continue com o fio novo. Deixe o antigo pendurado, ou corte-o se já não precisa dele."]] },
  stuff: { level: 1,
    en: ["Stuff", ["Take small bits of filling, and pull them apart until they are fluffy.", "Push them to the edges first, and then fill the middle.", "Stop before the filling shows between the stitches."]],
    pt: ["Encher", ["Pegue em pouco enchimento de cada vez, e desfaça-o até ficar fofo.", "Encha primeiro as bordas, e depois o meio.", "Pare antes de o enchimento se ver entre os pontos."]] },
  sew: { level: 1,
    en: ["Sew on a piece", ["Leave a long tail when you finish the piece, and thread it into a blunt needle.", "Pin the piece in place, and look at it from all sides.", "Go through a stitch of one piece and then a stitch of the other, all the way around. Hide the end inside."]],
    pt: ["Coser uma peça", ["Deixe uma ponta comprida ao acabar a peça, e enfie-a numa agulha sem bico.", "Prenda a peça no lugar com alfinetes, e veja-a de todos os lados.", "Passe por um ponto de uma peça e depois por um da outra, a toda a volta. Esconda a ponta por dentro."]] },
  finish: { level: 1,
    en: ["Fasten off", ["Cut the yarn, and leave a tail as long as your hand.", "Pull the tail all the way through the last loop, and tighten it.", "Weave the tail into the back with a blunt needle, back and forth, so that it holds."]],
    pt: ["Rematar", ["Corte o fio, e deixe uma ponta do comprimento da mão.", "Puxe a ponta toda pela última laçada, e aperte.", "Esconda a ponta no avesso com uma agulha sem bico, para a frente e para trás, para que segure."]] },
  gauge: { level: 1,
    en: ["Gauge (tension), and why it matters", ["Make a square a bit larger than 10 cm (4 in), with the yarn and hook you want to use.", "Count the stitches and the rows in 10 cm.", "More than the pattern says means that your piece will be smaller: try a larger hook. Fewer means larger: try a smaller hook."], "UK patterns call it tension. For a toy the size hardly matters. For something to wear, it does."],
    pt: ["A amostra, e para que serve", ["Faça um quadrado um pouco maior do que 10 cm, com o fio e a agulha que quer usar.", "Conte os pontos e as carreiras em 10 cm.", "Se são mais do que o padrão indica, a peça ficará mais pequena: experimente uma agulha maior. Se são menos, ficará maior: experimente uma mais pequena."], "Num boneco, o tamanho pouco importa. Numa peça de roupa, importa."] },
};

export const GUIDE_IDS: readonly string[] = Object.keys(GUIDES);

export function guide(id: string, terms: Terms): Guide {
  const g = GUIDES[id], [title, steps, note] = terms === "pt" ? g.pt : g.en, { names } = CONVENTIONS[terms];
  const say = (t: string) => t.replace(/\{(\w+)\}/g, (_, k: string) => { const n = (names[k.toLowerCase()] ?? k).replace(/[(,].*/, "").trim(); return k[0] === k[0].toUpperCase() ? n[0].toUpperCase() + n.slice(1) : n; });
  return { id, title: say(title), steps: steps.map(say), ...(note !== undefined && { note: say(note) }), level: g.level };
}

/** The guides that help with some stitches, or with the whole pattern: what stands out first, and the plain stitch under it last. */
export function techniques(pattern: Pattern, ids?: readonly number[]): string[] {
  const found = new Set<string>(), { stitches } = pattern, own = ids ? ids.map((i) => stitches[i]) : stitches;
  const shared = new Map<string, number>();
  const place = (s: Stitch) => `${s.row} ${s.part} ${s.anchors[0]?.stitch} ${s.anchors[0]?.site}`;
  for (const s of own) if (s.anchors.length === 1 && s.counted && s.anchors[0].site !== "space" && s.anchors[0].site !== "ring") shared.set(place(s), (shared.get(place(s)) ?? 0) + 1);
  const chained = new Set(pattern.parts.filter((p) => p.rows[0]?.stitches.some((i) => stitches[i].counted && stitches[i].kind === "ch" && !stitches[i].anchors.length)).map((p) => p.id));
  const firsts = new Map(pattern.parts.map((p) => [p.id, p.rows[0]?.stitches[0]]));
  for (const s of own) {
    if (s.kind === "ring" || s.kind === "cinch") continue;
    const at = s.anchors[0], site = at?.site;
    if (at && stitches[at.stitch].kind === "ring") found.add(chained.has(s.part) ? "ring" : "mr");
    if (s.kind === "ch" && s.counted && !s.anchors.length && s.id === firsts.get(s.part)) found.add("knot");
    if (s.below) found.add("spike"); else if (s.lap !== undefined) found.add("cable");
    if (site === "front-post") found.add("frontPost");
    if (site === "back-post") found.add("backPost");
    if (site === "back-loop") found.add("blo");
    if (site === "front-loop") found.add("flo");
    if (site === "space") found.add("space");
    if (s.popcorn) found.add("popcorn"); else if (s.pops !== undefined) found.add(s.kind === "hdc" ? "puff" : "bobble"); else if ((s.legs ?? 1) > 1) found.add("cluster");
    if (s.anchors.length > 1) found.add("dec");
    if (at && s.counted && (shared.get(place(s)) ?? 0) > 1) found.add("inc");
    if (s.chains !== undefined || s.kind === "ch") found.add("ch");
    if (!s.counted && s.kind === "slst") found.add("join");
    else if (s.chains === undefined || !ids) found.add(s.kind);
  }
  if (!ids) {
    if (pattern.parts.some((p) => p.mode === "rows" && p.rows.length > 2)) found.add("turn");
    if (pattern.parts.some((p) => p.mode === "rounds-spiral")) found.add("spiral");
    if (new Set(stitches.map((s) => pattern.contexts[s.context].yarns[0])).size > 1) found.add("color");
    for (const c of pattern.cues) if (c.type === "stuff" || c.type === "sew") found.add(c.type);
    found.add("finish");
  }
  const order = ids ? ["knot", "mr", "ring", "spike", "cable", "frontPost", "backPost", "popcorn", "puff", "bobble", "cluster", "dec", "inc", "blo", "flo", "space", "join"] : GUIDE_IDS;
  const rank = (k: string) => { const i = order.indexOf(k); return i < 0 ? order.length : i; };
  return [...found].filter((k) => GUIDES[k]).sort((a, b) => rank(a) - rank(b));
}

/** The level of the hardest thing in the pattern. Many pieces to put together ask for some practice too. */
export function levelOf(pattern: Pattern): 1 | 2 | 3 {
  return Math.max(pattern.parts.length > 3 ? 2 : 1, ...techniques(pattern).map((k) => GUIDES[k].level)) as 1 | 2 | 3;
}
