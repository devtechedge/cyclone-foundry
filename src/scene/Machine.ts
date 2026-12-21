import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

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

  constructor(private scene: THREE.Scene) {
    this.scene.add(this.group);
  }

  async load(onProgress?: (p: number) => void): Promise<void> {
    const loader = new GLTFLoader();
    const load = async (name: string) => {
      const gltf = await loader.loadAsync(ASSET(name));
      return gltf.scene;
    };

    // --- outer ring: 24 merged rotated copies of the segment scene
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
    const ringMat = segMeshes[0].material;
    this.outerRing.add(new THREE.Mesh(ringGeo, ringMat));

    // --- inner wheel (spokes + rims)
    const spokes = await load("spokes_wheel");
    this.innerWheel.add(spokes);

    // --- hub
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

    // --- counterweights
    const cw = await load("counterweights");
    this.counterweights.add(cw);
    this.group.add(this.counterweights);

    // --- vanes: merged geometry + instancing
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

    // --- towers: 4 full clones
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

    // --- static props
    const plinth = await load("plinth");
    plinth.position.set(64, 26, 0);
    this.group.add(plinth);
    const yard = await load("yard");
    this.group.add(yard);
    const moat = await load("moat");
    this.group.add(moat);
    const terrain = await load("terrain");
    this.group.add(terrain);

    // --- cables from tower tops to hub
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

    // disable frustum culling for all static assets (scene is modest; avoids
    // stale bounding-sphere culling after GLB transforms)
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.frustumCulled = false;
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
