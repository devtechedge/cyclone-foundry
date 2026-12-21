import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { makeGlowTexture } from "./glow";
import { AtmosphereCore } from "./AtmosphereCore";
import { Environment } from "./Environment";
import { Machine } from "./Machine";
import { WeatherFX } from "./WeatherFX";
import { AudioSys } from "./AudioSys";
import { detectQuality, type QualityProfile } from "../util/quality";
import { useFoundry } from "../state/store";

/**
 * Deterministic orbit rig: yaw/pitch/distance around a target.
 * No dependency on OrbitControls internal state.
 */
class CameraRig {
  yaw = 0.62;
  pitch = 0.42;
  dist = 120;
  target = new THREE.Vector3(0, 9, 14);
  private minDist = 14;
  private maxDist = 340;
  private minPitch = 0.06;
  private maxPitch = 1.32;

  attach(el: HTMLElement) {
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      el.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      this.yaw -= dx * 0.005;
      this.pitch = Math.min(this.maxPitch, Math.max(this.minPitch, this.pitch + dy * 0.005));
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      this.dist = Math.min(this.maxDist, Math.max(this.minDist, this.dist * (1 + Math.sign(e.deltaY) * 0.08)));
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("wheel", onWheel);
    };
  }

  apply(camera: THREE.PerspectiveCamera) {
    const cp = Math.cos(this.pitch);
    camera.position.set(
      this.target.x + this.dist * cp * Math.cos(this.yaw),
      this.target.y + this.dist * Math.sin(this.pitch),
      this.target.z + this.dist * cp * Math.sin(this.yaw),
    );
    camera.lookAt(this.target);
  }
}

const CAM_PRESETS: { pos: [number, number, number]; look: [number, number, number] }[] = [
  { pos: [96, -46, 26], look: [0, 6, 16] },
  { pos: [58, -30, 18], look: [-6, 8, 16] },
  { pos: [0, -46, 22], look: [0, 10, 18] },
  { pos: [66, 28, 8], look: [-6, 6, 14] },
  { pos: [18, 6, 2], look: [0, 12, 16] },
];

