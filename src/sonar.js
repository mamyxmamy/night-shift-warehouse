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
uniform float uAge; uniform float uPersist; uniform float uSpeed;
varying vec3 vWorld;
void main(){
  float d = distance(vWorld, uOrigin);
  float tail = clamp(1.0 - (uRadius - d) / uTailWidth, 0.0, 1.0);
  float head = smoothstep(uRadius, uRadius - 0.35, d);
  float fade = clamp(1.0 - uRadius / uMaxRadius, 0.15, 1.0);
  // lingering echo: once the front has passed, the contour stays lit and
  // fades linearly over uPersist seconds since its arrival time
  float arrival = d / uSpeed;
  float persist = (uAge > arrival) ? clamp(1.0 - (uAge - arrival) / uPersist, 0.0, 1.0) : 0.0;
  float a = (d <= uRadius) ? max(tail, persist) * head * fade : 0.0;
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
      uAge: { value: 0 },
      uPersist: { value: SONAR.persist },
      uSpeed: { value: SONAR.speed },
    };
    this.active = false;
    this.age = 0;
    this.radius = 0;
    this.cooldown = 0;
    this.origin = new THREE.Vector3();
  }
  makeMaterial(colorHex) {
    return new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uOrigin: this.shared.uOrigin, uRadius: this.shared.uRadius, uMaxRadius: this.shared.uMaxRadius, uTailWidth: this.shared.uTailWidth,
        uAge: this.shared.uAge, uPersist: this.shared.uPersist, uSpeed: this.shared.uSpeed,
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
    this.radius = 0.01; this.age = 0; this.active = true; this.cooldown = SONAR.cooldown;
    this.shared.uAge.value = 0;
    return true;
  }
  update(dt) {
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.active) {
      this.age += dt;
      this.radius += SONAR.speed * dt;
      // stay active until the farthest contour (at maxRadius) has had its
      // full persist time after the front reached it
      if (this.age >= SONAR.maxRadius / SONAR.speed + SONAR.persist) { this.active = false; this.radius = 0; this.age = 0; this.shared.uRadius.value = 0; this.shared.uAge.value = 0; }
      else { this.shared.uRadius.value = this.radius; this.shared.uAge.value = this.age; }
    }
  }
  reset() { this.active = false; this.radius = 0; this.age = 0; this.cooldown = 0; this.shared.uRadius.value = 0; this.shared.uAge.value = 0; }
}
