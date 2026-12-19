import { useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { palette, streams } from '@/lib/palette';

/**
 * Real-time 3D view of a reverse-osmosis pressure vessel.
 *
 * Feed water (blue) enters on the left and passes through a spiral-wound membrane.
 * A share of it equal to the recovery crosses the membrane into the central product
 * tube and leaves as permeate (aqua, top right); the rest carries the rejected salt
 * out as concentrate (amber, bottom right). Particle density on the concentrate side
 * rises with the concentration factor, so the picture moves with the plant's data.
 *
 * Loaded lazily and only when WebGL is available — see ProcessView.
 */

export interface ProcessSceneProps {
  /** Recovery as a fraction, 0–1. */
  recovery: number;
  /** Salt rejection as a fraction, 0–1 — tints permeate from aqua toward amber as it falls. */
  rejection: number;
  /** 0 pauses the flow (reduced motion). */
  speed: number;
  /** Compact framing for the dashboard card. */
  compact?: boolean;
  interactive?: boolean;
}

const PARTICLES = 1400;
const LENGTH = 4.2; // half-length of the flow path along x
const VESSEL = 1.6; // half-length of the vessel

const FEED = new THREE.Color(streams.feedGlow);
const PERMEATE = new THREE.Color(streams.permeateGlow);
const CONCENTRATE = new THREE.Color(streams.concentrateGlow);
const tmp = new THREE.Color();

function dotTexture(): THREE.Texture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.65)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const smooth = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

function Flow({ recovery, rejection, speed }: Pick<ProcessSceneProps, 'recovery' | 'rejection' | 'speed'>) {
  const texture = useMemo(dotTexture, []);

  // Per-particle constants: phase along the path, entry angle/radius, and a uniform
  // draw that decides permeate vs concentrate against the live recovery.
  const seeds = useMemo(() => {
    const phase = new Float32Array(PARTICLES);
    const angle = new Float32Array(PARTICLES);
    const radius = new Float32Array(PARTICLES);
    const fate = new Float32Array(PARTICLES);
    const pace = new Float32Array(PARTICLES);
    for (let i = 0; i < PARTICLES; i += 1) {
      phase[i] = Math.random();
      angle[i] = Math.random() * Math.PI * 2;
      radius[i] = Math.sqrt(Math.random()) * 0.42;
      fate[i] = Math.random();
      pace[i] = 0.75 + Math.random() * 0.5;
    }
    return { phase, angle, radius, fate, pace };
  }, []);

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PARTICLES * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(PARTICLES * 3), 3));
    return g;
  }, []);

  const permeateTint = useMemo(
    () => PERMEATE.clone().lerp(CONCENTRATE, Math.min(1, Math.max(0, (0.99 - rejection) * 6))),
    [rejection]
  );

  useFrame((_, delta) => {
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const color = geometry.getAttribute('color') as THREE.BufferAttribute;
    const step = Math.min(delta, 0.05) * 0.085 * speed;

    for (let i = 0; i < PARTICLES; i += 1) {
      let t = (seeds.phase[i] as number) + step * (seeds.pace[i] as number);
      if (t > 1) t -= 1;
      seeds.phase[i] = t;

      const x = -LENGTH + t * LENGTH * 2;
      const permeate = (seeds.fate[i] as number) < recovery;
      const swirl = (seeds.angle[i] as number) + t * 9; // spiral path through the leaves
      const inside = smooth(-VESSEL, VESSEL * 0.6, x);
      const after = smooth(VESSEL, VESSEL + 0.9, x);

      let r = seeds.radius[i] as number;
      let y = 0;
      let z = 0;
      if (permeate) {
        r *= 1 - inside * 0.92; // drawn into the central product tube
        y = Math.sin(swirl) * r + after * 0.85;
        z = Math.cos(swirl) * r * (1 - after);
      } else {
        r = r * (1 - after * 0.6) + inside * 0.08 * (1 - after);
        y = Math.sin(swirl) * r - after * 0.85;
        z = Math.cos(swirl) * r * (1 - after * 0.7);
      }
      position.setXYZ(i, x, y, z);

      const target = permeate ? permeateTint : CONCENTRATE;
      tmp.copy(FEED).lerp(target, smooth(-VESSEL * 0.6, VESSEL * 0.8, x));
      color.setXYZ(i, tmp.r, tmp.g, tmp.b);
    }
    position.needsUpdate = true;
    color.needsUpdate = true;
  });

  return (
    <points geometry={geometry}>
      <pointsMaterial
        size={0.085}
        map={texture}
        vertexColors
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        sizeAttenuation
      />
    </points>
  );
}

