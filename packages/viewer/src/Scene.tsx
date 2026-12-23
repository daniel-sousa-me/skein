import { Canvas, useThree } from "@react-three/fiber";
import { accessories, buildModel, cameraFor, fabric, kindColor, mix, strainColor, symbolColors, tubes, TUNING, workView, yarnColor, type Accessories, type Camera, type Look, type Room, type Pattern, type Tubes } from "@skein/core";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Engine } from "./engine.js";

export type Tool = "turn" | "pull";
export interface Pull { stitch: number; at: [number, number, number] }

export interface Progress {
  /** What the numbers below are about. The model on screen may still be that of the row before. */
  pattern: Pattern;
  made: ReadonlySet<number>; lines: ReadonlySet<number | undefined>;
  /** The stitches to make now. */
  now: ReadonlySet<number>;
  /** The stitch to hold the work by. Missing in the finishing, which looks at the whole model. */
  hold: number | undefined;
  /** Where something is fastened in this step. The model turns to show it. */
  spots: number[];
  /** Changes with each step, and when somebody asks to see it again. */
  step: string;
}

interface Props {
  engine: Engine;
  /** What the model is, for those who cannot see it. */
  label: string;
  tool: Tool;
  paint: Paint;
  /** The yarn as in the finished piece, one plain bar for each stitch, or its symbol. */
  look: Look;
  /** Stitches to light up: those of the selected line, and the one that was tapped. */
  lit: ReadonlySet<number>;
  /** While following the pattern: what is made so far. */
  progress: Progress | undefined;
  picked: number | undefined;
  pull: Pull | undefined;
  /** Changes when the camera should look at the whole model again. */
  fit: number;
  onPick(stitch: number | undefined): void;
  onPull(pull: Pull): void;
  /** Somebody turned the model away from how it is shown, or it came back. */
  onTurned(turned: boolean): void;
}

export function Scene(props: Props) {
  return (
    <Canvas shadows={{ type: THREE.PCFShadowMap }} frameloop="demand" dpr={[1, 2]} camera={{ fov: 32, near: 1, far: 20000, position: [160, 130, 260] }} gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => { gl.toneMapping = THREE.NeutralToneMapping; }} role="img" aria-label={props.label}>
      <Model {...props} />
    </Canvas>
  );
}

interface Hold { turn: THREE.Quaternion; middle: THREE.Vector3; away: number }
/** Of a large piece, this many stitches to either side of the one in hand fill the picture. */
const NEAR = 15;

const MARK = [new THREE.Color("#ffb300"), new THREE.Color("#7a35e0")], PICKED = [new THREE.Color("#ff3d6e"), new THREE.Color("#00804f")];
/** The first colour, unless the yarn is too much like it to tell them apart. */
function against(yarn: THREE.Color, [first, second]: THREE.Color[]): THREE.Color {
  const off = (c: THREE.Color) => Math.hypot(c.r - yarn.r, c.g - yarn.g, c.b - yarn.b);
  return off(first) > 0.45 || off(first) > off(second) ? first : second;
}

/** The colour of the stitch to make now, on some yarn. */
export function markColors(yarn: readonly number[]): { now: string; /** The usual colour of the stitch in hand would not show on this yarn. */ other: boolean } {
  const c = new THREE.Color().setRGB(yarn[0] / 255, yarn[1] / 255, yarn[2] / 255, THREE.SRGBColorSpace);
  return { now: `#${against(c, PICKED).getHexString()}`, other: against(c, PICKED) !== PICKED[0] };
}

