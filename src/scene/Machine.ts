import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { QualityProfile } from "../util/quality";

const ASSET = (n: string) => `assets/glb/${n}.glb`;

export interface MachineParms {
  heat: number;
  shear: number;
  harvest: boolean;
  storm: number;
  precip: number;
  time: number;
}

function collectMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) out.push(m);
  });
  return out;
}

function firstMaterial(m: THREE.Material | THREE.Material[]): THREE.Material {
  return Array.isArray(m) ? m[0] : m;
}

function mergedGeometry(root: THREE.Object3D): { geo: THREE.BufferGeometry; mat: THREE.Material } {
  const meshes = collectMeshes(root);
  const geoms = meshes.map((m) => m.geometry);
  const geo = mergeGeometries(geoms, false);
  return { geo: geo ?? (geoms[0] as THREE.BufferGeometry), mat: firstMaterial(meshes[0].material) };
}

function firstMesh(root: THREE.Object3D): THREE.Mesh {
  let out: THREE.Mesh | undefined;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!out && m.isMesh) out = m;
  });
  return out!;
}

function postTweak(mat: THREE.Material, name: string) {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return;
  const p = mat as unknown as {
    anisotropy?: number;
    clearcoat?: number;
    clearcoatRoughness?: number;
    envMapIntensity?: number;
  };
  if (name.includes("bronze")) {
    mat.metalness = 1;
    mat.roughness = 0.3;
    p.anisotropy = 0.7;
    p.envMapIntensity = 1.5;
  } else if (name.includes("brass")) {
    mat.metalness = 1;
    mat.roughness = 0.13;
    p.anisotropy = 0.85;
    p.envMapIntensity = 1.7;
  } else if (name.includes("copper")) {
    mat.metalness = 0.85;
    mat.roughness = 0.48;
    p.envMapIntensity = 1.2;
  } else if (name.includes("steel_painted")) {
    p.clearcoat = 0.6;
    p.clearcoatRoughness = 0.35;
    p.envMapIntensity = 0.95;
  } else if (name.includes("steel_dark")) {
    p.envMapIntensity = 0.9;
  } else if (name.includes("glass")) {
    p.envMapIntensity = 1.8;
  } else if (name.includes("water")) {
    p.envMapIntensity = 1.6;
    mat.roughness = 0.06;
  } else if (name.includes("concrete") || name.includes("stone")) {
    mat.roughness = 0.96;
  }
}

export class Machine {
  readonly group = new THREE.Group();
  private outerRing = new THREE.Group();
  private innerWheel = new THREE.Group();
  private counterweights = new THREE.Group();
  private vanes: THREE.InstancedMesh | null = null;
  private vaneScratch = new THREE.Matrix4();
  private vaneRot = new THREE.Matrix4();
  private beaconMat: THREE.MeshStandardMaterial | null = null;
  private coreMat: THREE.MeshStandardMaterial | null = null;
  private coreMesh: THREE.Object3D | null = null;
  private vanesCount = 120;
  private quality: QualityProfile;

  constructor(private scene: THREE.Scene, quality: QualityProfile) {
    this.quality = quality;
    this.scene.add(this.group);
  }

