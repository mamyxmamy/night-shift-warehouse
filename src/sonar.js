import * as THREE from 'three';
import { SONAR } from './config.js';

const VERT = `
uniform float uTime;
uniform float uJitter;
varying vec3 vWorld;
void main(){
  vec3 pos = position;
  if (uJitter > 0.0) {
    float n1 = sin(uTime * 37.0 + pos.y * 19.0 + pos.x * 13.0);
    float n2 = cos(uTime * 43.0 + pos.z * 23.0 + pos.y * 17.0);
    pos.x += n1 * uJitter;
    pos.z += n2 * uJitter;
    pos.y += (n1 * n2) * uJitter * 0.6;
  }
  vec4 wp = modelMatrix * vec4(pos,1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FRAG = `
uniform vec3 uOrigin; uniform float uRadius; uniform float uMaxRadius; uniform float uTailWidth; uniform vec3 uColor;
uniform float uAge; uniform float uPersist; uniform float uSpeed;
uniform vec3 uEnemyOrigin; uniform float uEnemyRadius; uniform float uEnemyMaxRadius;
uniform vec3 uTouchOrigin; uniform float uTouchRadius;
varying vec3 vWorld;
void main(){
  float d = distance(vWorld, uOrigin);
  float tail = clamp(1.0 - (uRadius - d) / uTailWidth, 0.0, 1.0);
  float head = smoothstep(uRadius, uRadius - 0.35, d);
  float fade = clamp(1.0 - uRadius / uMaxRadius, 0.15, 1.0);
  float arrival = d / uSpeed;
  float persist = (uAge > arrival) ? pow(clamp(1.0 - (uAge - arrival) / uPersist, 0.0, 1.0), 0.55) : 0.0;
  float a = (d <= uRadius && uRadius > 0.0) ? max(tail, persist) * head * fade : 0.0;

  // Tactile wall-touch micro-ripple (1.8m radius)
  float ta = 0.0;
  if (uTouchRadius > 0.0) {
    float td = distance(vWorld, uTouchOrigin);
    float tfade = clamp(1.0 - uTouchRadius / 1.85, 0.0, 1.0);
    ta = (td <= uTouchRadius) ? (1.0 - td / max(uTouchRadius, 0.01)) * tfade * 0.55 : 0.0;
  }

  // Secondary red reverse-sonar pulse from monster impacts / sudden brakes
  float ea = 0.0;
  if (uEnemyRadius > 0.0) {
    float ed = distance(vWorld, uEnemyOrigin);
    float etail = clamp(1.0 - (uEnemyRadius - ed) / 2.6, 0.0, 1.0);
    float ehead = smoothstep(uEnemyRadius, uEnemyRadius - 0.35, ed);
    float efade = clamp(1.0 - uEnemyRadius / uEnemyMaxRadius, 0.0, 1.0);
    ea = (ed <= uEnemyRadius) ? etail * ehead * efade * 0.85 : 0.0;
  }

  float baseA = max(a, ta);
  float outA = max(baseA, ea);
  if (outA < 0.01) discard;
  vec3 enemyCol = vec3(1.0, 0.07, 0.14);
  vec3 finalCol = (ea > baseA) ? mix(uColor, enemyCol, clamp(ea / max(outA, 0.001), 0.0, 1.0)) : uColor;
  gl_FragColor = vec4(finalCol, outA);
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
      uTime: { value: 0 },
      uEnemyOrigin: { value: new THREE.Vector3(0, -999, 0) },
      uEnemyRadius: { value: 0 },
      uEnemyMaxRadius: { value: 13.0 },
      uTouchOrigin: { value: new THREE.Vector3(0, -999, 0) },
      uTouchRadius: { value: 0 },
    };
    this.active = false;
    this.age = 0;
    this.radius = 0;
    this.cooldown = 0;
    this.origin = new THREE.Vector3();
    this.enemyActive = false;
    this.enemyRadius = 0;
    this.touchActive = false;
    this.touchRadius = 0;
  }
  makeMaterial(colorHex, jitter = 0) {
    return new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uOrigin: this.shared.uOrigin, uRadius: this.shared.uRadius, uMaxRadius: this.shared.uMaxRadius, uTailWidth: this.shared.uTailWidth,
        uAge: this.shared.uAge, uPersist: this.shared.uPersist, uSpeed: this.shared.uSpeed, uTime: this.shared.uTime,
        uEnemyOrigin: this.shared.uEnemyOrigin, uEnemyRadius: this.shared.uEnemyRadius, uEnemyMaxRadius: this.shared.uEnemyMaxRadius,
        uTouchOrigin: this.shared.uTouchOrigin, uTouchRadius: this.shared.uTouchRadius,
        uJitter: { value: jitter },
        uColor: { value: new THREE.Color(colorHex) },
      },
    });
  }
  makeEdges(geometry, colorHex, jitter = 0) {
    const edges = new THREE.EdgesGeometry(geometry);
    const lines = new THREE.LineSegments(edges, this.makeMaterial(colorHex, jitter));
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
  triggerTouch(pos) {
    this.shared.uTouchOrigin.value.set(pos.x, pos.y || 1.2, pos.z);
    this.touchRadius = 0.05;
    this.touchActive = true;
    this.shared.uTouchRadius.value = 0.05;
  }
  triggerEnemyWave(pos) {
    this.shared.uEnemyOrigin.value.set(pos.x, 1.2, pos.z);
    this.enemyRadius = 0.01;
    this.enemyActive = true;
    this.shared.uEnemyRadius.value = 0.01;
  }
  update(dt) {
    this.shared.uTime.value += dt;
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.active) {
      this.age += dt;
      this.radius += SONAR.speed * dt;
      if (this.age >= SONAR.maxRadius / SONAR.speed + SONAR.persist) {
        this.active = false; this.radius = 0; this.age = 0;
        this.shared.uRadius.value = 0; this.shared.uAge.value = 0;
      } else {
        this.shared.uRadius.value = this.radius; this.shared.uAge.value = this.age;
      }
    }
    if (this.touchActive) {
      this.touchRadius += 4.2 * dt;
      if (this.touchRadius >= 1.85) {
        this.touchActive = false; this.touchRadius = 0;
        this.shared.uTouchRadius.value = 0;
      } else {
        this.shared.uTouchRadius.value = this.touchRadius;
      }
    }
    if (this.enemyActive) {
      this.enemyRadius += 14.0 * dt;
      if (this.enemyRadius >= this.shared.uEnemyMaxRadius.value) {
        this.enemyActive = false; this.enemyRadius = 0;
        this.shared.uEnemyRadius.value = 0;
      } else {
        this.shared.uEnemyRadius.value = this.enemyRadius;
      }
    }
  }
  reset() {
    this.active = false; this.radius = 0; this.age = 0; this.cooldown = 0;
    this.shared.uRadius.value = 0; this.shared.uAge.value = 0;
    this.enemyActive = false; this.enemyRadius = 0; this.shared.uEnemyRadius.value = 0;
    this.touchActive = false; this.touchRadius = 0; this.shared.uTouchRadius.value = 0;
  }
}