function Model({ engine, tool, paint, look: look_, lit, progress, picked, pull, fit, onPick, onPull, onTurned }: Props) {
  const { gl, camera, scene, invalidate } = useThree();
  const yarn = useMemo(() => new YarnMesh(), []);
  const handle = useMemo(() => new PullHandle(), []);
  const pointer = useMemo(() => new Pointer(), []);
  const stage = useMemo(() => new Stage(), []);
  const extras = useMemo(() => new Extras(), []);
  const controls = useRef<OrbitControls>(undefined);
  /** Follow the model with the camera until the person moves it. */
  const follow = useRef(true);
  /** How the work is held while following the pattern, and the turn it is making. */
  const held = useRef<Hold & { pattern: Pattern; stitch: number; /** How far away it is without a zoom. */ base: number }>(undefined);
  /** How much closer or further somebody has zoomed, which stays while the work turns. */
  const zoomed = useRef(1);
  const drawn = useRef<Progress>(undefined);
  const turning = useRef<{ frame: number; finish(): void }>(undefined);
  const now = useRef({ tool, paint, look: look_, lit, progress, picked, pull, onPick, onPull, onTurned });
  now.current = { tool, paint, look: look_, lit, progress, picked, pull, onPick, onPull, onTurned };

  useEffect(() => {
    const maker = new THREE.PMREMGenerator(gl), room = new RoomEnvironment(), light = maker.fromScene(room, 0.04);
    yarn.setRoom(light.texture); extras.setRoom(light.texture); invalidate();
    return () => { light.dispose(); room.dispose(); maker.dispose(); };
  }, [gl, yarn, extras, invalidate]);

  useEffect(() => {
    const fill = new THREE.DirectionalLight("#ffffff", 0.45);
    camera.add(fill);                      // keeps the side away from the sun readable
    scene.add(camera, extras.group, stage.group, yarn.group, handle.group, pointer.sprite);
    return () => { camera.remove(fill); scene.remove(camera, extras.group, stage.group, yarn.group, handle.group, pointer.sprite); pointer.dispose(); yarn.dispose(); handle.dispose(); stage.dispose(); extras.dispose(); };
  }, [camera, scene, yarn, handle, stage, extras, pointer]);

  useEffect(() => {
    startControls();
    return () => { controls.current?.dispose(); controls.current = undefined; };
  }, [camera, gl, invalidate]);

  /** The controls take the camera's way up when they are made, so a change of it needs new ones. */
  function startControls(): void {
    controls.current?.dispose();
    const c = (controls.current = new OrbitControls(camera, gl.domElement));
    c.enableDamping = false;
    c.addEventListener("start", () => { follow.current = false; now.current.onTurned(true); });
    c.addEventListener("change", () => {
      if (!follow.current) stayOut(c);
      if (!follow.current && held.current) zoomed.current = Math.max(0.2, Math.min(2.5, camera.position.distanceTo(c.target) / held.current.base));
      invalidate();
    });
  }

  /** Keeps the camera a few stitches away from the fabric, so that nobody ends up inside the yarn. */
  function stayOut(c: OrbitControls): void {
    const { pattern, frame } = engine, x = frame?.positions, shown = now.current.progress;
    if (!pattern || !x) return;
    const p = camera.position, free = 3.5 * pattern.contexts[0].stitchMm;
    let near = Infinity;
    for (const s of pattern.stitches) if (3 * s.id + 2 < x.length && made(shown, s.id)) near = Math.min(near, Math.hypot(x[3 * s.id] - p.x, x[3 * s.id + 1] - p.y, x[3 * s.id + 2] - p.z));
    if (near === Infinity) return;
    const away = p.distanceTo(c.target);
    if (near < free) p.sub(c.target).multiplyScalar((away + free - near) / Math.max(away, 1e-3)).add(c.target);
    // One step of the wheel goes no further than to the fabric.
    c.minDistance = Math.max(1, away + free - near);
  }

  useEffect(() => {
    const look = () => {
      const box = yarn.bounds();
      if (!box || !controls.current) return;
      const progress = drawn.current;
      if (progress?.spots.length) { face(progress.spots); return; }
      if (progress?.hold !== undefined) { holdUp(progress, progress.hold); return; }
      cancelAnimationFrame(turning.current?.frame ?? 0); turning.current = undefined; held.current = undefined;
      const ball = box.getBoundingSphere(new THREE.Sphere());
      const cam = camera as THREE.PerspectiveCamera;
      const half = Math.min((cam.fov * Math.PI) / 360, Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect));
      const { eye, up: top, sky } = cameraFor(engine.pattern!, engine.frame!.positions, "model"), up = new THREE.Vector3(...sky);
      // Straight above, the controls cannot tell which way to turn.
      const direction = new THREE.Vector3(...eye).addScaledVector(new THREE.Vector3(...top), -1e-3).normalize();
      if (cam.up.distanceTo(up) > 1e-4) { cam.up.copy(up); startControls(); }
      controls.current.target.copy(ball.center);
      cam.position.copy(ball.center).addScaledVector(direction, (ball.radius * 0.95) / Math.sin(half));
      controls.current.update();
    };
    /** Turns the work until the stitch in hand is in front, with its row on top. */
    const holdUp = (progress: Progress, stitch: number) => {
      const pattern = engine.pattern!, x = engine.frame!.positions;
      if (stitch >= pattern.stitches.length) return;
      const box = new THREE.Box3(), p = new THREE.Vector3();
      for (const s of pattern.stitches) if (made(progress, s.id)) box.expandByPoint(p.fromArray(x, 3 * s.id));
      const ball = box.getBoundingSphere(new THREE.Sphere()), cam = camera as THREE.PerspectiveCamera;
      const size = pattern.contexts[0].stitchMm, radius = Math.max(ball.radius, 5 * size), near = Math.min(1, (NEAR * size) / radius, zoomed.current);
      const half = Math.min((cam.fov * Math.PI) / 360, Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect));
      const pose = (id: number): Hold => {
        const v = workView(pattern, x, id);
        const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...v.right), new THREE.Vector3(...v.up), new THREE.Vector3(...v.eye)));
        // The closer the look, the more it is at the stitch and not at the whole piece.
        const middle = p.fromArray(x, 3 * id).clone().lerp(ball.center, near);
        return { turn, middle, away: (Math.min(radius, NEAR * size) * 1.08 * zoomed.current) / Math.sin(half) };
      };
      const goal = pose(stitch), last = held.current, part = pattern.stitches[stitch].part;
      // Each row has a model of its own, which lies as it likes. The turn starts from how the last stitch would be held in this one.
      const from = !last || last.pattern === pattern ? last : last.stitch < stitch && pattern.stitches[last.stitch]?.part === part && last.pattern.stitches[last.stitch]?.part === part ? pose(last.stitch) : undefined;
      const place = (h: Hold) => {
        held.current = { ...h, pattern, stitch, base: h.away / zoomed.current };
        cam.quaternion.copy(h.turn);
        cam.up.set(0, 1, 0).applyQuaternion(h.turn);
        cam.position.set(0, 0, h.away).applyQuaternion(h.turn).add(h.middle);
        cam.updateMatrixWorld();
        stage.aim(new THREE.Vector3(1, 0, 0).applyQuaternion(h.turn), cam.up, new THREE.Sphere(ball.center, radius), pattern.contexts[0].stitchMm);
        invalidate();
      };
      cancelAnimationFrame(turning.current?.frame ?? 0);
      glide(from, goal, place, () => { startControls(); controls.current!.target.copy(goal.middle); controls.current!.update(); });
    };
    /** Turns the whole piece, right way up, until a place on it is in front. */
    const face = (spots: number[]) => {
      const pattern = engine.pattern!, x = engine.frame!.positions, box = yarn.bounds()!, ball = box.getBoundingSphere(new THREE.Sphere()), cam = camera as THREE.PerspectiveCamera;
      const view = cameraFor(pattern, x, "model"), sky = new THREE.Vector3(...view.sky).normalize(), usual = new THREE.Vector3(...view.eye), out = new THREE.Vector3();
      const seen = spots.filter((i) => i < pattern.stitches.length), at = (i: number) => new THREE.Vector3().fromArray(x, 3 * i);
      // From the middle of its own part, as a tail on one side moves the middle of the whole.
      const middle = (part: string) => { const own = pattern.stitches.filter((q) => q.part === part), m = new THREE.Vector3(); for (const q of own) m.add(at(q.id)); return m.divideScalar(own.length); };
      if (!seen.length) return;
      for (const i of seen) {
        const s = pattern.stitches[i], mate = (k: number) => (pattern.stitches[k]?.part === s.part && pattern.stitches[k].row === s.row ? k : i), foot = s.anchors[0]?.stitch ?? i;
        const normal = at(mate(i + 1)).sub(at(mate(i - 1))).cross(at(i).sub(at(foot))).normalize(), side = normal.dot(at(i).sub(middle(s.part)).normalize());
        // On a flat piece nothing is outside, and the side that is usually seen is the right one.
        out.addScaledVector(normal, (Math.abs(side) > 0.25 ? side : normal.dot(usual)) < 0 ? -1 : 1);
      }
      const up = out.dot(sky), flat = out.clone().addScaledVector(sky, -up);
      // In the middle of the top there is no side to it, so the usual one stays.
      if (flat.length() < 0.15 * out.length()) flat.copy(usual).addScaledVector(sky, -sky.dot(usual));
      const rise = Math.max(0.12, Math.min(1.1, Math.atan2(up, flat.length())));
      const eye = flat.normalize().multiplyScalar(Math.cos(rise)).addScaledVector(sky, Math.sin(rise)), right = new THREE.Vector3().crossVectors(sky, eye).normalize(), top = new THREE.Vector3().crossVectors(eye, right);
      const half = Math.min((cam.fov * Math.PI) / 360, Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect)), away = (ball.radius * 1.02) / Math.sin(half);
      const goal: Hold = { turn: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, top, eye)), middle: ball.center.clone(), away: away * zoomed.current };
      const place = (h: Hold) => {
        held.current = { ...h, pattern, stitch: -1, base: h.away / zoomed.current };
        cam.quaternion.copy(h.turn); cam.up.copy(sky);
        cam.position.set(0, 0, h.away).applyQuaternion(h.turn).add(h.middle);
        cam.updateMatrixWorld(); invalidate();
      };
      cancelAnimationFrame(turning.current?.frame ?? 0);
      glide(held.current?.pattern === pattern && held.current.stitch === -1 ? held.current : undefined, goal, place, () => { startControls(); controls.current!.target.copy(goal.middle); controls.current!.update(); });
    };
    /** Goes from one way of holding the work to another, or there at once while the model settles, or for somebody who does not want motion. */
    const glide = (from: Hold | undefined, goal: Hold, place: (h: Hold) => void, after: () => void) => {
      const finish = () => { turning.current = undefined; place(goal); after(); };
      if (!from || !engine.frame!.result || matchMedia("(prefers-reduced-motion: reduce)").matches) { finish(); return; }
      const began = performance.now();
      const tick = () => {
        const t = Math.min(1, (performance.now() - began) / 350), e = t * t * (3 - 2 * t);
        if (t === 1) { finish(); return; }
        place({ turn: from.turn.clone().slerp(goal.turn, e), middle: from.middle.clone().lerp(goal.middle, e), away: from.away + (goal.away - from.away) * e });
        turning.current = { frame: requestAnimationFrame(tick), finish };
      };
      turning.current = { frame: requestAnimationFrame(tick), finish };
    };
    /** What is not made yet fades into the stage behind it. */
    const stageColor = () => new THREE.Color(getComputedStyle(gl.domElement.closest(".model") ?? gl.domElement).backgroundColor);
    let busy = false, waiting = false;
    /** While a model settles, the next picture waits until the last one is shown, and leaves as much time again for taps. */
    const settle = () => {
      if (engine.frame?.result) { draw(); return; }
      waiting = busy;
      if (busy) return;
      busy = true;
      const began = performance.now();
      draw();
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { busy = false; if (waiting) settle(); }, performance.now() - began > 40 ? 2 * (performance.now() - began) : 0)));
    };
    const draw = () => {
      const { pattern, frame } = engine;
      if (!pattern || !frame) return;
      // Until the model of a new row is there, the old one keeps its marks.
      if (!now.current.progress || now.current.progress.pattern === pattern) drawn.current = now.current.progress;
      const s = { ...now.current, progress: drawn.current };
      yarn.setPattern(pattern, s.look);
      yarn.setShape(frame.positions, frame.room);
      const worn = s.progress ? { ...pattern, cues: pattern.cues.filter((c) => s.progress!.lines.has(c.line)) } : pattern;
      extras.show(accessories(worn, frame.positions, cameraFor(pattern, frame.positions, "model").sky), yarn.bounds());
      yarn.setColors(s.paint, frame.strain, s.lit, s.picked, s.progress, stageColor());
      const spots = s.progress?.spots.filter((i) => pattern.stitches[i]) ?? [];
      if (spots.length) pointer.show(spots, pattern, frame.positions, cameraFor(pattern, frame.positions, "model").sky, 1.7);
      else pointer.show(s.progress && s.look !== "symbols" ? [...s.progress.now].filter((i) => pattern.stitches[i]) : [], pattern, frame.positions);
      handle.show(s.pull, frame.positions, pattern.contexts[0].stitchMm);
      if (follow.current) look();
      const box = yarn.bounds();
      const free = !s.progress || s.progress.hold === undefined || s.progress.spots.length > 0;
      stage.showGround(free);
      if (box && free) stage.set(cameraFor(pattern, frame.positions, "model"), frame.positions, box.getBoundingSphere(new THREE.Sphere()), pattern.contexts[0].stitchMm);
      invalidate();
    };
    engine.onFrame = settle;
    // The other looks do not show how the yarn lies.
    engine.onRoom = () => { if (now.current.look === "yarn") settle(); };
    draw();
    // Lets the automated tests find a stitch on the screen.
    (window as unknown as { skeinScreen?: unknown }).skeinScreen = (id: number) => {
      const p = new THREE.Vector3().fromArray(engine.frame!.positions, 3 * id).project(camera), r = gl.domElement.getBoundingClientRect();
      return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
    };
    /** Turns the model until a stitch is in front. */
    engine.turnTo = (stitch) => {
      if (!yarn.bounds() || !engine.frame || !controls.current) return;
      follow.current = false;
      face([stitch]);
      held.current = undefined;
    };
    engine.picture = (side) => {
      const { pattern, frame } = engine, box = yarn.bounds(), s = now.current;
      if (!pattern || !frame?.room || !box || s.progress) return undefined;
      const cam = camera as THREE.PerspectiveCamera, was = { at: cam.position.clone(), turn: cam.quaternion.clone(), aspect: cam.aspect, ratio: gl.getPixelRatio(), size: gl.getSize(new THREE.Vector2()) }, ball = box.getBoundingSphere(new THREE.Sphere());
      const out = new THREE.Vector3(0, 0, 1).applyQuaternion(cam.quaternion);
      cam.aspect = 1; cam.position.copy(ball.center).addScaledVector(out, ball.radius / Math.sin((cam.fov * Math.PI) / 360)); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      if (s.look !== "yarn") { yarn.setPattern(pattern, "yarn"); yarn.setShape(frame.positions, frame.room); }
      yarn.setColors("yarn", frame.strain, new Set(), undefined);
      gl.setPixelRatio(1); gl.setSize(side, side, false);
      gl.render(scene, cam);
      const to = document.createElement("canvas");
      to.width = to.height = side;
      to.getContext("2d")!.drawImage(gl.domElement, 0, 0);
      cam.position.copy(was.at); cam.quaternion.copy(was.turn); cam.aspect = was.aspect; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      gl.setPixelRatio(was.ratio); gl.setSize(was.size.x, was.size.y, false);
      if (s.look !== "yarn") { yarn.setPattern(pattern, s.look); yarn.setShape(frame.positions, frame.room); }
      yarn.setColors(s.paint, frame.strain, s.lit, s.picked, undefined, stageColor());
      invalidate();
      return to.toDataURL("image/webp", 0.92);
    };
    engine.capture = () => {
      const from = gl.domElement, side = Math.min(from.width, from.height), to = document.createElement("canvas");
      if (side < 40) return undefined;
      to.width = to.height = 320;
      // The picture is gone from the canvas once the browser has shown it.
      // It shows the yarn as it is, without the marks for the next stitches, and a little smaller so that nothing is cut off.
      const s = now.current, cam = camera as THREE.PerspectiveCamera, zoom = cam.zoom;
      const wear = (look: Look) => { if (s.look === "yarn" || !engine.pattern || !engine.frame) return; yarn.setPattern(engine.pattern, look); yarn.setShape(engine.frame.positions, engine.frame.room); };
      wear("yarn");
      if (engine.pattern && engine.frame) yarn.setColors("yarn", engine.frame.strain, new Set(), undefined, s.progress && { ...s.progress, now: new Set() });
      cam.zoom = zoom * 0.86; cam.updateProjectionMatrix();
      gl.render(scene, camera);
      to.getContext("2d")!.drawImage(from, (from.width - side) / 2, (from.height - side) / 2, side, side, 0, 0, 320, 320);
      cam.zoom = zoom; cam.updateProjectionMatrix();
      wear(s.look);
      if (engine.pattern && engine.frame) yarn.setColors(s.paint, engine.frame.strain, s.lit, s.picked, s.progress, stageColor());
      invalidate();
      return to.toDataURL("image/webp", 0.8);
    };
    (window as unknown as { skeinPicture?: unknown }).skeinPicture = () => (engine.frame?.room ? engine.capture?.() : undefined);
    const seen = new ResizeObserver(() => { if (follow.current) requestAnimationFrame(() => { look(); invalidate(); }); });
    seen.observe(gl.domElement);
    return () => { engine.onFrame = engine.onRoom = engine.capture = engine.picture = engine.turnTo = undefined; seen.disconnect(); };
  }, [engine, yarn, handle, stage, extras, pointer, camera, gl, scene, invalidate]);

  useEffect(() => { engine.onFrame?.(); }, [engine, paint, look_, lit, progress, picked, pull]);
  useEffect(() => { follow.current = true; now.current.onTurned(false); zoomed.current = 1; engine.onFrame?.(); }, [engine, fit]);
  // The next stitch picks the work up again, also after somebody has turned it to look at the back.
  const row = `${progress?.hold} ${progress?.spots.join()} ${progress?.step}`, following = progress !== undefined;
  useEffect(() => { if (!following) held.current = undefined; follow.current = true; now.current.onTurned(false); engine.onFrame?.(); }, [engine, row, following]);

  useEffect(() => {
    const el = gl.domElement, host = el.parentElement!;
    const ray = new THREE.Raycaster(), plane = new THREE.Plane(), hit = new THREE.Vector3();
    let down: { id: number; x: number; y: number; moved: boolean } | undefined;
    let drag: { id: number; stitch: number } | undefined;
    const fingers = new Set<number>();

    const aim = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
    };
    const start = (e: PointerEvent) => {
      if (turning.current) { cancelAnimationFrame(turning.current.frame); turning.current.finish(); }
      fingers.add(e.pointerId);
      if (drag) { e.stopPropagation(); return; }
      down = fingers.size === 1 && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false } : undefined;
      if (now.current.tool !== "pull" || !down) return;
      const stitch = nearest(engine, camera, el, e, e.pointerType === "mouse" ? 16 : 30);
      if (stitch === undefined) return;
      // The orbit controls listen on the canvas itself and must not see this one.
      e.stopPropagation(); e.preventDefault();
      drag = { id: e.pointerId, stitch };
      host.setPointerCapture(e.pointerId);
      follow.current = false;
      plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), hit.fromArray(engine.frame!.positions, 3 * stitch));
    };
    const move = (e: PointerEvent) => {
      if (down && e.pointerId === down.id && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) down.moved = true;
      if (!drag || e.pointerId !== drag.id || !down?.moved) return;
      aim(e);
      if (ray.ray.intersectPlane(plane, hit)) now.current.onPull({ stitch: drag.stitch, at: [hit.x, hit.y, hit.z] });
    };
    const end = (e: PointerEvent) => {
      fingers.delete(e.pointerId);
      if (down?.id === e.pointerId && !down.moved && e.type === "pointerup") now.current.onPick(nearest(engine, camera, el, e, e.pointerType === "mouse" ? 14 : 26));
      if (down?.id === e.pointerId) down = undefined;
      if (drag?.id === e.pointerId) drag = undefined;
    };
    host.addEventListener("pointerdown", start, true);
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end);
    return () => {
      host.removeEventListener("pointerdown", start, true);
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end);
    };
  }, [engine, camera, gl]);

  return null;
}

