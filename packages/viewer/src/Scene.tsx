import { Canvas, useThree } from "@react-three/fiber";
import { accessories, cameraFor, plumpStrands, workView, segments, strainColor, TUNING, yarnColor, type Accessories, type Camera, type Pattern } from "@skein/core";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Engine } from "./engine.js";

export type Tool = "turn" | "pull";
export interface Pull { stitch: number; at: [number, number, number] }

export interface Progress {
  madeTo: number; lines: ReadonlySet<number | undefined>;
  /** The pieces in hand. The others are out of the way until the finishing. */
  parts: ReadonlySet<string> | undefined;
  /** The stitches to make now. */
  now: ReadonlySet<number>;
  /** The stitch to hold the work by. Missing in the finishing, which looks at the whole model. */
  hold: number | undefined;
}

interface Props {
  engine: Engine;
  tool: Tool;
  strain: boolean;
  /** Plump, fuzzy yarn as in the finished piece, instead of sharp stitches. */
  soft: boolean;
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
}

export function Scene(props: Props) {
  return (
    <Canvas shadows={{ type: THREE.PCFShadowMap }} frameloop="demand" dpr={[1, 2]} camera={{ fov: 32, near: 1, far: 20000, position: [160, 130, 260] }} gl={{ antialias: true, powerPreference: "high-performance" }}
      role="img" aria-label="3D model of the pattern">
      <Model {...props} />
    </Canvas>
  );
}

interface Hold { turn: THREE.Quaternion; middle: THREE.Vector3; away: number }

const MARK = [new THREE.Color("#ffb300"), new THREE.Color("#2f8fff")], PICKED = [new THREE.Color("#ff3d6e"), new THREE.Color("#00a86b")];
/** The first colour, unless the yarn is too much like it to tell them apart. */
function against(yarn: THREE.Color, [first, second]: THREE.Color[]): THREE.Color {
  const off = (c: THREE.Color) => Math.hypot(c.r - yarn.r, c.g - yarn.g, c.b - yarn.b);
  return off(first) > 0.45 || off(first) > off(second) ? first : second;
}