export class SceneManager {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private rig = new CameraRig();
  private rigDetach: (() => void) | null = null;
  private glowSprite: THREE.Sprite | null = null;
  private stormGlow: THREE.Sprite | null = null;
  private env: Environment;
  private sim = new AtmosphereCore();
  private machine: Machine;
  private fx: WeatherFX;
  private audio = new AudioSys();
  private quality: QualityProfile;
  private raf = 0;
  private clock = new THREE.Clock();
  private acc = 0;
  private stableDt = 1 / 60;
  private disposed = false;
  private strikeCooldown = 0;
  private fpsWindow: number[] = [];
  private fpsSampleT = 0;
  private presetLerp = 0;
  private presetFrom = new THREE.Vector3();
  private presetTo = new THREE.Vector3();
  private lookFrom = new THREE.Vector3();
  private lookTo = new THREE.Vector3();
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private debugPix = typeof location !== "undefined" && new URLSearchParams(location.search).get("debugpix") === "1";
  private testMode = typeof location !== "undefined" && new URLSearchParams(location.search).get("test") === "1";
  private probeMode = typeof location !== "undefined" && new URLSearchParams(location.search).get("probe") === "1";
  private probe2Mode = typeof location !== "undefined" && new URLSearchParams(location.search).get("probe2") === "1";
  private sampleSky: () => number[][] = () => [];
  private skyRequested = false;
  private lastSkySamples: number[][] = [];
  private lastPixel: number[] | null = null;
  private dumpRequested = false;
  private lastDump: string | null = null;
  private testScene: THREE.Scene | null = null;
  private testCam: THREE.PerspectiveCamera | null = null;
  private probeMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });

  constructor(private container: HTMLElement) {
    this.quality = detectQuality();
    this.renderer = new THREE.WebGLRenderer({
      antialias: this.quality.tier === "high",
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.quality.pixelRatioCap));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = this.quality.shadowMap;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.85;
    this.renderer.debug.checkShaderErrors = true;
    container.appendChild(this.renderer.domElement);
    this.rigDetach = this.rig.attach(this.renderer.domElement);

    // image-based lighting: warm studio room for metal reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.38;
    pmrem.dispose();

    // contact shadow blobs at anchor points
    const blobTex = makeGlowTexture(0x000000);
    const blobMat = new THREE.MeshBasicMaterial({
      map: blobTex,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const addBlob = (x: number, z: number, r: number) => {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), blobMat);
      b.rotation.x = -Math.PI / 2;
      b.position.set(x, 0.08, z);
      this.scene.add(b);
    };
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      addBlob(Math.cos(a) * 57, Math.sin(a) * 57, 13);
    }
    addBlob(64, 26, 12);
    addBlob(0, 0, 26);
    const wa = Math.PI / 6;
    addBlob(Math.cos(wa) * 58.5, Math.sin(wa) * 58.5, 8);

    this.camera = new THREE.PerspectiveCamera(
      50,
      container.clientWidth / container.clientHeight,
      0.1,
      3000,
    );
    this.rig.yaw = 0.62;
    this.rig.pitch = 0.42;
    this.rig.dist = 120;
    this.rig.target.set(0, 9, 14);
    this.rig.apply(this.camera);

    this.env = new Environment(this.scene);
    this.machine = new Machine(this.scene, this.quality);
    this.fx = new WeatherFX(this.scene, this.quality, this.sim);
    if (new URLSearchParams(location.search).get("bgtest") === "1") {
      this.scene.background = new THREE.Color(0x1d3d68);
      this.env.hideSky();
    }

    // three processing
    (window as any).__cfDebug = () => {
      let meshes = 0;
      let triangles = 0;
      const mats = new Map<string, number>();
      this.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          meshes++;
          triangles += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
          const name = Array.isArray(m.material) ? m.material.map((x) => x.name).join("|") : (m.material as THREE.MeshStandardMaterial)?.name;
          if (name) mats.set(name, (mats.get(name) ?? 0) + 1);
        }
      });
      return {
        calls: this.renderer.info.render.calls,
        tris: this.renderer.info.render.triangles,
        programs: this.renderer.info.programs?.length ?? 0,
        glVersion: this.renderer.getContext().getParameter(this.renderer.getContext().VERSION),
        sceneChildren: this.scene.children.length,
        meshes,
        sceneTriangles: Math.round(triangles),
        materials: Object.fromEntries(mats),
        cameraPos: this.camera.position.toArray(),
        cameraTarget: this.rig.target.toArray(),
        lastPixel: this.lastPixel,
        skySamples: this.lastSkySamples,
        dumpUrl: this.lastDump,
      };
    };
    (window as any).__cfRequestDump = () => {
      this.dumpRequested = true;
      this.lastDump = null;
    };
    (window as any).__cfRequestSky = () => {
      this.skyRequested = true;
    };
    this.sampleSky = () => {
      try {
        const gl = this.renderer.getContext();
        const w = this.renderer.domElement.width;
        const h = this.renderer.domElement.height;
        const pts: [number, number][] = [
          [0.5, 0.93], [0.5, 0.8], [0.5, 0.68], [0.5, 0.55],
          [0.5, 0.42], [0.2, 0.72], [0.82, 0.8],
        ];
        const out: number[][] = [];
        const pix = new Uint8Array(4);
        for (const [nx, ny] of pts) {
          const x = Math.floor(nx * w);
          const y = Math.floor((1 - ny) * h);
          gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pix);
          out.push([Math.round(nx * 100), Math.round(ny * 100), ...Array.from(pix).slice(0, 3)]);
        }
        return out;
      } catch {
        return [];
      }
    };
    // additive glow sprites (replaces broken full-screen bloom)
    const coreTex = makeGlowTexture(0xffa44a);
    this.glowSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: coreTex, color: 0xffb25c, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.glowSprite.position.set(0, 6, 0);
    this.glowSprite.scale.setScalar(46);
    this.scene.add(this.glowSprite);
    const stormTex = makeGlowTexture(0x8fa8cc);
    this.stormGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: stormTex, color: 0xaec4e0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.stormGlow.position.set(0, 130, 0);
    this.stormGlow.scale.setScalar(260);
    this.scene.add(this.stormGlow);

    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);

    window.addEventListener("resize", this.onResize);
    void this.machine.load((p) => {
      useFoundry.getState().setLoading(0.6 + p * 0.4);
    }).then(() => {
      useFoundry.getState().setReady(true);
    });
  }

  private onPointerDown = (e: PointerEvent) => {
    const st = useFoundry.getState();
    if (!st.allowAudio) st.enableAudio();
    this.audio.start();
    if (this.strikeCooldown > 0) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
      const d = Math.hypot(hit.x, hit.z);
      if (d < 360) {
        this.strikeAt(hit.x, hit.z);
        this.strikeCooldown = 0.9;
      }
    }
  };

  strikeAt(x: number, z: number) {
    const st = useFoundry.getState();
    const severity = 0.3 + st.gauge.lightning * 0.7;
    this.fx.spawnLightning(new THREE.Vector3(x, 60, z));
    if (severity > 0.15) this.audio.thunder(severity);
    this.audio.creak(severity);
  }

  preselect(i: number) {
    const p = CAM_PRESETS[i];
    if (!p) return;
    this.presetFrom.copy(this.camera.position);
    this.presetTo.set(...p.pos);
    this.lookFrom.copy(this.rig.target);
    this.lookTo.set(...p.look);
    this.presetLerp = 0.0001;
  }

  private onResize = () => {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private updateFps(dt: number, now: number) {
    this.fpsSampleT += dt;
    if (this.fpsSampleT >= 0.5) {
      const fps = 1 / Math.max(1e-4, dt);
      this.fpsWindow.push(fps);
      if (this.fpsWindow.length > 10) this.fpsWindow.shift();
      const avg = this.fpsWindow.reduce((a, b) => a + b, 0) / this.fpsWindow.length;
      useFoundry.getState().setGauge({ fps: Math.round(avg) });
      this.fpsSampleT = 0;
      void now;
    }
  }

  private frame = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const dtRaw = this.clock.getDelta();
    const dt = Math.min(dtRaw, 0.1);
    this.acc += dt;
    while (this.acc >= this.stableDt) {
      this.step(this.stableDt);
      this.acc -= this.stableDt;
    }

    const st = useFoundry.getState();
    const { heat, moisture, shear, harvest, cam } = st;
    const snap = this.sim.tick(dt, { heat, moisture, shear, harvest });

    // storm-driven auto lightning
    this.strikeCooldown = Math.max(0, this.strikeCooldown - dt);
    if (snap.lightning > 0.72 && this.strikeCooldown === 0 && Math.random() < dt * 1.8) {
      const a = Math.random() * Math.PI * 2;
      const r = 40 + Math.random() * 280;
      this.strikeAt(Math.cos(a) * r, Math.sin(a) * r);
      this.strikeCooldown = 1.6;
    }

    this.env.update({ timeOfDay: 15.2, storm: snap.cloud });
    this.machine.animate({
      heat,
      shear,
      harvest,
      storm: snap.storm === "supercell" ? 1 : snap.cloud,
      precip: snap.precip,
      time: performance.now() * 0.001,
    });
    this.fx.update(dt, performance.now() * 0.001, snap.cloud, snap.precip);
    this.audio.update(heat, shear, snap.cloud, snap.precip);

    // preset flight
    if (this.presetLerp > 0 && this.presetLerp < 1) {
      this.presetLerp = Math.min(1, this.presetLerp + dt * 0.8);
      const k = 1 - Math.pow(1 - this.presetLerp, 3);
      this.camera.position.lerpVectors(this.presetFrom, this.presetTo, k);
      this.rig.target.lerpVectors(this.lookFrom, this.lookTo, k);
      this.camera.lookAt(this.rig.target);
    } else if (this.presetLerp >= 1 && cam !== -1) {
      this.presetLerp = 0;
    } else {
      this.rig.apply(this.camera);
    }

    if (this.glowSprite) {
      const gm = this.glowSprite.material as THREE.SpriteMaterial;
      gm.opacity = 0.3 + heat * 0.45 + snap.precip * 0.15;
      this.glowSprite.scale.setScalar(40 + heat * 24 + snap.precip * 14);
    }
    if (this.stormGlow) {
      const sm = this.stormGlow.material as THREE.SpriteMaterial;
      sm.opacity = snap.cloud * 0.22 + snap.lightning * 0.25;
    }
    this.renderer.render(this.scene, this.camera);
    if (this.probe2Mode) {
      this.camera.position.set(60, 40, 30);
      this.rig.target.set(0, 10, 0);
      this.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.frustumCulled = false;
      });
      this.renderer.render(this.scene, this.camera);
    } else if (this.probeMode) {
      this.camera.position.set(60, 40, 30);
      this.rig.target.set(0, 10, 0);
      this.scene.fog = null;
      this.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.material = this.probeMat;
          m.frustumCulled = false;
        }
      });
      this.renderer.render(this.scene, this.camera);
    } else if (this.testMode) {
      if (!this.testScene) {
        this.testScene = new THREE.Scene();
        this.testScene.background = new THREE.Color(0xff0000);
        const tri = new THREE.Mesh(
          new THREE.PlaneGeometry(2, 2),
          new THREE.MeshBasicMaterial({ color: 0x00ff00 }),
        );
        this.testScene.add(tri);
        this.testCam = new THREE.PerspectiveCamera(50, 1, 0.1, 10);
        this.testCam.position.set(0, 0, 2);
      }
      this.renderer.render(this.testScene, this.testCam!);
    }
    if (this.debugPix || this.testMode) {
      try {
        const gl = this.renderer.getContext();
        const pix = new Uint8Array(4);
        gl.readPixels(
          Math.floor(this.renderer.domElement.width / 2),
          Math.floor(this.renderer.domElement.height / 2),
          1,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pix,
        );
        this.lastPixel = Array.from(pix);
      } catch {
        this.lastPixel = null;
      }
    }
    if (this.dumpRequested) {
      this.dumpRequested = false;
      try {
        this.lastDump = this.grabPng();
      } catch {
        this.lastDump = null;
      }
    }
    if (this.skyRequested) {
      this.skyRequested = false;
      this.lastSkySamples = this.sampleSky();
    }

    this.updateFps(dt, performance.now());
    useFoundry.getState().setGauge({
      vapor: Math.round(snap.vapor * 100) / 100,
      precipitation: Math.round(snap.precip * 100) / 100,
      storm: snap.storm,
      wind: Math.round(snap.windSpeed * 10) / 10,
      lightning: Math.round(snap.lightning * 100) / 100,
    });
  };

  private step(dt: number) {
    void dt;
  }

  private grabPng(): string {
    const gl = this.renderer.getContext();
    const w = this.renderer.domElement.width;
    const h = this.renderer.domElement.height;
    const buf = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d")!;
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      const srcRow = (h - 1 - y) * w * 4;
      img.data.set(buf.subarray(srcRow, srcRow + w * 4), y * w * 4);
    }
    ctx.putImageData(img, 0, 0);
    const small = document.createElement("canvas");
    small.width = 1024;
    small.height = Math.round((h / w) * 1024);
    small.getContext("2d")!.drawImage(cv, 0, 0, small.width, small.height);
    return small.toDataURL("image/png");
  }

  start() {
    this.clock.start();
    this.frame();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.onResize);
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.rigDetach?.();
    this.renderer.dispose();
    this.audio.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