/** The counted stitch under a finger. Stitches on the near side win over those behind them. */
function nearest(engine: Engine, camera: THREE.Camera, el: HTMLElement, e: PointerEvent, reach: number): number | undefined {
  const { pattern, frame } = engine;
  if (!pattern || !frame) return undefined;
  const r = el.getBoundingClientRect(), p = new THREE.Vector3(), eye = camera.position;
  const found: { id: number; off: number; depth: number }[] = [];
  for (const s of pattern.stitches) {
    if (!s.counted) continue;
    p.fromArray(frame.positions, 3 * s.id);
    const depth = p.distanceTo(eye);
    p.project(camera);
    const off = Math.hypot(r.left + ((p.x + 1) / 2) * r.width - e.clientX, r.top + ((1 - p.y) / 2) * r.height - e.clientY);
    if (off <= reach && Math.abs(p.z) <= 1) found.push({ id: s.id, off, depth });
  }
  const front = Math.min(...found.map((f) => f.depth)) + 1.5 * pattern.contexts[0].stitchMm;
  return found.filter((f) => f.depth <= front).sort((a, b) => a.off - b.off || a.id - b.id)[0]?.id;
}

function made(progress: Progress | undefined, id: number): boolean {
  return !progress || progress.made.has(id);
}

/** What the colours stand for. */
export type Paint = "yarn" | "stitch" | "strain";

