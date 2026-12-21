import * as THREE from "three";

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG = `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uStormTint;
uniform float uStorm;
varying vec3 vDir;
void main() {
  float h = clamp(vDir.y, -0.12, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
  float sunAmt = pow(max(dot(normalize(vDir), normalize(uSunDir)), 0.0), 220.0);
  float sunHalo = pow(max(dot(normalize(vDir), normalize(uSunDir)), 0.0), 8.0);
  float mie = pow(max(dot(normalize(vDir), normalize(uSunDir)), 0.0), 5.0);
  col += uSunColor * (sunAmt * 3.4 + sunHalo * 0.38 + mie * 0.24);
  col += uStormTint * uStorm * (0.14 + 0.2 * (1.0 - h));
  col *= 1.0 + uStorm * 0.08;
  gl_FragColor = vec4(col, 1.0);
}
`;

export interface EnvParams {
  timeOfDay: number; // 0..24
  storm: number;     // 0..1
}

export class Environment {
  readonly sun = new THREE.DirectionalLight(0xffe0b0, 2.6);
  readonly hemi = new THREE.HemisphereLight(0xbfd2e0, 0x3b352c, 0.42);
  readonly fog: THREE.FogExp2;
  private sky: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private sunTarget = new THREE.Object3D();

  constructor(private scene: THREE.Scene) {
    this.scene.add(this.hemi);
    this.scene.add(this.sun);
    this.sunTarget.position.set(300, 120, -200);
    this.scene.add(this.sunTarget);
    this.sun.target = this.sunTarget;

    this.fog = new THREE.FogExp2(0xbfc5c2, 0.0012);
    this.scene.fog = this.fog;

    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: {
        uZenith: { value: new THREE.Color(0x25406b) },
        uHorizon: { value: new THREE.Color(0xe8d9b8) },
        uSunDir: { value: new THREE.Vector3(0.5, 0.45, -0.7).normalize() },
        uSunColor: { value: new THREE.Color(0xffc987) },
        uStormTint: { value: new THREE.Color(0x33435f) },
        uStorm: { value: 0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 16), this.skyMat);
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);
  }

  hideSky() {
    this.sky.visible = false;
  }

  update(p: EnvParams) {
    const t = p.timeOfDay;
    const sunAngle = ((t - 12) / 24) * Math.PI * 2;
    const sunH = Math.sin(sunAngle) * 0.85 + 0.05;
    const sunL = Math.cos(sunAngle);
    const sunDir = new THREE.Vector3(0.55 * sunL, Math.max(0.04, sunH), -0.55);
    sunDir.normalize();
    this.skyMat.uniforms.uSunDir.value.copy(sunDir);

    const elev = Math.max(0, Math.sin(sunAngle));
    const duskK = Math.min(1, Math.pow(Math.max(0, 0.42 - elev), 1.4) * 1.5);
    const nightK = Math.min(1, Math.max(0, 0.1 - elev) * 7);
    const zenith = new THREE.Color(0x1d3d68)
      .lerp(new THREE.Color(0x7a6a52), duskK * 0.85)
      .lerp(new THREE.Color(0x0a101c), nightK * 0.9);
    const horizon = new THREE.Color(0xd8cbb0)
      .lerp(new THREE.Color(0xff9a5c), duskK * 0.95)
      .lerp(new THREE.Color(0x161c2a), nightK * 0.8);
    this.skyMat.uniforms.uZenith.value.copy(zenith).multiplyScalar(0.92);
    this.skyMat.uniforms.uHorizon.value.copy(horizon).multiplyScalar(0.9);
    this.skyMat.uniforms.uSunColor.value
      .set(0xffcf9a)
      .lerp(new THREE.Color(0xff6a3c), duskK * 0.9)
      .lerp(new THREE.Color(0x8fa6c8), nightK * 0.7);
    this.skyMat.uniforms.uStorm.value = p.storm;

    // sun direction light
    this.sun.position.copy(sunDir).multiplyScalar(900);
    this.sun.color.set(0xffe0b0).lerp(new THREE.Color(0xff6a3c), duskK * 0.75);
    this.sun.intensity = 2.5 * (1 - nightK * 0.8) * (1 - p.storm * 0.45);

    this.fog.color.copy(horizon).lerp(new THREE.Color(0x2a3348), p.storm * 0.7);
    this.fog.density = 0.0011 + p.storm * 0.0016 + nightK * 0.0004;
  }
}
