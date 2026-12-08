import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { surfaceZ, type MathFrame } from "../../adapters/math-types";
import { useUi } from "../../lib/ui";

interface Props {
  frame: MathFrame;
  viewport: { xMin: number; xMax: number; yMin: number; yMax: number; zMin?: number | undefined; zMax?: number | undefined };
  onReady: () => void;
}

interface Rig {
  update(frame: MathFrame): void;
  dispose(): void;
}

/** Read a CSS color token (alpha is dropped: THREE.Color is opaque). */
function cssVar(name: string, fallback: string): THREE.Color {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const rgba = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(raw);
  try {
    return rgba ? new THREE.Color(`rgb(${rgba[1]}, ${rgba[2]}, ${rgba[3]})`) : new THREE.Color(raw || fallback);
  } catch {
    return new THREE.Color(fallback);
  }
}

/** Lazy three.js surface with a simple orbit. Math (x, y, z) maps to three (x, z, -y) so z points up. */
export default function Surface3D({ frame, viewport, onReady }: Props) {
  const ui = useUi();
  const mount = useRef<HTMLDivElement>(null);
  const rig = useRef<Rig | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const ready = useRef(false);

  useEffect(() => {
    const el = mount.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e));
      return;
    }
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(2.6, 2.1, 2.9);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    controls.target.set(0, 0.1, 0);
    scene.add(new THREE.AmbientLight(0xffffff, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(2, 4, 3);
    scene.add(sun);

    const root = new THREE.Group();
    scene.add(root);
    el.appendChild(renderer.domElement);

    const render = () => renderer.render(scene, camera);
    controls.addEventListener("change", render);
    const resize = () => {
      const w = el.clientWidth || 400;
      const h = el.clientHeight || 300;
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      render();
    };
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(el);
    resize();

    let last: MathFrame | null = null;
    const build = (f: MathFrame) => {
      last = f;
      root.clear();
      const fp = f.primitives.find((p) => p.surface && p.visible);
      if (!fp?.surface) return;
      const { xs, ys } = fp.surface;
      const z = surfaceZ(fp.surface);
      let zMin = viewport.zMin ?? Infinity;
      let zMax = viewport.zMax ?? -Infinity;
      if (viewport.zMin === undefined || viewport.zMax === undefined) {
        zMin = Infinity;
        zMax = -Infinity;
        for (let j = 0; j < ys.length; j++) for (let i = 0; i < xs.length; i++) { const q = z(i, j); if (Number.isFinite(q)) { zMin = Math.min(zMin, q); zMax = Math.max(zMax, q); } }
      }
      if (!Number.isFinite(zMin) || !Number.isFinite(zMax) || zMax - zMin < 1e-9) { zMin = -1; zMax = 1; }
      const x0 = xs[0]!, x1 = xs[xs.length - 1]!, y0 = ys[0]!, y1 = ys[ys.length - 1]!;
      const nx = (x: number) => ((x - x0) / (x1 - x0 || 1)) * 2 - 1;
      const ny = (y: number) => ((y - y0) / (y1 - y0 || 1)) * 2 - 1;
      const nz = (q: number) => (((q - zMin) / (zMax - zMin)) * 2 - 1) * 0.8;

      const pos: number[] = [];
      const col: number[] = [];
      const lo = cssVar("--c-primary", "#3b5bdb");
      const hi = cssVar("--c-accent", "#e8590c");
      const tmp = new THREE.Color();
      for (let j = 0; j < ys.length; j++)
        for (let i = 0; i < xs.length; i++) {
          const q = z(i, j);
          const val = Number.isFinite(q) ? q : zMin;
          pos.push(nx(xs[i]!), nz(val), -ny(ys[j]!));
          tmp.copy(lo).lerp(hi, (val - zMin) / (zMax - zMin));
          col.push(tmp.r, tmp.g, tmp.b);
        }
      const idx: number[] = [];
      const W = xs.length;
      for (let j = 0; j < ys.length - 1; j++)
        for (let i = 0; i < W - 1; i++) {
          const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      root.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.05 })));
      root.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: cssVar("--scene-ink", "#222"), wireframe: true, transparent: true, opacity: 0.12 })));

      // Bounding box + base grid for orientation.
      const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(2, 1.6, 2)), new THREE.LineBasicMaterial({ color: cssVar("--scene-axis", "#555"), transparent: true, opacity: 0.55 }));
      root.add(box);
      const grid = new THREE.GridHelper(2, 10, cssVar("--scene-axis", "#555"), cssVar("--scene-grid", "#aaa"));
      grid.position.y = -0.8;
      root.add(grid);
      render();
      if (!ready.current) {
        ready.current = true;
        requestAnimationFrame(() => requestAnimationFrame(onReady));
      }
    };
    rig.current = { update: build, dispose: () => undefined };
    build(frame);

    const mo = new MutationObserver(() => last && build(last));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    return () => {
      mo.disconnect();
      ro?.disconnect();
      controls.removeEventListener("change", render);
      controls.dispose();
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
      rig.current = null;
    };
    // The renderer is created once; frames flow through rig.update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    rig.current?.update(frame);
  }, [frame]);

  if (failed) return <p className="viz-error" role="alert">{ui.tr("viz.failed", { message: failed })}</p>;
  return (
    <div className="surface3d" ref={mount}>
      <span className="surface3d-hint">{ui.tr("math.orbitHint")}</span>
    </div>
  );
}