/** How fast the plies wind around the yarn: radians of three plies for each radius along it. */
const WIND = "3.1";

/** The yarn, or the symbols of the stitches, as tubes that are bent on the graphics card, with the fabric behind them. */
class YarnMesh {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshStandardMaterial>;
  private readonly skin = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
  private pattern: Pattern | undefined;
  private soft = { value: 0 };
  /** The usual radius of the yarn, which sets how long a twist is, also where the yarn is squeezed. */
  private thick = { value: 1 };
  private look: Look | undefined;
  /** Symbols are drawn a little closer than they are, so that the fabric does not swallow half of them. */
  private lift = { value: 0 };
  private shape!: (x: ArrayLike<number>, room?: Room | "last") => Tubes;
  private tubes!: Tubes;
  private at!: THREE.InstancedInterleavedBuffer;
  private across!: THREE.InstancedInterleavedBuffer;
  private pressed!: THREE.InstancedInterleavedBuffer;
  private color!: THREE.InstancedBufferAttribute;
  private triangles: number[] = [];
  private box: THREE.Box3 | undefined;

  constructor() {
    this.mesh = this.strand();
    const shadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    shadow.onBeforeCompile = (shader) => {
      this.place(shader);
      // Shadows have no normals, so the tube is worked out where the position is made.
      shader.vertexShader = shader.vertexShader.replace("vec3 transformed =", "bendTube(); vec3 transformed =").replace("vTangent = normalMatrix * tubeTangent;", "");
    };
    this.mesh.customDepthMaterial = shadow;
    this.mesh.castShadow = this.skin.castShadow = this.skin.receiveShadow = true;
    this.skin.frustumCulled = false;
    this.group.add(this.skin, this.mesh);
  }

