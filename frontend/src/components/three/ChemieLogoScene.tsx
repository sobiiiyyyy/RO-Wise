import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CHEMIE_GEOMETRY as G } from '@/components/brand/chemieGeometry';

/**
 * The Chemie Water Technologies logo as a real 3D object: every shape of the vector logo
 * is extruded with a bevel, lit by a studio environment, and turns gently toward the
 * pointer. Loaded lazily and only where WebGL exists — see ChemieLogo3D.
 */

export interface ChemieLogoSceneProps {
  variant: 'mark' | 'lockup';
  /** 0 holds the logo still (reduced motion). */
  speed: number;
  interactive: boolean;
  /** Keep the frame readable for PNG export. */
  preserveDrawingBuffer?: boolean;
}

interface Part {
  d: string;
  depth: number;
  z: number;
  bevel: number;
  material: 'navy' | 'water' | 'foam' | 'mid' | 'shade';
}

const loader = new SVGLoader();
function shapes(d: string): THREE.Shape[] {
  // Flip y inside the SVG so the triangulated faces keep their outward winding.
  const data = loader.parse(`<svg xmlns="http://www.w3.org/2000/svg"><g transform="scale(1,-1)"><path d="${d}"/></g></svg>`);
  return data.paths.flatMap((path) => SVGLoader.createShapes(path));
}

function useMaterials() {
  return useMemo(
    () => ({
      navy: new THREE.MeshPhysicalMaterial({ color: '#0e2b63', metalness: 0.25, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.12 }),
      water: new THREE.MeshPhysicalMaterial({
        color: '#5ab6e8',
        metalness: 0.05,
        roughness: 0.06,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
        emissive: '#0f5a8c',
        emissiveIntensity: 0.25,
      }),
      foam: new THREE.MeshPhysicalMaterial({ color: '#f2fbff', roughness: 0.2, clearcoat: 1 }),
      mid: new THREE.MeshPhysicalMaterial({ color: '#4f9fd1', roughness: 0.12, clearcoat: 1 }),
      shade: new THREE.MeshPhysicalMaterial({ color: '#1b5f99', roughness: 0.2, clearcoat: 0.6 }),
    }),
    []
  );
}

function Logo({ variant, speed, interactive }: ChemieLogoSceneProps) {
  const group = useRef<THREE.Group>(null);
  const materials = useMaterials();
  const { gl, scene } = useThree();

  // Studio reflections for the clear-coated navy.
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.55;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  const { meshes, offset, scale } = useMemo(() => {
    const parts: Part[] = [
      { d: G.drop, depth: 5, z: 0, bevel: 0.35, material: 'navy' },
      { d: G.water.light, depth: 2.2, z: 1.4, bevel: 0.25, material: 'water' },
      { d: G.water.glintLine, depth: 2.5, z: 1.4, bevel: 0.08, material: 'foam' },
      { d: G.water.darkLine, depth: 2.4, z: 1.4, bevel: 0.06, material: 'shade' },
      { d: G.water.mid, depth: 2.2, z: 1.4, bevel: 0.2, material: 'mid' },
      { d: G.water.bowl, depth: 3.4, z: 1.0, bevel: 0.3, material: 'navy' },
    ];
    if (variant === 'lockup') {
      parts.push({ d: G.wordmark, depth: 3.4, z: 0, bevel: 0.16, material: 'navy' });
      parts.push({ d: G.tagline, depth: 1.2, z: 0, bevel: 0.03, material: 'navy' });
    }
    const built = parts.map((part) => {
      const geometry = new THREE.ExtrudeGeometry(shapes(part.d), {
        depth: part.depth,
        bevelEnabled: true,
        bevelThickness: part.bevel * 1.3,
        bevelSize: part.bevel,
        bevelSegments: 4,
        curveSegments: 10,
      });
      geometry.translate(0, 0, part.z);
      return { geometry, material: part.material };
    });
    const box = new THREE.Box3();
    for (const { geometry } of built) {
      geometry.computeBoundingBox();
      box.union(geometry.boundingBox!);
    }
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    return { meshes: built, offset: center.negate(), scale: 4.2 / Math.max(size.x, size.y) };
  }, [variant]);

  useEffect(() => () => meshes.forEach(({ geometry }) => geometry.dispose()), [meshes]);

  useFrame((state, delta) => {
    const g = group.current;
    if (!g) return;
    const t = state.clock.elapsedTime * speed;
    const px = interactive ? state.pointer.x : 0;
    const py = interactive ? state.pointer.y : 0;
    const targetY = speed === 0 ? -0.28 : Math.sin(t * 0.55) * 0.32 + px * 0.45;
    const targetX = speed === 0 ? 0.08 : Math.sin(t * 0.4) * 0.05 - py * 0.22;
    const k = 1 - Math.exp(-delta * 4);
    g.rotation.y += (targetY - g.rotation.y) * k;
    g.rotation.x += (targetX - g.rotation.x) * k;
    g.position.y = speed === 0 ? 0 : Math.sin(t * 0.9) * 0.05;
  });

  return (
    <group ref={group}>
      <group scale={scale}>
        <group position={offset}>
          {meshes.map(({ geometry, material }, i) => (
            <mesh key={i} geometry={geometry} material={materials[material]} castShadow />
          ))}
        </group>
      </group>
    </group>
  );
}

export default function ChemieLogoScene(props: ChemieLogoSceneProps) {
  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [0, 0, 8], fov: 30 }}
      gl={{ alpha: true, antialias: true, preserveDrawingBuffer: props.preserveDrawingBuffer ?? false }}
      style={{ background: 'transparent' }}
    >
      <ambientLight intensity={0.25} />
      <directionalLight position={[-4, 5, 6]} intensity={1.2} />
      <directionalLight position={[5, -2, 3]} intensity={0.45} color="#9fd4ff" />
      <Logo {...props} />
    </Canvas>
  );
}
