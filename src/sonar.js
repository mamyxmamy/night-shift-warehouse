import * as THREE from 'three';
import { SONAR } from './config.js';

const VERT = `
varying vec3 vWorld;
void main(){
  vec4 wp = modelMatrix * vec4(position,1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FRAG = `
uniform vec3 uOrigin; uniform float uRadius; uniform float uMaxRadius; uniform float uTailWidth; uniform vec3 uColor;
varying vec3 vWorld;
void main(){
  float d = distance(vWorld, uOrigin);
  float tail = clamp(1.0 - (uRadius - d) / uTailWidth, 0.0, 1.0);
  float head = smoothstep(uRadius, uRadius - 0.35, d);
  float fade = clamp(1.0 - uRadius / uMaxRadius, 0.15, 1.0);
  float a = (d <= uRadius) ? tail * head * fade : 0.0;
  // also keep a very faint echo just behind front
  gl_FragColor = vec4(uColor, a);
  if(a < 0.01) discard;
}`;

export class SonarSystem {
  constructor() {
    this.shared = {
      uOrigin: { value: new THREE.Vector3(0, -999, 0) },
      uRadius: { value: 0 },
      uMaxRadius: { value: SONAR.maxRadius },
      uTailWidth: { value: SONAR.tailWidth },
    };
    this.active = false;
    this.radius = 0;
    this.cooldown = 0;
    this.origin = new THREE.Vector3();
  }
  makeMaterial(colorHex) {
    return new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uOrigin: this.shared.uOrigin, uRadius: this.shared.uRadius, uMaxRadius: this.shared.uMaxRadius, uTailWidth: this.shared.uTailWidth,
        uColor: { value: new THREE.Color(colorHex) },
      },
    });
  }
  makeEdges(geometry, colorHex) {
    const edges = new THREE.EdgesGeometry(geometry);
    const lines = new THREE.LineSegments(edges, this.makeMaterial(colorHex));
    lines.scale.setScalar(1.002);
    return lines;
  }
  get ready() { return this.cooldown <= 0; }
  get cooldownRatio() { return THREE.MathUtils.clamp(1 - this.cooldown / SONAR.cooldown, 0, 1); }
  trigger(origin) {
    if (!this.ready) return false;
    this.origin.copy(origin);
    this.shared.uOrigin.value.copy(origin);
    this.radius = 0.01; this.active = true; this.cooldown = SONAR.cooldown;
    return true;
  }
  update(dt) {
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.active) {
      this.radius += SONAR.speed * dt;
      if (this.radius >= SONAR.maxRadius + SONAR.tailWidth) { this.active = false; this.radius = 0; this.shared.uRadius.value = 0; }
      else this.shared.uRadius.value = this.radius;
    }
  }
  reset() { this.active = false; this.radius = 0; this.cooldown = 0; this.shared.uRadius.value = 0; }
}