  /** The yarn. In the preview it is three plies of fine fibres, wound around each other. */
  private strand(): typeof this.mesh {
    const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0 });
    material.onBeforeCompile = (shader) => {
      this.place(shader);
      shader.uniforms.lift = this.lift;
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "uniform float lift;\n#include <common>")
        .replace("#include <project_vertex>", "#include <project_vertex>\nmvPosition.xyz -= normalize(mvPosition.xyz) * lift; gl_Position = projectionMatrix * mvPosition;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
          varying vec3 vYarn; varying vec3 vTangent; varying vec3 vAt; uniform float soft;
          float speck(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
          // Noise that closes around the strand: \`round\` steps lead back to where it began.
          float grain(vec2 p, float round) { vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); float a = mod(i.x, round), b = mod(i.x + 1., round);
            return mix(mix(speck(vec2(a, i.y)), speck(vec2(b, i.y)), f.x), mix(speck(vec2(a, i.y + 1.)), speck(vec2(b, i.y + 1.)), f.x), f.y); }`)
        .replace("vec4 diffuseColor = vec4( diffuse, opacity );", `// Never true. A shader that may discard keeps phones from hiding yarn by a rough guess of its depth.
          if (vAt.z < -1.) discard;
          float turn = vAt.x * 3. + vAt.y * ${WIND}, ply = fract(turn / 6.2832) * 2. - 1.;
          // From far away the plies and the fibres are finer than a pixel, and only their mean is left.
          float near = soft * (1. - smoothstep(.9, 2.8, fwidth(turn)));
          float lay = (vAt.x + vAt.y * .3) / 6.2832, fine = soft * (1. - smoothstep(.012, .04, fwidth(lay)));
          float fibre = .6 * grain(vec2(lay * 30., vAt.y * .45), 30.) + .4 * grain(vec2(lay * 74., vAt.y * .8 + 7.), 74.) - .5;
          float valley = mix(.92, .62 + .4 * sqrt(max(0., 1. - .97 * ply * ply)), near);
          float dye = 1. + .1 * (grain(vec2(vAt.y * .11, 3.), 997.) - .5);
          vec4 diffuseColor = vec4(vYarn * mix(1., valley * dye * (1. + .8 * fibre * fine) * mix(.12, 1., smoothstep(.1, .95, vAt.z)), soft), opacity);`)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
          { vec3 t = normalize(vTangent), b = cross(t, normal), over = normalize(3. * b + ${WIND} * t);
            float tilt = ply * .5 * near;
            normal = normalize(normal * cos(tilt) + over * sin(tilt) + b * fibre * .8 * fine); }`)
        .replace("#include <opaque_fragment>", `// Fine fibres that stand off the yarn catch the light along its edge.
          { float edge = 1. - saturate(dot(normal, normalize(vViewPosition)));
            outgoingLight += soft * mix(vYarn, vec3(dot(vYarn, vec3(.33))), .3) * .2 * edge * edge * vAt.z; }
          #include <opaque_fragment>`);
    };
    const mesh = new THREE.Mesh(tube(), material);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    return mesh;
  }

  /** The room that lights the yarn from all sides. */
  setRoom(room: THREE.Texture): void { this.mesh.material.envMap = room; this.mesh.material.needsUpdate = true; }

  /** Puts each piece of tube between two samples, square to the bend at either end, for the picture and for its shadow. */
  private place(shader: THREE.WebGLProgramParametersWithUniforms): void {
    shader.uniforms.soft = this.soft; shader.uniforms.thick = this.thick;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        // Some phones work out every position twice, first to find what is hidden. Both must agree to the last bit, or the yarn hides itself.
        invariant gl_Position;
        attribute vec4 aBefore; attribute vec4 aStart; attribute vec4 aEnd; attribute vec4 aAfter;
        attribute vec4 aAcross; attribute vec4 aAcrossEnd; attribute vec4 aPressA; attribute vec4 aPressB; attribute vec4 aPressC; attribute vec4 aPressD; attribute vec2 aOpen; attribute vec4 aColor;
        uniform float soft; uniform float thick; varying vec3 vYarn; varying vec3 vTangent; varying vec3 vAt;
        vec3 tubeTangent, tubeOut, tubeFace; vec4 tubeAt; float tubeReach;
        // Without an index into a vector, which not every graphics card gets right.
        float side8(vec4 a, vec4 b, float k) { float i = mod(k, 8.); vec4 at = vec4(0., 1., 2., 3.); return dot(a, step(abs(at - i), vec4(.5))) + dot(b, step(abs(at + 4. - i), vec4(.5))); }
        void bendTube() {
          bool end = position.y > .5;
          vec3 d = end ? aAfter.xyz - aStart.xyz : aEnd.xyz - aBefore.xyz;
          vec3 side = end ? aAcrossEnd.xyz : aAcross.xyz;
          tubeAt = end ? aEnd : aStart;
          tubeTangent = length(d) > 1e-6 ? normalize(d) : vec3(0., 1., 0.);
          side = normalize(side - dot(side, tubeTangent) * tubeTangent);
          vec3 over = cross(tubeTangent, side);
          tubeOut = cos(position.x) * side + sin(position.x) * over;
          // Yarn is flat where other yarn presses on it.
          float k = position.x / 6.2832 * 8., low = floor(k + .001);
          vec4 a = end ? aPressC : aPressA, b = end ? aPressD : aPressB;
          tubeReach = mix(1., mix(side8(a, b, low), side8(a, b, low + 1.), clamp(k - low, 0., 1.)), soft);
          float slope = (side8(a, b, low + 1.) - side8(a, b, low + 7.)) / 1.5708 * soft;
          tubeFace = normalize(tubeOut * tubeReach - .8 * slope * (cos(position.x) * over - sin(position.x) * side));
        }
        // Plies bulge, and yarn is never equally thick all along.
        float plump() { float ply = fract((vAt.x * 3. + vAt.y * ${WIND}) / 6.2832) * 2. - 1.;
          return 1. + soft * (.01 + .07 * (sqrt(1. - .9 * ply * ply) - .72) + .035 * sin(vAt.y * .37) + .03 * sin(vAt.y * .83 + 2.)); }`)
      .replace("#include <beginnormal_vertex>", "bendTube(); vec3 objectNormal = tubeFace;")
      .replace("#include <begin_vertex>", `vYarn = aColor.rgb;
        vTangent = normalMatrix * tubeTangent;
        vAt = vec3(position.x, (position.y > .5 ? aAcrossEnd.w : aAcross.w) / thick, (position.y > .5 ? aOpen.y : aOpen.x) * mix(1., smoothstep(.25, 1., tubeReach), .75 * soft));
        vec3 transformed = aColor.a < .5 ? vec3(0.) : tubeAt.xyz + tubeOut * tubeAt.w * tubeReach * plump();`);
  }

  setPattern(pattern: Pattern, look: Look): void {
    if (pattern === this.pattern && look === this.look) return;
    this.pattern = pattern; this.look = look;
    const soft = look === "yarn";
    this.soft.value = soft ? 1 : 0;
    this.mesh.material.envMapIntensity = soft ? 0.26 : 0;
    this.thick.value = 0.2 * (pattern.contexts[0]?.stitchMm || 5);
    this.lift.value = look !== "symbols" ? 0 : 0.22 * (pattern.contexts[0]?.stitchMm ?? 0);
    this.shape = tubes(pattern, look);
    const { count: n, open } = (this.tubes = this.shape(new Float32Array(3 * pattern.stitches.length), "last"));
    this.mesh.geometry.dispose();
    // Plies need more sides, except where a stitch is only a few pixels.
    const g = tube(soft && pattern.stitches.length < 5000 ? 12 : 8);
    // Each piece of tube reads four samples in a row, so the buffer has one more at either end.
    const samples = (size: number) => new THREE.InstancedInterleavedBuffer(new Float32Array(size * (n + 3)), size, 1);
    this.at = samples(4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedInterleavedBuffer; this.across = samples(4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedInterleavedBuffer;
    ["aBefore", "aStart", "aEnd", "aAfter"].forEach((name, k) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.at, 4, 4 * k)));
    ["aAcross", "aAcrossEnd"].forEach((name, k) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.across, 4, 4 * (k + 1))));
    this.pressed = samples(8);
    (this.pressed.array as Float32Array).fill(1);
    ["aPressA", "aPressB", "aPressC", "aPressD"].forEach((name, k) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.pressed, 4, 8 + 4 * k)));
    const deep = samples(1);
    deep.array.set(open, 1);
    g.setAttribute("aOpen", new THREE.InterleavedBufferAttribute(deep, 2, 1));
    g.setAttribute("aColor", (this.color = new THREE.InstancedBufferAttribute(new Float32Array(4 * n), 4)));
    g.instanceCount = n;
    this.mesh.geometry = g;

    // The gaps between plain bars stay open.
    this.skin.visible = look !== "clear";
    this.triangles = fabric(pattern, buildModel(pattern).faces);
    if (soft) {
      // Only stuffing fills the gaps between the loops. Through other fabric one can see.
      const full = new Set(pattern.cues.flatMap((c) => (c.type === "stuff" ? c.parts : [])));
      this.triangles = this.triangles.filter((_, i) => full.has(pattern.stitches[this.triangles[i - (i % 3)]].part));
    }
    this.skin.geometry.dispose();
    this.skin.geometry = new THREE.BufferGeometry();
    for (const name of ["position", "color"]) this.skin.geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(3 * pattern.stitches.length), 3));
    this.skin.material.transparent = !soft; this.skin.material.opacity = soft ? 1 : 0.86;
    this.skin.material.needsUpdate = true;
  }

  setShape(x: Float32Array, room?: Room): void {
    this.tubes = this.shape(x, room ?? "last");
    this.at.array.set(this.tubes.at, 4); this.across.array.set(this.tubes.across, 4);
    if (this.tubes.room) { this.pressed.array.set(this.tubes.room.pressed, 8); this.pressed.needsUpdate = true; }
    this.at.needsUpdate = this.across.needsUpdate = true;
    const p = this.skin.geometry.getAttribute("position") as THREE.BufferAttribute;
    p.array.set(x); p.needsUpdate = true;
    this.box = x.length ? new THREE.Box3().setFromArray(x) : undefined;
  }

  setColors(paint: Paint, strain: Float32Array, lit: ReadonlySet<number>, picked: number | undefined, progress?: Progress, ground = new THREE.Color("#fff")): void {
    const pattern = this.pattern!, soft = this.look === "yarn", clear = this.look === "clear", c = new THREE.Color(), out = this.color.array, { stitch, joined, open, count } = this.tubes;
    const shows = pattern.stitches.map((s) => made(progress, s.id));
    const skin = this.skin.geometry.getAttribute("color") as THREE.BufferAttribute;
    const colors = pattern.stitches.map((s) => {
      const base = paint === "strain" ? strainColor(strain[s.id], TUNING.strainLimit) : paint === "stitch" ? kindColor(s.kind) : yarnColor(pattern, s.id);
      const { sign, fabric } = paint === "yarn" && !soft && !clear ? symbolColors(base) : { sign: base, fabric: mix(base, [255, 255, 255], 0.7) };
      const set = ([r, g, b]: readonly number[]) => c.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
      // In the preview the skin is the dark between the loops.
      set(soft ? base : fabric); if (soft) c.multiplyScalar(0.42);
      skin.setXYZ(s.id, c.r, c.g, c.b);
      set(sign);
      if (s.id === picked || progress?.now.has(s.id)) c.lerp(against(c, PICKED), 0.85);
      else if (lit.has(s.id)) { if (progress) c.lerp(ground, 0.68); else c.lerp(against(c, MARK), 0.75); }
      const thread = mix(fabric, sign, 0.45);
      return { stitch: [c.r, c.g, c.b], thread: set(thread).toArray() };
    });
    for (let i = 0; i < count; i++) {
      const id = stitch[i], [r, g, b] = this.look === "symbols" && open[i] === 0 ? colors[id].thread : colors[id].stitch, dim = clear ? open[i] : 1;
      out[4 * i] = r * dim; out[4 * i + 1] = g * dim; out[4 * i + 2] = b * dim;
      out[4 * i + 3] = joined[i] && shows[id] && shows[stitch[i + 1]] ? 1 : 0;
    }
    this.color.needsUpdate = skin.needsUpdate = true;
    const visible = progress ? this.triangles.filter((_, i) => { const t = i - (i % 3); return shows[this.triangles[t]] && shows[this.triangles[t + 1]] && shows[this.triangles[t + 2]]; }) : this.triangles;
    this.skin.geometry.setIndex(visible);
    this.skin.geometry.computeVertexNormals();
  }

  bounds(): THREE.Box3 | undefined { return this.box; }
  dispose(): void { this.mesh.geometry.dispose(); this.skin.geometry.dispose(); for (const m of [this.mesh, this.skin]) m.material.dispose(); this.mesh.customDepthMaterial!.dispose(); }
}

/** Eyes, beads, glued shapes and embroidery. */
class Extras {
  readonly group = new THREE.Group();
  private readonly matt = this.surface({ roughness: 0.95 });
  private readonly gloss = this.surface({ roughness: 0.18 });

  setRoom(room: THREE.Texture): void { for (const m of [this.matt, this.gloss]) { m.material.envMap = room; m.material.envMapIntensity = m === this.gloss ? 0.3 : 0.2; m.material.needsUpdate = true; } }

  private surface(look: THREE.MeshStandardMaterialParameters): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, ...look }));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }

  /** Draws them, and widens `box` so that they fit in the picture. */
  show({ positions, normals, colors, glossy }: Accessories, box: THREE.Box3 | undefined): void {
    const c = new THREE.Color(), p = new THREE.Vector3();
    for (const [mesh, wanted] of [[this.matt, false], [this.gloss, true]] as const) {
      const at: number[] = [], out: number[] = [], paint: number[] = [];
      colors.forEach(([r, g, b], k) => {
        if (glossy[k] !== wanted) return;
        c.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
        for (let i = 9 * k; i < 9 * k + 9; i++) { at.push(positions[i]); out.push(normals[i]); }
        for (let i = 0; i < 3; i++) paint.push(c.r, c.g, c.b);
      });
      mesh.visible = at.length > 0;
      if (!at.length) continue;
      const g = mesh.geometry, old = g.getAttribute("position");
      // Buffers on the graphics card cannot grow, so more triangles need new ones.
      if (old?.count !== at.length / 3) {
        g.dispose();
        for (const name of ["position", "normal", "color"]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(at.length), 3));
      }
      for (const [name, values] of [["position", at], ["normal", out], ["color", paint]] as const) {
        const a = g.getAttribute(name) as THREE.BufferAttribute;
        a.array.set(values); a.needsUpdate = true;
      }
    }
    if (box) for (let i = 0; i < positions.length; i += 3) box.expandByPoint(p.fromArray(positions, i));
  }
  dispose(): void { for (const m of [this.matt, this.gloss]) { m.geometry.dispose(); m.material.dispose(); } }
}

/** The light, and a ground that shows nothing but the shadow on it. */
class Stage {
  readonly group = new THREE.Group();
  private readonly sun = new THREE.DirectionalLight("#fff1dd", 3.1);
  private readonly sky = new THREE.HemisphereLight("#f4f7ff", "#8a7f86", 1.35);
  private readonly ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ color: "#2a2233", opacity: 0.3 }));

  constructor() {
    this.group.add(this.sun, this.sun.target, this.sky, this.ground);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 5;
    this.ground.receiveShadow = true;
    // The shadow on the ground is wide and soft, as in a bright room.
    this.ground.material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace("( 1.0 - getShadowMask() )", "groundShade()").replace("void main() {", `float groundShade() {
          vec3 at = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w; at.z += directionalLightShadows[0].shadowBias;
          if (at.x < 0. || at.x > 1. || at.y < 0. || at.y > 1. || at.z > 1.) return 0.;
          float phi = interleavedGradientNoise(gl_FragCoord.xy) * 6.2832, sum = 0.;
          for (int i = 0; i < 28; i++) sum += texture(directionalShadowMap[0], vec3(at.xy + vogelDiskSample(i, 28, phi) * .022, at.z));
          return 1. - sum / 28.; }
        void main() {`);
    };
  }

  /** Work in hand does not lie on anything. */
  showGround(yes: boolean): void { this.ground.visible = yes; }

  /** Lights the model as the pictures does, from the upper left of its angle. */
  set({ right, sky }: Camera, x: Float32Array, ball: THREE.Sphere, stitch: number): void {
    const up = new THREE.Vector3(...sky);
    this.aim(new THREE.Vector3(...right), up, ball, stitch);
    let low = Infinity;
    for (let i = 0; i < x.length; i += 3) low = Math.min(low, x[i] * up.x + x[i + 1] * up.y + x[i + 2] * up.z);
    this.ground.position.copy(ball.center).addScaledVector(up, low - 0.3 * stitch - ball.center.dot(up));
    this.ground.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), up);
    this.ground.scale.setScalar(20 * ball.radius);
  }

  /** Light from the upper left. */
  aim(side: THREE.Vector3, up: THREE.Vector3, ball: THREE.Sphere, stitch: number): void {
    const front = new THREE.Vector3().crossVectors(side, up);
    const light = up.clone().addScaledVector(side, -0.6).addScaledVector(front, 0.55).normalize();
    this.sky.position.copy(up);
    this.sun.target.position.copy(ball.center);
    this.sun.position.copy(ball.center).addScaledVector(light, 4 * ball.radius);
    const s = this.sun.shadow, c = s.camera, r = 1.1 * ball.radius;
    c.left = c.bottom = -r; c.right = c.top = r; c.near = ball.radius; c.far = 12 * ball.radius;
    c.updateProjectionMatrix();
    s.normalBias = 0.25 * stitch;
    s.bias = -0.0005;
  }
  dispose(): void { this.sun.dispose(); this.sky.dispose(); this.ground.geometry.dispose(); this.ground.material.dispose(); }
}

/** A piece of tube: `x` is the angle around it, and `y` says which end a corner belongs to. */
function tube(around = 8): THREE.InstancedBufferGeometry {
  const position: number[] = [], index: number[] = [];
  for (let i = 0; i <= around; i++) for (const end of [0, 1]) position.push((i / around) * Math.PI * 2, end, 0);
  for (let i = 0; i < around; i++) { const q = 2 * i; index.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(position.length), 3));
  g.setIndex(index);
  g.instanceCount = 0;
  return g;
}

/** An arrow over the stitch in hand, as large in every piece, for a stitch can be a few pixels wide. */
class Pointer {
  readonly sprite: THREE.Sprite;
  private readonly picture = document.createElement("canvas");
  private color = "";
  constructor() {
    this.picture.width = this.picture.height = 64;
    const map = new THREE.CanvasTexture(this.picture); map.colorSpace = THREE.SRGBColorSpace;
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, sizeAttenuation: false, transparent: true, toneMapped: false }));
    this.sprite.renderOrder = 9; this.sprite.visible = false; this.sprite.center.set(0.5, 0); this.sprite.scale.setScalar(0.055);
  }
  private paint(color: string): void {
    if (color === this.color) return;
    this.color = color;
    const g = this.picture.getContext("2d")!;
    g.beginPath(); g.moveTo(10, 8); g.lineTo(54, 8); g.lineTo(32, 48); g.closePath();
    g.lineJoin = "round"; g.lineWidth = 14; g.strokeStyle = "#fff"; g.stroke(); g.lineWidth = 5; g.fillStyle = g.strokeStyle = color; g.fill(); g.stroke();
    this.sprite.material.map!.needsUpdate = true;
  }
  show(now: number[], pattern: Pattern, x: Float32Array, above = now.length ? workView(pattern, x, now[0]).up : undefined, off = 0.6): void {
    this.sprite.visible = now.length > 0;
    if (!now.length) return;
    this.paint(markColors(yarnColor(pattern, now[0])).other ? "#00804f" : "#d11b50");
    const at = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(...above!);
    for (const i of now) at.addScaledVector(p.fromArray(x, 3 * i), 1 / now.length);
    this.sprite.position.copy(at.addScaledVector(up, pattern.contexts[0].stitchMm * off));
  }
  dispose(): void { this.sprite.material.map!.dispose(); this.sprite.material.dispose(); }
}

/** The point that a pulled stitch is drawn toward, and a line to the stitch. */
class PullHandle {
  readonly group = new THREE.Group();
  private readonly ball = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: PICKED[0], depthTest: false, transparent: true }));
  private readonly line = new THREE.Line(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3)), new THREE.LineBasicMaterial({ color: PICKED[0], depthTest: false, transparent: true }));
  constructor() { this.group.add(this.line, this.ball); this.line.frustumCulled = false; this.group.renderOrder = 10; this.group.visible = false; }
  show(pull: Pull | undefined, x: Float32Array, size: number): void {
    this.group.visible = pull !== undefined;
    if (!pull) return;
    this.ball.position.fromArray(pull.at); this.ball.scale.setScalar(size * 0.3);
    const p = this.line.geometry.getAttribute("position") as THREE.BufferAttribute;
    p.setXYZ(0, ...pull.at); p.setXYZ(1, x[3 * pull.stitch], x[3 * pull.stitch + 1], x[3 * pull.stitch + 2]); p.needsUpdate = true;
  }
  dispose(): void { this.ball.geometry.dispose(); this.ball.material.dispose(); this.line.geometry.dispose(); this.line.material.dispose(); }
}