  async load(onProgress?: (p: number) => void): Promise<void> {
    const loader = new GLTFLoader();
    const load = async (name: string) => {
      const gltf = await loader.loadAsync(ASSET(name));
      return gltf.scene;
    };

    // --- outer ring full + LOD
    const seg = await load("wheel_segment");
    const segMeshes = collectMeshes(seg);
    const ringGeoms: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const rot = new THREE.Matrix4().makeRotationZ(a);
      for (const m of segMeshes) {
        const g = m.geometry.clone();
        g.applyMatrix4(rot);
        ringGeoms.push(g);
      }
    }
    const ringGeo = mergeGeometries(ringGeoms, false)!;
    ringGeo.computeBoundingBox();
    ringGeo.computeBoundingSphere();
    const ringMesh = new THREE.Mesh(ringGeo, segMeshes[0].material);
    const ringLod = new THREE.LOD();
    ringLod.addLevel(ringMesh, 0);
    try {
      const segLod = await load("wheel_segment_lod");
      const lodMesh = firstMesh(segLod);
      const lodGeo = lodMesh.geometry.clone();
      const lodGeoms: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const g = lodGeo.clone();
        g.applyMatrix4(new THREE.Matrix4().makeRotationZ(a));
        lodGeoms.push(g);
      }
      const mergedLod = mergeGeometries(lodGeoms, false)!;
      mergedLod.computeBoundingSphere();
      ringLod.addLevel(new THREE.Mesh(mergedLod, lodMesh.material), 260);
    } catch {
      /* LOD optional */
    }
    this.outerRing.add(ringLod);

    const spokes = await load("spokes_wheel");
    this.innerWheel.add(spokes);

    const hub = await load("hub");
    hub.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat?.name.includes("core_glow")) {
          this.coreMat = mat;
          this.coreMesh = m;
        }
      }
    });
    this.group.add(hub);

    const cw = await load("counterweights");
    this.counterweights.add(cw);
    this.group.add(this.counterweights);

    const vane = await load("vane");
    const { geo: vaneGeo, mat: vaneMat } = mergedGeometry(vane);
    this.vanes = new THREE.InstancedMesh(vaneGeo, vaneMat, this.vanesCount);
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < this.vanesCount; i++) {
      const a = (i / this.vanesCount) * Math.PI * 2;
      pos.set(Math.cos(a) * 41, Math.sin(a) * 41, 0);
      quat.setFromEuler(new THREE.Euler(0, 0, a));
      this.vanes.setMatrixAt(i, new THREE.Matrix4().compose(pos, quat, scale));
    }
    this.innerWheel.add(this.vanes);
    this.group.add(this.outerRing);
    this.group.add(this.innerWheel);

    const tower = await load("tower");
    tower.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.material as THREE.MeshStandardMaterial)?.name.includes("beacon_red")) {
        this.beaconMat = m.material as THREE.MeshStandardMaterial;
      }
    });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const t = tower.clone(true);
      t.position.set(Math.cos(a) * 57, Math.sin(a) * 57, 0);
      t.rotation.z = a + Math.PI / 2;
      this.group.add(t);
    }

    const plinth = await load("plinth");
    plinth.position.set(64, 26, 0);
    this.group.add(plinth);
    const yard = await load("yard");
    this.group.add(yard);
    const moat = await load("moat");
    this.group.add(moat);
    const terrain = await load("terrain");
    this.group.add(terrain);

    // cables
    const cableMat = new THREE.MeshStandardMaterial({
      color: 0x1a1e24,
      roughness: 0.7,
      metalness: 0.5,
    });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const top = new THREE.Vector3(Math.cos(a) * 57, Math.sin(a) * 57, 70);
      const hubTop = new THREE.Vector3(0, 0, 20);
      const mid = top.clone().lerp(hubTop, 0.55);
      mid.z -= 6;
      const curve = new THREE.CatmullRomCurve3([top, mid, hubTop]);
      this.group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.16, 6, false), cableMat));
    }

    // --- instanced landscape
    const blade = await load("grass_blade");
    const bladeMesh = firstMesh(blade);
    const grassCount = this.quality.grassBlades;
    const grass = new THREE.InstancedMesh(bladeMesh.geometry, bladeMesh.material, grassCount);
    const m4 = new THREE.Matrix4();
    const v3 = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    for (let i = 0; i < grassCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 66 + Math.random() * 330;
      v3.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      q.setFromEuler(new THREE.Euler(0, Math.random() * Math.PI * 2, 0));
      const sc = 0.7 + Math.random() * 1.4;
      s.set(sc, sc, sc);
      m4.compose(v3, q, s);
      grass.setMatrixAt(i, m4);
    }
    grass.instanceMatrix.needsUpdate = true;
    this.group.add(grass);

    const flower = await load("flower");
    const flowerMesh = firstMesh(flower);
    const flowerCount = Math.floor(this.quality.grassBlades / 10);
    const flowers = new THREE.InstancedMesh(flowerMesh.geometry, flowerMesh.material, flowerCount);
    for (let i = 0; i < flowerCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 70 + Math.random() * 310;
      v3.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      q.setFromEuler(new THREE.Euler(0, Math.random() * Math.PI * 2, 0));
      const sc = 0.8 + Math.random() * 1.2;
      s.set(sc, sc, sc);
      m4.compose(v3, q, s);
      flowers.setMatrixAt(i, m4);
    }
    flowers.instanceMatrix.needsUpdate = true;
    this.group.add(flowers);

    const stone = await load("stone");
    const stoneMesh = firstMesh(stone);
    const stoneCount = 240;
    const stones = new THREE.InstancedMesh(stoneMesh.geometry, stoneMesh.material, stoneCount);
    for (let i = 0; i < stoneCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 68 + Math.random() * 330;
      v3.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      q.setFromEuler(new THREE.Euler(0, Math.random() * Math.PI * 2, 0));
      const sc = 0.5 + Math.random() * 2.2;
      s.set(sc, sc * 0.6, sc);
      m4.compose(v3, q, s);
      stones.setMatrixAt(i, m4);
    }
    stones.instanceMatrix.needsUpdate = true;
    this.group.add(stones);

    // --- material differentiation
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mm of mats) postTweak(mm, mm.name);
        m.frustumCulled = false;
      }
    });

    onProgress?.(1);
  }

  animate(p: MachineParms) {
    const t = p.time;
    const heatK = 0.15 + p.heat * 1.1;
    this.outerRing.rotation.z -= t * 0.05 * heatK;
    this.innerWheel.rotation.z += t * 0.075 * heatK;
    this.counterweights.rotation.z -= t * 0.035 * heatK;
    if (this.vanes) {
      this.vaneRot.makeRotationY(p.shear * 0.85);
      for (let i = 0; i < this.vanesCount; i++) {
        this.vanes.getMatrixAt(i, this.vaneScratch);
        this.vaneScratch.multiply(this.vaneRot);
        this.vanes.setMatrixAt(i, this.vaneScratch);
      }
      this.vanes.instanceMatrix.needsUpdate = true;
    }
    if (this.beaconMat) {
      const alert = p.storm > 0.55 ? 1 : 0;
      this.beaconMat.emissiveIntensity = alert * (1.6 + Math.sin(t * 5) * 0.9) + 0.3;
    }
    if (this.coreMat && this.coreMesh) {
      const flicker = 1 + Math.sin(t * 9.3) * 0.05 + Math.sin(t * 23.7) * 0.03;
      this.coreMat.emissiveIntensity = (2.8 + p.heat * 4.2) * flicker;
      this.coreMesh.scale.setScalar(1 + Math.sin(t * 1.6) * 0.02 + p.heat * 0.05);
    }
  }
}
