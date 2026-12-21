import { Canvas, useThree } from "@react-three/fiber";
import { segments, strainColor, TUNING, yarnColor, type Pattern } from "@malha/core";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Engine } from "./engine.js";

export type Tool = "turn" | "pull";
export interface Pull { stitch: number; at: [number, number, number] }

interface Props {
  engine: Engine;
  tool: Tool;
  strain: boolean;
  /** Stitches to light up: those of the selected line, and the one that was tapped. */
  lit: ReadonlySet<number>;
  picked: number | undefined;
  pull: Pull | undefined;
  /** Changes when the camera should look at the whole model again. */
  fit: number;
  onPick(stitch: number | undefined): void;
  onPull(pull: Pull): void;
}

export function Scene(props: Props) {
  return (
    <Canvas frameloop="demand" dpr={[1, 2]} camera={{ fov: 32, near: 1, far: 20000, position: [160, 130, 260] }} gl={{ antialias: true, powerPreference: "high-performance" }}
      role="img" aria-label="3D model of the pattern">
      <Model {...props} />
    </Canvas>
  );
}

const MARK = new THREE.Color("#ffb300"), PICKED = new THREE.Color("#ff3d6e");

function Model({ engine, tool, strain, lit, picked, pull, fit, onPick, onPull }: Props) {
  const { gl, camera, scene, invalidate } = useThree();
  const yarn = useMemo(() => new YarnMesh(), []);
  const handle = useMemo(() => new PullHandle(), []);
  const controls = useRef<OrbitControls>(undefined);
  /** Follow the model with the camera until the person moves it. */
  const follow = useRef(true);
  const now = useRef({ tool, strain, lit, picked, pull, onPick, onPull });
  now.current = { tool, strain, lit, picked, pull, onPick, onPull };

  useEffect(() => {
    const sky = new THREE.HemisphereLight("#ffffff", "#8f8678", 1.7), sun = new THREE.DirectionalLight("#ffffff", 2.1);
    sun.position.set(0.4, 0.9, 0.7);
    camera.add(sun);                       // the light comes over the shoulder from every side
    scene.add(sky, camera, yarn.mesh, handle.group);
    return () => { camera.remove(sun); scene.remove(sky, camera, yarn.mesh, handle.group); yarn.dispose(); handle.dispose(); };
  }, [camera, scene, yarn, handle]);

  useEffect(() => {
    const c = (controls.current = new OrbitControls(camera, gl.domElement));
    c.enableDamping = false;
    const moved = () => { follow.current = false; };
    const changed = () => invalidate();
    c.addEventListener("start", moved); c.addEventListener("change", changed);
    return () => { c.removeEventListener("start", moved); c.removeEventListener("change", changed); c.dispose(); };
  }, [camera, gl, invalidate]);

  useEffect(() => {
    const look = () => {
      const box = yarn.bounds();
      if (!box || !controls.current) return;
      const ball = box.getBoundingSphere(new THREE.Sphere());
      const cam = camera as THREE.PerspectiveCamera;
      const half = Math.min((cam.fov * Math.PI) / 360, Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect));
      const direction = cam.position.clone().sub(controls.current.target).normalize();
      controls.current.target.copy(ball.center);
      cam.position.copy(ball.center).addScaledVector(direction, (ball.radius * 0.95) / Math.sin(half));
      controls.current.update();
    };
    const draw = () => {
      const { pattern, frame } = engine;
      if (!pattern || !frame) return;
      const s = now.current;
      yarn.setPattern(pattern);
      yarn.setShape(frame.positions);
      yarn.setColors(s.strain ? frame.strain : undefined, s.lit, s.picked);
      handle.show(s.pull, frame.positions, pattern.contexts[0].stitchMm);
      if (follow.current) look();
      invalidate();
    };
    engine.onFrame = draw;
    draw();
    // Lets the automated tests find a stitch on the screen.
    (window as unknown as { malhaScreen?: unknown }).malhaScreen = (id: number) => {
      const p = new THREE.Vector3().fromArray(engine.frame!.positions, 3 * id).project(camera), r = gl.domElement.getBoundingClientRect();
      return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
    };
    const seen = new ResizeObserver(() => { if (follow.current) requestAnimationFrame(() => { look(); invalidate(); }); });
    seen.observe(gl.domElement);
    return () => { engine.onFrame = undefined; seen.disconnect(); };
  }, [engine, yarn, handle, camera, gl, invalidate]);

  useEffect(() => { engine.onFrame?.(); }, [engine, strain, lit, picked, pull]);
  useEffect(() => { follow.current = true; engine.onFrame?.(); }, [engine, fit]);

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