function Model({ engine, tool, strain, soft, lit, progress, picked, pull, fit, onPick, onPull }: Props) {
  const { gl, camera, scene, invalidate } = useThree();
  const yarn = useMemo(() => new YarnMesh(), []);
  const handle = useMemo(() => new PullHandle(), []);
  const stage = useMemo(() => new Stage(), []);
  const extras = useMemo(() => new Extras(), []);
  const controls = useRef<OrbitControls>(undefined);
  /** Follow the model with the camera until the person moves it. */
  const follow = useRef(true);
  /** How the work is held while following the pattern, and the turn it is making. */
  const held = useRef<Hold>(undefined);
  const turning = useRef<{ frame: number; finish(): void }>(undefined);
  const now = useRef({ tool, strain, soft, lit, progress, picked, pull, onPick, onPull });
  now.current = { tool, strain, soft, lit, progress, picked, pull, onPick, onPull };

  useEffect(() => {
    const fill = new THREE.DirectionalLight("#ffffff", 0.5);
    camera.add(fill);                      // keeps the side away from the sun readable
    scene.add(camera, extras.group, stage.group, yarn.group, handle.group);
    return () => { camera.remove(fill); scene.remove(camera, extras.group, stage.group, yarn.group, handle.group); yarn.dispose(); handle.dispose(); stage.dispose(); extras.dispose(); };
  }, [camera, scene, yarn, handle, stage, extras]);

  useEffect(() => {
    startControls();
    return () => { controls.current?.dispose(); controls.current = undefined; };
  }, [camera, gl, invalidate]);

  /** The controls take the camera's way up when they are made, so a change of it needs new ones. */
  function startControls(): void {
    controls.current?.dispose();
    const c = (controls.current = new OrbitControls(camera, gl.domElement));
    c.enableDamping = false;
    c.addEventListener("start", () => { follow.current = false; });
    c.addEventListener("change", () => invalidate());
  }

  useEffect(() => {
    const look = () => {
      const box = yarn.bounds();
      if (!box || !controls.current) return;
      const { progress } = now.current;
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
      for (const s of pattern.stitches) if (made(pattern, progress, s.id)) box.expandByPoint(p.fromArray(x, 3 * s.id));
      const ball = box.getBoundingSphere(new THREE.Sphere()), cam = camera as THREE.PerspectiveCamera;
      const radius = Math.max(ball.radius, 5 * pattern.contexts[0].stitchMm);
      const half = Math.min((cam.fov * Math.PI) / 360, Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect));
      const v = workView(pattern, x, stitch);
      const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...v.right), new THREE.Vector3(...v.up), new THREE.Vector3(...v.eye)));
      const goal = { turn, middle: ball.center, away: (radius * 1.1) / Math.sin(half) }, from = held.current;
      const place = (h: Hold) => {
        held.current = h;
        cam.quaternion.copy(h.turn);
        cam.up.set(0, 1, 0).applyQuaternion(h.turn);
        cam.position.set(0, 0, h.away).applyQuaternion(h.turn).add(h.middle);
        cam.updateMatrixWorld();
        stage.aim(new THREE.Vector3(1, 0, 0).applyQuaternion(h.turn), cam.up, new THREE.Sphere(h.middle, radius), pattern.contexts[0].stitchMm);
        invalidate();
      };
      cancelAnimationFrame(turning.current?.frame ?? 0);
      const finish = () => { turning.current = undefined; place(goal); startControls(); controls.current!.target.copy(goal.middle); controls.current!.update(); };
      // A model that is still settling, or somebody who does not want motion, gets there at once.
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
    const draw = () => {
      const { pattern, frame } = engine;
      if (!pattern || !frame) return;
      const s = now.current;
      yarn.setPattern(pattern, s.soft);
      yarn.setShape(frame.positions);
      const inHand = (id: number) => !s.progress?.parts || s.progress.parts.has(pattern.stitches[id].part);
      const worn = s.progress ? { ...pattern, cues: pattern.cues.filter((c) => s.progress!.lines.has(c.line) && (!("stitch" in c) || inHand(c.stitch)) && (!("stitches" in c) || c.stitches.every(inHand))) } : pattern;
      extras.show(accessories(worn, frame.positions, cameraFor(pattern, frame.positions, "model").sky), yarn.bounds());
      yarn.setColors(s.strain ? frame.strain : undefined, s.lit, s.picked, s.progress);
      handle.show(s.pull, frame.positions, pattern.contexts[0].stitchMm);
      if (follow.current) look();
      const box = yarn.bounds();
      stage.showGround(!s.progress || s.progress.hold === undefined);
      if (box && s.progress?.hold === undefined) stage.set(cameraFor(pattern, frame.positions, "model"), frame.positions, box.getBoundingSphere(new THREE.Sphere()), pattern.contexts[0].stitchMm);
      invalidate();
    };
    engine.onFrame = draw;
    draw();
    // Lets the automated tests find a stitch on the screen.
    (window as unknown as { skeinScreen?: unknown }).skeinScreen = (id: number) => {
      const p = new THREE.Vector3().fromArray(engine.frame!.positions, 3 * id).project(camera), r = gl.domElement.getBoundingClientRect();
      return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
    };
    const seen = new ResizeObserver(() => { if (follow.current) requestAnimationFrame(() => { look(); invalidate(); }); });
    seen.observe(gl.domElement);
    return () => { engine.onFrame = undefined; seen.disconnect(); };
  }, [engine, yarn, handle, stage, extras, camera, gl, invalidate]);

  useEffect(() => { engine.onFrame?.(); }, [engine, strain, soft, lit, progress, picked, pull]);
  useEffect(() => { follow.current = true; engine.onFrame?.(); }, [engine, fit]);
  // A new row picks the work up again, also after somebody has turned it to look at the back.
  const row = progress?.madeTo, following = progress !== undefined;
  useEffect(() => { if (!following) held.current = undefined; follow.current = true; engine.onFrame?.(); }, [engine, row, following]);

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

function made(pattern: Pattern, progress: Progress | undefined, id: number): boolean {
  return !progress || (id < progress.madeTo && (!progress.parts || progress.parts.has(pattern.stitches[id].part)));
}

interface Link { a: number; b: number; post: boolean; r: number }