function Vessel() {
  const spiral = useRef<THREE.Group>(null);

  // Spiral-wound membrane leaves as a few helices around the product tube.
  const helices = useMemo(() => {
    return [0, 1, 2, 3].map((k) => {
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= 240; s += 1) {
        const u = s / 240;
        const a = u * Math.PI * 14 + (k * Math.PI) / 2;
        pts.push(new THREE.Vector3(-VESSEL + u * VESSEL * 2, Math.sin(a) * 0.5, Math.cos(a) * 0.5));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 400, 0.008, 6, false);
    });
  }, []);

  useFrame((_, delta) => {
    if (spiral.current) spiral.current.rotation.x += delta * 0.25;
  });

  return (
    <group>
      {/* Pressure vessel shell */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.62, 0.62, VESSEL * 2, 64, 1, true]} />
        <meshPhysicalMaterial
          color={palette.accent[300]}
          transparent
          opacity={0.12}
          roughness={0.15}
          metalness={0.1}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      {/* End caps */}
      {[-VESSEL, VESSEL].map((x) => (
        <mesh key={x} position={[x, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[0.62, 0.035, 12, 64]} />
          <meshStandardMaterial color={palette.ink[300]} metalness={0.6} roughness={0.3} />
        </mesh>
      ))}
      {/* Product tube */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.06, 0.06, VESSEL * 2 + 0.4, 24]} />
        <meshStandardMaterial color={palette.accent[400]} emissive={palette.accent[700]} emissiveIntensity={0.6} transparent opacity={0.55} />
      </mesh>
      <group ref={spiral}>
        {helices.map((geometry, index) => (
          <mesh key={index} geometry={geometry}>
            <meshBasicMaterial color={palette.accent[300]} transparent opacity={0.3} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** Eases the model toward the pointer (or drag) for a tactile, parallax feel. */
function Rig({ interactive, children }: { interactive: boolean; children: React.ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const { pointer } = useThree();
  useFrame((state, delta) => {
    if (!group.current) return;
    const idle = Math.sin(state.clock.elapsedTime * 0.3) * 0.12;
    const targetY = interactive ? pointer.x * 0.55 + idle : idle;
    const targetX = interactive ? -pointer.y * 0.3 + 0.18 : 0.18;
    group.current.rotation.y = THREE.MathUtils.damp(group.current.rotation.y, targetY - 0.35, 3, delta);
    group.current.rotation.x = THREE.MathUtils.damp(group.current.rotation.x, targetX, 3, delta);
  });
  return <group ref={group}>{children}</group>;
}

export default function ProcessScene({ recovery, rejection, speed, compact = false, interactive = true }: ProcessSceneProps) {
  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [0, 0.4, compact ? 5.6 : 6.4], fov: 40 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
      style={{ background: 'transparent' }}
    >
      <ambientLight intensity={0.7} />
      <directionalLight position={[3, 4, 5]} intensity={1.4} color={palette.ink[100]} />
      <pointLight position={[-4, -1, 2]} intensity={2} color={streams.feedGlow} distance={10} />
      <pointLight position={[4, 1, 2]} intensity={2} color={streams.permeateGlow} distance={10} />
      <Rig interactive={interactive}>
        <Vessel />
        <Flow recovery={recovery} rejection={rejection} speed={speed} />
      </Rig>
    </Canvas>
  );
}