/** All yarn as one instanced capsule. Its two ends are placed on the graphics card. */
class YarnMesh {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshStandardMaterial>;
  private pattern: Pattern | undefined;
  private links: ReturnType<typeof segments> = [];
  private start!: THREE.InstancedBufferAttribute;
  private end!: THREE.InstancedBufferAttribute;
  private color!: THREE.InstancedBufferAttribute;
  private box: THREE.Box3 | undefined;

  constructor() {
    const material = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.radius = this.radius;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>
          attribute vec3 aStart; attribute vec3 aEnd; attribute vec3 aColor; uniform float radius; varying vec3 vYarn;
          mat3 along() {
            vec3 d = aEnd - aStart; float l = length(d);
            vec3 y = l > 1e-5 ? d / l : vec3(0., 1., 0.);
            vec3 x = normalize(cross(abs(y.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.), y));
            return mat3(x, y, cross(x, y));
          }`)
        .replace("#include <beginnormal_vertex>", "mat3 frame = along(); vec3 objectNormal = frame * normal;")
        .replace("#include <begin_vertex>", "vYarn = aColor; vec3 transformed = (uv.y > .5 ? aEnd : aStart) + frame * (position * radius);");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vYarn;")
        .replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4(vYarn, opacity);");
    };
    this.mesh = new THREE.Mesh(capsule(), material);
    this.mesh.frustumCulled = false;
  }

  private readonly radius = { value: 1 };

  setPattern(pattern: Pattern): void {
    if (pattern === this.pattern) return;
    this.pattern = pattern;
    this.links = segments(pattern);
    this.radius.value = pattern.contexts[0].stitchMm * 0.28;
    const n = this.links.length;
    this.mesh.geometry.dispose();
    const g = (this.mesh.geometry = capsule());
    const attribute = () => new THREE.InstancedBufferAttribute(new Float32Array(3 * n), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    g.setAttribute("aStart", (this.start = attribute())); g.setAttribute("aEnd", (this.end = attribute())); g.setAttribute("aColor", (this.color = attribute()));
    g.instanceCount = n;
  }

  setShape(x: Float32Array): void {
    const s = this.start.array, e = this.end.array;
    this.links.forEach((l, i) => { for (let k = 0; k < 3; k++) { s[3 * i + k] = x[3 * l.a + k]; e[3 * i + k] = x[3 * l.b + k]; } });
    this.start.needsUpdate = this.end.needsUpdate = true;
    this.box = x.length ? new THREE.Box3().setFromArray(x) : undefined;
  }

  setColors(strain: Float32Array | undefined, lit: ReadonlySet<number>, picked: number | undefined): void {
    const c = new THREE.Color(), pattern = this.pattern!, out = this.color.array;
    this.links.forEach((l, i) => {
      const [r, g, b] = strain ? strainColor(Math.min(strain[l.a], strain[l.b]), TUNING.strainLimit) : yarnColor(pattern, l.a);
      c.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
      if (l.kind === "post") c.multiplyScalar(0.86);
      // A stitch is its post and the loop on top of it, both of which start at the stitch.
      if (l.a === picked) c.lerp(PICKED, 0.85);
      else if (lit.has(l.a) && (l.kind === "post" || lit.has(l.b))) c.lerp(MARK, 0.7);
      out[3 * i] = c.r; out[3 * i + 1] = c.g; out[3 * i + 2] = c.b;
    });
    this.color.needsUpdate = true;
  }

  bounds(): THREE.Box3 | undefined { return this.box; }
  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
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
  private readonly ball = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: PICKED, depthTest: false, transparent: true }));
  private readonly line = new THREE.Line(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3)), new THREE.LineBasicMaterial({ color: PICKED, depthTest: false, transparent: true }));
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