/** All yarn as one instanced capsule. Its two ends are placed on the graphics card. */
class YarnMesh {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshStandardMaterial>;
  /** Thin layers of loose fibres around the yarn, seen only in the preview. */
  private readonly fuzz: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshStandardMaterial>[];
  private pattern: Pattern | undefined;
  private soft = { value: 0 };
  private links: Link[] = [];
  private start!: THREE.InstancedBufferAttribute;
  private end!: THREE.InstancedBufferAttribute;
  private color!: THREE.InstancedBufferAttribute;
  private radius!: THREE.InstancedBufferAttribute;
  private box: THREE.Box3 | undefined;

  constructor() {
    this.mesh = this.layer(0);
    this.fuzz = [0.4, 0.7, 1].map((out) => this.layer(out));
    const shadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    shadow.onBeforeCompile = (shader) => {
      this.place(shader, 0);
      // Shadows have no normals, so the frame is declared where the position is made.
      shader.vertexShader = shader.vertexShader.replace("vYarn = aColor;", "mat3 frame = along(); vYarn = aColor;");
    };
    this.mesh.customDepthMaterial = shadow;
    this.mesh.castShadow = true;
    this.group.add(this.mesh, ...this.fuzz);
  }

  /** The yarn itself at 0, or a layer of fuzz further out. */
  private layer(out: number): typeof this.mesh {
    const material = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
    material.customProgramCacheKey = () => (out ? "fuzz" : "yarn");
    material.onBeforeCompile = (shader) => {
      this.place(shader, out);
      shader.uniforms.soft = this.soft;
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
          varying vec3 vYarn; varying vec2 vAt; uniform float soft; uniform float shell;
          float speck(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
        .replace("vec4 diffuseColor = vec4( diffuse, opacity );", out
          ? `float a = vAt.y * 22. + vAt.x * 5.;
             if (speck(floor(vec2(vAt.x * 5. + floor(a) * .37, a)) + vYarn.xy) > .34 * (1.15 - shell)) discard;
             vec4 diffuseColor = vec4(mix(vYarn, vec3(1.), .1), opacity);`
          : `// The plies wind around the strand.
             float ply = abs(sin(vAt.x * 1.9 + vAt.y * 6.2832));
             vec4 diffuseColor = vec4(vYarn * mix(1., .62 + .42 * sqrt(ply), soft), opacity);`);
    };
    const mesh = new THREE.Mesh(capsule(), material);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    return mesh;
  }

  /** Stretches each capsule between its two ends, for the picture and for its shadow. */
  private place(shader: THREE.WebGLProgramParametersWithUniforms, out: number): void {
    shader.uniforms.shell = { value: out };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        attribute vec3 aStart; attribute vec3 aEnd; attribute vec3 aColor; attribute float aRadius;
        uniform float shell; varying vec3 vYarn; varying vec2 vAt;
        mat3 along() {
          vec3 d = aEnd - aStart; float l = length(d);
          vec3 y = l > 1e-5 ? d / l : vec3(0., 1., 0.);
          vec3 x = normalize(cross(abs(y.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.), y));
          return mat3(x, y, cross(x, y));
        }`)
      .replace("#include <beginnormal_vertex>", "mat3 frame = along(); vec3 objectNormal = frame * normal;")
      .replace("#include <begin_vertex>", `vYarn = aColor;
        vAt = vec2(position.y + uv.y * distance(aStart, aEnd) / aRadius, uv.x);
        vec3 transformed = (uv.y > .5 ? aEnd : aStart) + frame * (position * aRadius * (1. + .3 * shell));`);
  }

  setPattern(pattern: Pattern, soft: boolean): void {
    if (pattern === this.pattern && soft === (this.soft.value === 1)) return;
    this.pattern = pattern;
    this.soft.value = soft ? 1 : 0;
    if (soft) {
      // Which strands there are does not depend on the shape.
      const strands = plumpStrands(pattern, new Float32Array(3 * pattern.stitches.length));
      this.links = strands.map((s) => ({ a: s.stitch, b: s.stitch, post: !s.under, r: s.r }));
    } else this.links = segments(pattern).map((l) => ({ a: l.a, b: l.b, post: l.kind === "post", r: pattern.contexts[0].stitchMm * 0.28 * l.bulk }));
    const n = this.links.length;
    this.mesh.geometry.dispose();
    const g = capsule();
    const attribute = () => new THREE.InstancedBufferAttribute(new Float32Array(3 * n), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    g.setAttribute("aStart", (this.start = attribute())); g.setAttribute("aEnd", (this.end = attribute())); g.setAttribute("aColor", (this.color = attribute()));
    g.setAttribute("aRadius", (this.radius = new THREE.InstancedBufferAttribute(Float32Array.from(this.links, (l) => l.r), 1)));
    g.instanceCount = n;
    this.mesh.geometry = g;
    for (const f of this.fuzz) { f.geometry = g; f.visible = soft; }
  }

  setShape(x: Float32Array): void {
    const s = this.start.array, e = this.end.array;
    if (this.soft.value) plumpStrands(this.pattern!, x).forEach((l, i) => { for (let k = 0; k < 3; k++) { s[3 * i + k] = l.from[k]; e[3 * i + k] = l.to[k]; } });
    else this.links.forEach((l, i) => { for (let k = 0; k < 3; k++) { s[3 * i + k] = x[3 * l.a + k]; e[3 * i + k] = x[3 * l.b + k]; } });
    this.start.needsUpdate = this.end.needsUpdate = true;
    this.box = x.length ? new THREE.Box3().setFromArray(x) : undefined;
  }

  setColors(strain: Float32Array | undefined, lit: ReadonlySet<number>, picked: number | undefined, progress?: Progress): void {
    const c = new THREE.Color(), pattern = this.pattern!, out = this.color.array, soft = this.soft.value === 1;
    this.links.forEach((l, i) => {
      const [r, g, b] = strain ? strainColor(Math.min(strain[l.a], strain[l.b]), TUNING.strainLimit) : yarnColor(pattern, l.a);
      c.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
      if (l.post !== soft) c.multiplyScalar(0.86);
      // A stitch is its post and the loop on top of it, both of which start at the stitch.
      if (l.a === picked || (progress?.now.has(l.a) && (l.post || progress.now.has(l.b)))) c.lerp(against(c, PICKED), 0.85);
      else if (lit.has(l.a) && (l.post || lit.has(l.b))) c.lerp(against(c, MARK), 0.7);
      out[3 * i] = c.r; out[3 * i + 1] = c.g; out[3 * i + 2] = c.b;
    });
    const radius = this.radius.array, shows = (id: number) => made(pattern, progress, id);
    this.links.forEach((l, i) => { radius[i] = shows(l.a) && shows(l.b) ? l.r : 0; });
    this.color.needsUpdate = this.radius.needsUpdate = true;
  }

  bounds(): THREE.Box3 | undefined { return this.box; }
  dispose(): void { this.mesh.geometry.dispose(); for (const m of [this.mesh, ...this.fuzz]) m.material.dispose(); this.mesh.customDepthMaterial!.dispose(); }
}

/** Eyes, beads, glued shapes and embroidery. */
class Extras {
  readonly group = new THREE.Group();
  private readonly matt = this.surface({ roughness: 0.95 });
  private readonly gloss = this.surface({ roughness: 0.18 });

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
  private readonly sun = new THREE.DirectionalLight("#fff6e8", 2.6);
  private readonly sky = new THREE.HemisphereLight("#ffffff", "#7d7488", 1.5);
  private readonly ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.26 }));

  constructor() {
    this.group.add(this.sun, this.sun.target, this.sky, this.ground);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 9;
    this.ground.receiveShadow = true;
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

/** Two half spheres of radius 1. `uv.y` says which end of the yarn a corner belongs to. */
function capsule(): THREE.InstancedBufferGeometry {
  const around = 7, rings = 2;
  const position: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [];
  for (let r = 0; r <= 2 * rings + 1; r++) {
    const top = r > rings, k = top ? r - rings - 1 : r;
    const a = top ? (k / rings) * (Math.PI / 2) : (k / rings - 1) * (Math.PI / 2);
    for (let i = 0; i <= around; i++) {
      const t = (i / around) * Math.PI * 2;
      const p = [Math.cos(a) * Math.cos(t), Math.sin(a), Math.cos(a) * Math.sin(t)];
      position.push(...p); normal.push(...p); uv.push(i / around, top ? 1 : 0);
    }
  }
  const w = around + 1;
  for (let r = 0; r < 2 * rings + 1; r++) for (let i = 0; i < around; i++) { const q = r * w + i; index.push(q, q + w, q + 1, q + 1, q + w, q + w + 1); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.instanceCount = 0;
  return g;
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
