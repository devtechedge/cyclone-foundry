import * as THREE from "three";
import type { QualityProfile } from "../util/quality";

const PUFF = `
attribute vec3 aOffset;
attribute float aScale;
attribute float aDensity;
varying float vDensity;
varying float vLight;
uniform float uTime;
uniform vec3 uWind;
void main() {
  vec3 pos = position * aScale;
  pos += aOffset;
  pos.x += sin(uTime * 0.4 + aOffset.y * 0.5) * uWind.x * aScale * 0.8;
  pos.z += cos(uTime * 0.35 + aOffset.x * 0.5) * uWind.z * aScale * 0.8;
  vLight = 0.65 + 0.35 * sin(aOffset.x * 0.7 + uTime * 0.2);
  vDensity = aDensity;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

const PUFF_FRAG = `
varying float vDensity;
varying float vLight;
uniform vec3 uTint;
uniform float uCover;
void main() {
  float d = vDensity * uCover;
  if (d < 0.03) discard;
  vec3 col = mix(vec3(0.16, 0.17, 0.20), uTint, vLight * 0.6);
  gl_FragColor = vec4(col, smoothstep(0.0, 0.5, d) * 0.62);
}
`;

interface PuffData {
  offsets: Float32Array;
  scales: Float32Array;
  densities: Float32Array;
  anchors: Float32Array; // x,z world for field sampling
}

export class WeatherFX {
  private cloudGroup = new THREE.Group();
  private puff: THREE.Points | null = null;
  private puffData: PuffData | null = null;
  private rain: THREE.Points | null = null;
  private rainGeo: THREE.BufferGeometry | null = null;
  private rainPos: Float32Array | null = null;
  private rainVel: Float32Array | null = null;
  private updraft: THREE.Points | null = null;
  private updraftPos: Float32Array | null = null;
  private bolt: THREE.LineSegments | null = null;
  private boltGeo: THREE.BufferGeometry | null = null;
  private boltPos: Float32Array | null = null;
  private boltLife = 0;
  private flashLight = new THREE.PointLight(0xffd8a8, 0, 2400, 2);
  private coreHaze: THREE.Mesh;
  private stormColor = new THREE.Color(0x7a8fa8);
  private rainDensity = 0;
  private updraftParticles: number;
  private rainDrops: number;
  private cloudPuffs: number;

  constructor(
    private scene: THREE.Scene,
    quality: QualityProfile,
  ) {
    this.cloudPuffs = quality.cloudPuffs;
    this.rainDrops = quality.rainDrops;
    this.updraftParticles = quality.updraftParticles;
    this.scene.add(this.cloudGroup);
    this.scene.add(this.flashLight);
    this.buildClouds();
    this.buildRain();
    this.buildUpdraft();
    this.buildBolt();
    // warm haze column around the core
    const hazeMat = new THREE.MeshBasicMaterial({
      color: 0xffa44a,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.coreHaze = new THREE.Mesh(new THREE.CylinderGeometry(6, 9, 60, 24, 1, true), hazeMat);
    this.coreHaze.position.y = 30;
    this.scene.add(this.coreHaze);
  }

  private buildClouds() {
    const n = this.cloudPuffs;
    const offsets = new Float32Array(n * 3);
    const scales = new Float32Array(n);
    const densities = new Float32Array(n);
    const anchors = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 18 + Math.random() * 260;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      offsets[i * 3] = x;
      offsets[i * 3 + 1] = 45 + Math.random() * 120;
      offsets[i * 3 + 2] = z;
      scales[i] = 5 + Math.random() * 26;
      densities[i] = 0.2 + Math.random() * 0.8;
      anchors[i * 2] = x;
      anchors[i * 2 + 1] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
    geo.setAttribute("aOffset", new THREE.BufferAttribute(offsets, 3));
    geo.setAttribute("aScale", new THREE.BufferAttribute(scales, 1));
    geo.setAttribute("aDensity", new THREE.BufferAttribute(densities, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: PUFF,
      fragmentShader: PUFF_FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uWind: { value: new THREE.Vector3(1, 0, 0.4) },
        uTint: { value: new THREE.Color(0xd8e2ec) },
        uCover: { value: 0 },
      },
    });
    this.puff = new THREE.Points(geo, mat);
    this.puff.frustumCulled = false;
    this.cloudGroup.add(this.puff);
    this.puffData = { offsets, scales, densities, anchors };
  }

  private buildRain() {
    const n = this.rainDrops;
    const pos = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 10 + Math.random() * 330;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = 10 + Math.random() * 220;
      pos[i * 3 + 2] = Math.sin(a) * r;
      vel[i * 3] = (Math.random() - 0.5) * 2;
      vel[i * 3 + 1] = -18 - Math.random() * 26;
      vel[i * 3 + 2] = (Math.random() - 0.5) * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0x9fb4c8,
      size: 0.5,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rain = new THREE.Points(geo, mat);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.scene.add(this.rain);
    this.rainGeo = geo;
    this.rainPos = pos;
    this.rainVel = vel;
  }

  private buildUpdraft() {
    const n = this.updraftParticles;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 7;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = Math.random() * 36;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xff9a4a,
      size: 0.55,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.updraft = new THREE.Points(geo, mat);
    this.updraft.frustumCulled = false;
    this.scene.add(this.updraft);
    this.updraftPos = pos;
  }

  private buildBolt() {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(64 * 3 * 2);
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xcfe0ff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.bolt = new THREE.LineSegments(geo, mat);
    this.bolt.visible = false;
    this.scene.add(this.bolt);
    this.boltGeo = geo;
    this.boltPos = pos;
  }

  spawnLightning(target?: THREE.Vector3) {
    if (this.boltLife > 0) return;
    this.boltLife = 0.18;
    const from = target
      ? target.clone()
      : new THREE.Vector3(
          (Math.random() - 0.5) * 520,
          140 + Math.random() * 60,
          (Math.random() - 0.5) * 520,
        );
    let segments = 0;
    let y = from.y;
    let x = from.x;
    let z = from.z;
    const pts: number[] = [];
    while (y > 1 && segments < 22) {
      const nxt = new THREE.Vector3(
        x + (Math.random() - 0.5) * 26,
        y - 6 - Math.random() * 12,
        z + (Math.random() - 0.5) * 26,
      );
      pts.push(x, y, 0, nxt.x, nxt.y, nxt.z);
      segments++;
      x = nxt.x;
      y = nxt.y;
      // z branch occasionally
      if (Math.random() < 0.25) {
        const bx = x + (Math.random() - 0.5) * 18;
        const bz = z + (Math.random() - 0.5) * 18;
        pts.push(x, y, z, bx, y - 8, bz);
      }
    }
    const count = Math.min(64, pts.length / 3);
    for (let i = 0; i < count * 3; i++) {
      this.boltPos![i] = pts[i] ?? 0;
    }
    (this.boltGeo!.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.boltGeo!.setDrawRange(0, count);
    this.bolt!.visible = true;
    this.flashLight.position.set(from.x, 60, from.z);
    this.flashLight.intensity = 40;
  }

  update(dt: number, time: number, storm: number, precip: number) {
    // clouds
    if (this.puff && this.puffData) {
      const mat = this.puff.material as THREE.ShaderMaterial;
      mat.uniforms.uTime.value = time;
      mat.uniforms.uCover.value = storm;
      mat.uniforms.uWind.value.set(0.6 + storm * 2, 0, 0.25);
      mat.uniforms.uTint.value.copy(this.stormColor).lerp(new THREE.Color(0xf2e8d0), 1 - storm);
    }

    // rain
    if (this.rain && this.rainPos && this.rainVel) {
      const target = precip > 0.06 ? precip : 0;
      this.rainDensity += (target - this.rainDensity) * Math.min(1, dt * 2);
      this.rain.visible = this.rainDensity > 0.02;
      if (this.rain.visible) {
        const n = this.rainDrops;
        for (let i = 0; i < n; i++) {
          const i3 = i * 3;
          this.rainPos[i3] += this.rainVel[i3] * dt;
          this.rainPos[i3 + 1] += this.rainVel[i3 + 1] * dt;
          this.rainPos[i3 + 2] += this.rainVel[i3 + 2] * dt;
          if (this.rainPos[i3 + 1] < 0.4) {
            const a = Math.random() * Math.PI * 2;
            const r = 10 + Math.random() * 330;
            this.rainPos[i3] = Math.cos(a) * r;
            this.rainPos[i3 + 1] = 180 + Math.random() * 60;
            this.rainPos[i3 + 2] = Math.sin(a) * r;
          }
        }
        (this.rainGeo!.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        (this.rain.material as THREE.PointsMaterial).opacity = this.rainDensity * 0.5;
      }
    }

    // updraft
    if (this.updraft && this.updraftPos) {
      const n = this.updraftParticles;
      for (let i = 0; i < n; i++) {
        const i3 = i * 3;
        this.updraftPos[i3 + 1] += (14 + storm * 40) * dt;
        if (this.updraftPos[i3 + 1] > 60) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() * 7;
          this.updraftPos[i3] = Math.cos(a) * r;
          this.updraftPos[i3 + 1] = 0;
          this.updraftPos[i3 + 2] = Math.sin(a) * r;
        }
      }
      (this.updraft.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.updraft.material as THREE.PointsMaterial).opacity =
        0.3 + storm * 0.55;
    }

    // bolt / flash decay
    if (this.boltLife > 0) {
      this.boltLife -= dt;
      if (this.boltLife <= 0) {
        this.bolt!.visible = false;
        this.flashLight.intensity = 0;
      }
    } else {
      this.flashLight.intensity = Math.max(0, this.flashLight.intensity - dt * 300);
    }
  }
}
