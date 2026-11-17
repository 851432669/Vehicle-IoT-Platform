import { t } from '../../../../../../workspace/src/lib/i18n/core';
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  AmbientLight,
  BackSide,
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  ClampToEdgeWrapping,
  Color,
  CylinderGeometry,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  FrontSide,
  Group,
  HalfFloatType,
  LineLoop,
  LineBasicMaterial,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  NormalBlending,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  RepeatWrapping,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Texture,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { OBSERVATION_REGIONS } from '@/infrastructure/api/ops/observatory-demo';
import { GLOBE_LINK_LABELS, type GlobeDemoLink } from '@/infrastructure/api/ops/globe-fleet-demo';
import type { selectObservation } from '@/application/services/observatory';
import type { TrafficAlert } from '@/application/services/traffic-alerts';
import { alertColor } from './traffic-effects';
import { MainThreadDracoLoader } from './main-thread-draco';
import dayUrl from './globe-assets/earth_day_reference_4k.jpg';
import cloudsUrl from './globe-assets/earth_clouds_reference_4k.jpg';
import nightUrl from './globe-assets/earth_night_4096.jpg';
import surfaceUrl from './globe-assets/earth_bump_roughness_clouds_4096.jpg';
import milkywayUrl from './globe-assets/milkyway_4k.jpg';
import starsUrl from './globe-assets/stars.bin';
import issUrl from './globe-assets/iss.glb';

type TrafficView = ReturnType<typeof selectObservation>;

export interface GlobeSceneSettings {
  view: TrafficView;
  paused: boolean;
  theme: string;
  alert: TrafficAlert;
  autoRotate: boolean;
  links?: GlobeDemoLink[];
}

export interface GlobeSceneHandle {
  update(settings: GlobeSceneSettings): void;
  focus(id: string): void;
  zoom(delta: number): void;
  reset(): void;
  dispose(): void;
}

interface SceneOptions {
  onSelect(id: string): void;
  onMap(id: string): void;
  onAutoRotateChange(auto: boolean): void;
  onReady(): void;
  onError(message: string): void;
}

interface Marker {
  id: string;
  name: string;
  index: number;
  lon: number;
  lat: number;
  headquarters: boolean;
  group: Group;
  ring: Mesh;
  ringMaterial: MeshBasicMaterial;
  dot: Mesh;
  dotMaterial: MeshBasicMaterial;
  label: HTMLDivElement;
  pulse: Mesh | null;
  beam: Mesh | null;
  glow: Sprite | null;
  world: Vector3;
  screen: Vector2;
  visible: boolean;
}

interface ArcVisual {
  marker: Marker;
  material: ShaderMaterial;
  mesh: Mesh;
  samples: Vector3[];
  points: Points;
  pointMaterial: PointsMaterial;
  positions: Float32Array;
  count: number;
}

interface OrbitVisual {
  radius: number;
  speed: number;
  tilt: Group;
  lineMaterial: LineBasicMaterial;
  points: Points;
  material: PointsMaterial;
  positions: Float32Array;
  phases: Float32Array;
  rates: Float32Array;
  count: number;
}

const ORBIT_PALETTE = [
  { dark: '#77c9e8', light: '#1c7e95' },
  { dark: '#8399ec', light: '#3f62a8' },
  { dark: '#85dfcd', light: '#238c7d' }
];

const R = 10;
const DEG = Math.PI / 180;
// Puts the Zhangzhou Port anchor in the initial camera view, tilted with the Earth axis.
const INITIAL_SPIN = 2.86;
// Low, side-lit Sun so the terminator, city lights and atmospheric rim are all visible.
// Light the East Asia hemisphere at rest so the simulated HQ and vehicle anchors stay readable.
const SUN_DIR = new Vector3(-0.45, 0.32, 0.83).normalize();

// Demo-approximate Zhangzhou Port anchor. Never presented as a real terminal coordinate.
export const HEADQUARTERS = {
  id: 'headquarters',
  name: '漳州港总部',
  lon: 118.05,
  lat: 24.45,
  simulated: true as const
};

function surfaceDirection(lon: number, lat: number) {
  const phi = (lon + 180) * DEG;
  const theta = (90 - lat) * DEG;
  return new Vector3(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta));
}

const HQ_DIRECTION = surfaceDirection(HEADQUARTERS.lon, HEADQUARTERS.lat);

function slerpDirection(from: Vector3, to: Vector3, t: number) {
  const angle = Math.acos(Math.max(-1, Math.min(1, from.dot(to))));
  if (angle < 1e-5) return to.clone();
  const scale = Math.sin(angle);
  return from
    .clone()
    .multiplyScalar(Math.sin((1 - t) * angle) / scale)
    .addScaledVector(to, Math.sin(t * angle) / scale)
    .normalize();
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function sample(points: Vector3[], t: number, target = new Vector3()) {
  const position = clamp(t, 0, 1) * (points.length - 1);
  const index = Math.floor(position);
  const next = Math.min(points.length - 1, index + 1);
  return target.copy(points[index]).lerp(points[next], position - index);
}

function colorValue(value: string) {
  return new Color(value);
}

function pixelTexture(r: number, g: number, b: number, srgb = false) {
  const texture = new DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  if (srgb) texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function radialTexture(stops: [number, string][], size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** 沙箱仅获取公开静态文件，HTTP 错误交给各资源已有降级处理。 */
async function loadBinary(url: string) {
  const response = await fetch(url, { credentials: 'omit' });
  if (!response.ok) throw new Error(`Globe asset ${response.status}`);
  return response.arrayBuffer();
}

function loadTexture(url: string, srgb: boolean, maxSize: number, anisotropy: number) {
  return new Promise<Texture>((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      let source: HTMLImageElement | HTMLCanvasElement = image;
      if (image.width > maxSize) {
        const ratio = maxSize / image.width;
        const canvas = document.createElement('canvas');
        canvas.width = maxSize;
        canvas.height = Math.round(image.height * ratio);
        canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
        source = canvas;
      }
      const texture = new Texture(source);
      texture.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
      texture.wrapS = RepeatWrapping;
      texture.wrapT = ClampToEdgeWrapping;
      texture.minFilter = LinearMipmapLinearFilter;
      texture.magFilter = LinearFilter;
      texture.anisotropy = anisotropy;
      texture.needsUpdate = true;
      resolve(texture);
    };
    image.onerror = () => reject(new Error('globe texture unavailable'));
    image.src = url;
  });
}

const EARTH_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNw;
  varying vec3 vTw;
  varying vec3 vPw;
  varying vec3 vL;
  void main(){
    vUv = uv;
    vL = normalize(position);
    vec3 n = normalize(normal);
    vec3 tangent = cross(vec3(0.0, 1.0, 0.0), n);
    tangent = length(tangent) < 1e-4 ? vec3(1.0, 0.0, 0.0) : normalize(tangent);
    vNw = normalize(mat3(modelMatrix) * n);
    vTw = normalize(mat3(modelMatrix) * tangent);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPw = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const EARTH_FRAGMENT = /* glsl */ `
  uniform sampler2D uDay;
  uniform sampler2D uNight;
  uniform sampler2D uSurf;
  uniform sampler2D uClouds;
  uniform vec2 uTexel;
  uniform vec3 uSun;
  uniform float uLight;
  uniform float uTheme;
  uniform float uCloudShift;
  varying vec2 vUv;
  varying vec3 vNw;
  varying vec3 vTw;
  varying vec3 vPw;
  varying vec3 vL;

  void main(){
    vec3 N0 = normalize(vNw);
    vec3 tangent = normalize(vTw - N0 * dot(vTw, N0));
    vec3 bitangent = cross(N0, tangent);
    vec4 surf = texture2D(uSurf, vUv);
    float land = smoothstep(0.08, 0.3, surf.g);
    float ocean = 1.0 - land;
    float dx = texture2D(uSurf, vUv + vec2(uTexel.x, 0.0)).r;
    float dy = texture2D(uSurf, vUv + vec2(0.0, uTexel.y)).r;
    vec3 N = normalize(N0 - (tangent * (dx - surf.r) + bitangent * (dy - surf.r)) * 5.0 * land);
    vec3 L = normalize(uSun);
    vec3 V = normalize(cameraPosition - vPw);
    float ndl0 = dot(N0, L);
    float ndl = max(dot(N, L), 0.0);
    vec3 albedo = texture2D(uDay, vUv).rgb;
    albedo = mix(albedo, albedo * vec3(0.45, 0.66, 1.04), ocean * 0.55);
    vec3 sunColor = mix(vec3(1.0, 0.44, 0.2), vec3(1.0, 0.97, 0.92), smoothstep(-0.02, 0.32, ndl0));
    float clouds = smoothstep(0.05, 0.85, texture2D(uClouds, vUv + vec2(uCloudShift, 0.0)).r);
    vec3 color = albedo * sunColor * ndl * (1.0 - 0.44 * clouds);
    float night = 1.0 - smoothstep(-0.2, 0.06, ndl0);
    float twilight = smoothstep(-0.24, 0.0, ndl0) * (1.0 - smoothstep(0.04, 0.4, ndl0));
    color += albedo * vec3(0.1, 0.16, 0.26) * twilight * 0.42;
    color += texture2D(uNight, vUv).rgb * vec3(1.0, 0.7, 0.38) * 0.6 * night * (1.0 - 0.6 * clouds);
    color += albedo * (0.022 + 0.03 * uTheme);
    vec3 halfVector = normalize(L + V);
    float glint = max(dot(N0, halfVector), 0.0);
    float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(N0, V), 0.0), 5.0);
    color += sunColor * (pow(glint, 300.0) * 3.2 + pow(glint, 48.0) * 0.22) * fresnel * ocean * (1.0 - clouds) * smoothstep(0.0, 0.1, ndl0);
    float rim = pow(1.0 - max(dot(N0, V), 0.0), 4.0);
    color += vec3(0.07, 0.3, 0.85) * rim * (0.3 + 0.7 * smoothstep(-0.25, 0.5, ndl0)) * 0.42;
    color *= uLight;
    gl_FragColor = vec4(color, 1.0);
  }
`;

const CLOUD_FRAGMENT = /* glsl */ `
  uniform sampler2D uClouds;
  uniform vec3 uSun;
  uniform float uLight;
  uniform float uTheme;
  varying vec2 vUv;
  varying vec3 vNw;
  varying vec3 vTw;
  varying vec3 vPw;
  varying vec3 vL;

  void main(){
    float density = smoothstep(0.05, 0.85, texture2D(uClouds, vUv).r);
    if (density < 0.01) discard;
    vec3 N = normalize(vNw);
    vec3 L = normalize(uSun);
    vec3 V = normalize(cameraPosition - vPw);
    float ndl = dot(N, L);
    vec3 sunColor = mix(vec3(1.0, 0.48, 0.22), vec3(1.0, 0.98, 0.95), smoothstep(-0.02, 0.3, ndl));
    vec3 color = sunColor * smoothstep(-0.12, 0.28, ndl) * 0.56 * uLight;
    color += vec3(0.006, 0.011, 0.02) * (0.7 + uTheme);
    float mu = max(dot(N, V), 0.0);
    gl_FragColor = vec4(color, density * mix(0.24, 0.80, smoothstep(0.0, 0.35, mu)));
  }
`;

const ATMOSPHERE_FRAGMENT = /* glsl */ `
  uniform vec3 uSun;
  uniform vec3 uBetaR;
  uniform float uBetaM;
  uniform float uLight;
  uniform float uR;
  uniform float uRA;
  uniform float uHR;
  uniform float uHM;
  uniform float uSunI;
  uniform float uG;
  varying vec3 vPw;

  vec2 sphere(vec3 origin, vec3 direction, float radius){
    float b = dot(origin, direction);
    float c = dot(origin, origin) - radius * radius;
    float d = b * b - c;
    if (d < 0.0) return vec2(1e9, -1e9);
    d = sqrt(d);
    return vec2(-b - d, -b + d);
  }

  void main(){
    vec3 origin = cameraPosition;
    vec3 direction = normalize(vPw - origin);
    vec3 L = normalize(uSun);
    vec2 atmosphere = sphere(origin, direction, uRA);
    if (atmosphere.y < 0.0) discard;
    vec2 ground = sphere(origin, direction, uR);
    float t0 = max(atmosphere.x, 0.0);
    float t1 = atmosphere.y;
    if (ground.x > 0.0 && ground.x < t1) t1 = ground.x;
    float stepSize = (t1 - t0) / float(STEPS);
    vec3 rayleigh = vec3(0.0);
    vec3 mie = vec3(0.0);
    float depthR = 0.0;
    float depthM = 0.0;
    for (int i = 0; i < STEPS; i++) {
      vec3 p = origin + direction * (t0 + (float(i) + 0.5) * stepSize);
      float height = length(p) - uR;
      float dR = exp(-height / uHR) * stepSize;
      float dM = exp(-height / uHM) * stepSize;
      depthR += dR;
      depthM += dM;
      vec2 lightRay = sphere(p, L, uRA);
      float lightStep = lightRay.y / float(LSTEPS);
      float lightR = 0.0;
      float lightM = 0.0;
      bool shadowed = false;
      vec2 lightGround = sphere(p, L, uR * 0.998);
      if (lightGround.y > lightGround.x && lightGround.x > 0.0) shadowed = true;
      if (!shadowed) {
        for (int j = 0; j < LSTEPS; j++) {
          float h = length(p + L * (float(j) + 0.5) * lightStep) - uR;
          lightR += exp(-h / uHR) * lightStep;
          lightM += exp(-h / uHM) * lightStep;
        }
        vec3 tau = uBetaR * (depthR + lightR) + vec3(uBetaM) * 1.1 * (depthM + lightM);
        vec3 attenuation = exp(-tau);
        rayleigh += attenuation * dR;
        mie += attenuation * dM;
      }
    }
    float mu = dot(direction, L);
    float phaseR = 3.0 / (16.0 * 3.14159265) * (1.0 + mu * mu);
    float phaseM = 3.0 / (8.0 * 3.14159265) * ((1.0 - uG * uG) * (1.0 + mu * mu)) / ((2.0 + uG * uG) * pow(max(1.0 + uG * uG - 2.0 * uG * mu, 1e-4), 1.5));
    vec3 color = uSunI * uLight * (rayleigh * uBetaR * phaseR + mie * uBetaM * phaseM);
    gl_FragColor = vec4(color, 1.0);
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTheme;
  varying vec3 vDir;
  void main(){
    vec3 direction = normalize(vDir);
    vec2 uv = vec2(fract(atan(-direction.z, direction.x) / 6.2831853), asin(clamp(direction.y, -1.0, 1.0)) / 3.14159265 + 0.5);
    vec3 raw = max(texture2D(uMap, uv).rgb - vec3(0.012), 0.0);
    vec3 stars = raw * 0.18 + raw * raw * 2.0;
    vec3 deep = vec3(0.004, 0.009, 0.02);
    vec3 night = deep + stars * vec3(0.82, 0.94, 1.22);
    vec3 light = mix(vec3(0.88, 0.94, 0.95), vec3(0.72, 0.84, 0.88), 1.0 - abs(direction.y));
    vec3 color = mix(night, light, smoothstep(0.25, 0.85, uTheme));
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const STAR_VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute float aMag;
  uniform float uPx;
  varying vec3 vColor;
  varying float vSharpness;
  void main(){
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    float size = 1.7 + aMag * 4.5;
    gl_PointSize = size * uPx;
    vSharpness = max(0.3 * size * size, 2.5);
    vColor = aColor;
  }
`;

const STAR_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vSharpness;
  void main(){
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float alpha = exp(-d * d * vSharpness) * (1.0 - smoothstep(0.62, 1.0, d));
    gl_FragColor = vec4(vColor * alpha * uOpacity, 1.0);
  }
`;

const ARC_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main(){
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ARC_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uIntensity;
  uniform float uStatus;
  uniform float uSpeed;
  varying vec2 vUv;
  void main(){
    float pulse = 0.0;
    for (int i = 0; i < 3; i++) {
      float head = fract(vUv.x - uTime * uSpeed + float(i) / 3.0);
      float tail = 1.0 - smoothstep(0.0, 0.14, head);
      pulse = max(pulse, tail);
    }
    float fault = step(1.5, uStatus);
    pulse = mix(pulse, 0.12 + 0.08 * sin(uTime * 1.4), fault);
    float dash = mix(1.0, step(0.38, fract(vUv.x * 18.0)), fault);
    float alpha = uIntensity * mix(0.18 + pulse * 0.82, 0.58 + 0.08 * sin(uTime * 1.4), fault) * dash;
    vec3 color = uColor * (0.7 + pulse * 2.1);
    gl_FragColor = vec4(color, alpha);
  }
`;

export function createGlobeScene(
  canvas: HTMLCanvasElement,
  labelLayer: HTMLDivElement,
  initial: GlobeSceneSettings,
  options: SceneOptions
): GlobeSceneHandle {
  let settings = initial;
  const narrow = () => canvas.clientWidth < 700;
  const mobile = matchMedia('(max-width: 700px)').matches;
  let width = 1;
  let height = 1;
  let elapsed = 0;
  let lastFrame = performance.now();
  let activeFrame = 0;
  let needsRender = true;
  let ready = false;
  let surfaceReady = false;
  let disposed = false;
  let selected: string | null = null;
  let mapTriggered = false;
  let zoomingIn = false;
  let hovered: Marker | null = null;
  let spinRequested = true;
  let lastAutoRotate = initial.autoRotate;
  let frameFlight: {
    fromPosition: Vector3;
    fromTarget: Vector3;
    toDirection: Vector3;
    toTarget: Vector3;
    fromDistance: number;
    toDistance: number;
    progress: number;
    duration: number;
  } | null = null;

  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false });
  if (!renderer.capabilities.isWebGL2) {
    renderer.dispose();
    options.onError('WebGL 2 不可用');
    throw new Error('WebGL 2 unavailable');
  }
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.setClearColor(0x040c14, 1);
  canvas.dataset.renderer = 'three-webgl';
  canvas.dataset.ready = 'false';
  canvas.dataset.assets = 'pending';
  canvas.dataset.satellite = 'loading';
  canvas.dataset.focusCount = '0';
  canvas.dataset.tone = initial.alert.tone;
  canvas.dataset.available = String(initial.view.available);

  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1, 0.1, 20000);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.rotateSpeed = 0.38;
  controls.zoomSpeed = 0.55;
  controls.minDistance = R * 1.16;
  controls.maxDistance = R * 9;
  controls.target.set(0, 0, 0);

  const renderTarget = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: mobile ? 0 : 2 });
  const composer = new EffectComposer(renderer, renderTarget);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.62, 0.55, 0.8);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const sunColor = 0xffe4bd;
  scene.add(new AmbientLight(0x37536b, 0.6));
  const sunlight = new DirectionalLight(sunColor, 2.3);
  sunlight.position.copy(SUN_DIR).multiplyScalar(100);
  scene.add(sunlight);
  const rimLight = new DirectionalLight(0x4e8fbc, 0.7);
  rimLight.position.copy(SUN_DIR).multiplyScalar(-100);
  scene.add(rimLight);

  const skyGroup = new Group();
  skyGroup.rotation.set(0.14, 0.82, -0.04);
  scene.add(skyGroup);
  const skyUniforms = {
    uMap: { value: pixelTexture(0, 0, 0, true) },
    uTheme: { value: initial.theme === 'light' ? 1 : 0 }
  };
  const sky = new Mesh(
    new SphereGeometry(6000, 64, 36),
    new ShaderMaterial({
      uniforms: skyUniforms,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: SKY_FRAGMENT,
      side: BackSide,
      depthWrite: false
    })
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  skyGroup.add(sky);

  const starUniforms = { uPx: { value: renderer.getPixelRatio() }, uOpacity: { value: 1 } };
  const starGeometry = new BufferGeometry();
  /** 星表在首帧后读取，不阻塞地球贴图与首次交互。 */
  async function loadStars() {
    try {
      const buffer = await loadBinary(starsUrl);
      if (disposed) return;
      const values = new Float32Array(buffer);
      const stride = mobile ? 2 : 1;
      const total = Math.floor(values.length / 6);
      const count = Math.ceil(total / stride);
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const magnitudes = new Float32Array(count);
      let cursor = 0;
      for (let index = 0; index < total; index += stride) {
        const offset = index * 6;
        // Positions stay in sky-group space; the group supplies the galactic orientation.
        const direction = new Vector3(values[offset], values[offset + 1], values[offset + 2]).multiplyScalar(5600);
        positions[cursor * 3] = direction.x;
        positions[cursor * 3 + 1] = direction.y;
        positions[cursor * 3 + 2] = direction.z;
        const red = values[offset + 3];
        const green = values[offset + 4];
        const blue = values[offset + 5];
        const flux = Math.max(0.0001, red + green + blue);
        const compression = (0.11 * Math.pow(flux, 0.85)) / flux;
        colors[cursor * 3] = red * compression;
        colors[cursor * 3 + 1] = green * compression;
        colors[cursor * 3 + 2] = blue * compression;
        magnitudes[cursor] = Math.min(1, Math.log10(1 + flux) / 1.8);
        cursor++;
      }
      starGeometry.setAttribute('position', new BufferAttribute(positions, 3));
      starGeometry.setAttribute('aColor', new BufferAttribute(colors, 3));
      starGeometry.setAttribute('aMag', new BufferAttribute(magnitudes, 1));
      const starPoints = new Points(
        starGeometry,
        new ShaderMaterial({
          uniforms: starUniforms,
          vertexShader: STAR_VERTEX,
          fragmentShader: STAR_FRAGMENT,
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending
        })
      );
      starPoints.frustumCulled = false;
      starPoints.renderOrder = -9;
      skyGroup.add(starPoints);
      canvas.dataset.stars = 'ready';
      needsRender = true;
    } catch {
      canvas.dataset.stars = 'unavailable';
    }
  }

  const glowTexture = radialTexture([
    [0, 'rgba(255,255,255,1)'],
    [0.18, 'rgba(255,255,255,.9)'],
    [0.48, 'rgba(255,255,255,.22)'],
    [1, 'rgba(255,255,255,0)']
  ]);
  const sunSprite = new Sprite(
    new SpriteMaterial({ map: glowTexture, color: 0xffddb0, transparent: true, opacity: 0.38, blending: AdditiveBlending, depthWrite: false })
  );
  sunSprite.position.copy(SUN_DIR).multiplyScalar(5000);
  sunSprite.scale.set(420, 420, 1);
  sunSprite.renderOrder = -8;
  scene.add(sunSprite);

  const earthTilt = new Group();
  earthTilt.rotation.z = 23.4 * DEG;
  scene.add(earthTilt);
  const earthSpin = new Group();
  earthSpin.rotation.y = INITIAL_SPIN;
  earthTilt.add(earthSpin);

  const dayTexture = pixelTexture(8, 20, 30, true);
  const nightTexture = pixelTexture(0, 0, 0, true);
  const surfaceTexture = pixelTexture(0, 0, 0);
  const cloudTexture = pixelTexture(0, 0, 0);
  const milkyTexture = pixelTexture(0, 0, 0, true);
  const earthUniforms = {
    uDay: { value: dayTexture },
    uNight: { value: nightTexture },
    uSurf: { value: surfaceTexture },
    uClouds: { value: cloudTexture },
    uTexel: { value: new Vector2(1 / 2048, 1 / 1024) },
    uSun: { value: SUN_DIR },
    uLight: { value: 0.96 },
    uTheme: { value: initial.theme === 'light' ? 1 : 0 },
    uCloudShift: { value: 0 }
  };
  const cloudUniforms = {
    uClouds: { value: cloudTexture },
    uSun: { value: SUN_DIR },
    uLight: { value: 0.96 },
    uTheme: { value: initial.theme === 'light' ? 1 : 0 }
  };
  const earthMaterial = new ShaderMaterial({ uniforms: earthUniforms, vertexShader: EARTH_VERTEX, fragmentShader: EARTH_FRAGMENT });
  const earth = new Mesh(new SphereGeometry(R, mobile ? 96 : 160, mobile ? 64 : 100), earthMaterial);
  earth.name = 'Earth';
  earthSpin.add(earth);
  const cloudMaterial = new ShaderMaterial({
    uniforms: cloudUniforms,
    vertexShader: EARTH_VERTEX,
    fragmentShader: CLOUD_FRAGMENT,
    transparent: true,
    depthWrite: false
  });
  const clouds = new Mesh(new SphereGeometry(R * 1.006, mobile ? 80 : 128, mobile ? 52 : 80), cloudMaterial);
  clouds.renderOrder = 2;
  earthSpin.add(clouds);

  const atmosphereUniforms = {
    uSun: { value: SUN_DIR },
    uBetaR: { value: new Vector3(0.0464, 0.108, 0.265).divideScalar(0.055) },
    uBetaM: { value: 0.03 / 0.016 },
    uLight: { value: 1 },
    uR: { value: R },
    uRA: { value: R + 0.6 },
    uHR: { value: 0.055 },
    uHM: { value: 0.016 },
    uSunI: { value: 14 },
    uG: { value: 0.76 }
  };
  const atmosphere = new Mesh(
    new SphereGeometry(R + 0.6, mobile ? 96 : 144, mobile ? 64 : 96),
    new ShaderMaterial({
      uniforms: atmosphereUniforms,
      vertexShader:
        'varying vec3 vPw; void main(){ vec4 world = modelMatrix * vec4(position, 1.0); vPw = world.xyz; gl_Position = projectionMatrix * viewMatrix * world; }',
      fragmentShader: ATMOSPHERE_FRAGMENT,
      defines: { STEPS: mobile ? 8 : 14, LSTEPS: mobile ? 4 : 6 },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: FrontSide
    })
  );
  atmosphere.renderOrder = 5;
  atmosphere.frustumCulled = false;
  earthTilt.add(atmosphere);

  const orbitRoot = new Group();
  earthTilt.add(orbitRoot);
  const orbitGeometryCache: BufferGeometry[] = [];
  const orbits: OrbitVisual[] = [];
  const orbitDefinitions = [
    { radius: R * 1.23, inclination: 0.9, node: 0.5, speed: 0.028, color: '#77c9e8', count: mobile ? 54 : 96 },
    { radius: R * 1.34, inclination: -0.42, node: 2.2, speed: -0.021, color: '#8399ec', count: mobile ? 42 : 78 },
    { radius: R * 1.46, inclination: 1.29, node: 4.1, speed: 0.017, color: '#85dfcd', count: mobile ? 36 : 64 }
  ];
  for (const definition of orbitDefinitions) {
    const plane = new Group();
    plane.rotation.y = definition.node;
    const tilt = new Group();
    tilt.rotation.x = definition.inclination;
    plane.add(tilt);
    orbitRoot.add(plane);
    const linePoints: Vector3[] = [];
    for (let index = 0; index <= 220; index++) {
      const angle = (index / 220) * Math.PI * 2;
      linePoints.push(new Vector3(Math.cos(angle) * definition.radius, 0, Math.sin(angle) * definition.radius));
    }
    const lineGeometry = new BufferGeometry().setFromPoints(linePoints);
    const lineMaterial = new LineBasicMaterial({
      color: colorValue(definition.color),
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: initial.theme === 'light' ? NormalBlending : AdditiveBlending
    });
    const line = new LineLoop(lineGeometry, lineMaterial);
    line.renderOrder = 1;
    tilt.add(line);
    orbitGeometryCache.push(lineGeometry);
    const positions = new Float32Array(definition.count * 3);
    const phases = new Float32Array(definition.count);
    const rates = new Float32Array(definition.count);
    for (let index = 0; index < definition.count; index++) {
      phases[index] = (index * 2.39996) % (Math.PI * 2);
      rates[index] = definition.speed * (0.68 + (index % 9) * 0.07);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    const material = new PointsMaterial({
      color: colorValue(definition.color),
      size: 0.12,
      map: glowTexture,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      sizeAttenuation: true,
      blending: initial.theme === 'light' ? NormalBlending : AdditiveBlending
    });
    const points = new Points(geometry, material);
    points.frustumCulled = false;
    tilt.add(points);
    orbits.push({
      radius: definition.radius,
      speed: definition.speed,
      tilt,
      lineMaterial,
      points,
      material,
      positions,
      phases,
      rates,
      count: definition.count
    });
    for (let index = 0; index < definition.count; index++) {
      const angle = phases[index];
      positions[index * 3] = Math.cos(angle) * definition.radius;
      positions[index * 3 + 1] = 0;
      positions[index * 3 + 2] = Math.sin(angle) * definition.radius;
    }
    geometry.attributes.position.needsUpdate = true;
  }
  const issOrbit = orbits[0];
  const issPivot = new Group();
  issOrbit.tilt.add(issPivot);

  const labels: Marker[] = [];
  const markerGeometry = new RingGeometry(0.3, 0.42, 48);
  const dotGeometry = new CircleGeometry(0.09, 20);
  const hqRingGeometry = new RingGeometry(0.55, 0.72, 56);
  const hqDotGeometry = new CircleGeometry(0.15, 24);
  const hqPulseGeometry = new RingGeometry(0.76, 0.86, 64);
  const markersContainer = new Group();
  earthSpin.add(markersContainer);

  function makeLabel(id: string, name: string, subtitle: string, headquarters: boolean) {
    const element = document.createElement('div');
    element.className = `globe-node-label${headquarters ? ' headquarters' : ''}`;
    element.dataset.node = id;
    const title = document.createElement('b');
    element.dataset.labelSource = name;
    element.dataset.subtitleSource = subtitle;
    title.textContent = t(name);
    const detail = document.createElement('small');
    detail.textContent = t(subtitle);
    element.append(title, detail);
    labelLayer.appendChild(element);
    return element;
  }

  function addMarker(definition: { id: string; name: string; index: number; lon: number; lat: number; headquarters: boolean; subtitle: string }) {
    const direction = surfaceDirection(definition.lon, definition.lat);
    const group = new Group();
    group.position.copy(direction).multiplyScalar(R);
    group.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction);
    markersContainer.add(group);
    const ringGeometry = definition.headquarters ? hqRingGeometry : markerGeometry;
    const dotMeshGeometry = definition.headquarters ? hqDotGeometry : dotGeometry;
    const ringMaterial = new MeshBasicMaterial({
      color: definition.headquarters ? 0xffcf8f : 0x8ff2dc,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      side: DoubleSide,
      blending: initial.theme === 'light' ? NormalBlending : AdditiveBlending
    });
    const dotMaterial = new MeshBasicMaterial({
      color: definition.headquarters ? 0xffd9a3 : 0xb9ffe9,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      side: DoubleSide,
      blending: initial.theme === 'light' ? NormalBlending : AdditiveBlending
    });
    const ring = new Mesh(ringGeometry, ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.018;
    ring.renderOrder = 3;
    group.add(ring);
    const dot = new Mesh(dotMeshGeometry, dotMaterial);
    dot.rotation.x = -Math.PI / 2;
    dot.position.y = 0.026;
    dot.renderOrder = 4;
    group.add(dot);
    let pulse: Mesh | null = null;
    let beam: Mesh | null = null;
    let glow: Sprite | null = null;
    if (definition.headquarters) {
      pulse = new Mesh(
        hqPulseGeometry,
        new MeshBasicMaterial({ color: 0xffc77e, transparent: true, opacity: 0.32, depthWrite: false, side: DoubleSide, blending: AdditiveBlending })
      );
      pulse.rotation.x = -Math.PI / 2;
      pulse.position.y = 0.03;
      pulse.renderOrder = 3;
      group.add(pulse);
      beam = new Mesh(
        new CylinderGeometry(0.022, 0.1, 1.35, 8, 1, true),
        new MeshBasicMaterial({ color: 0xffcf8d, transparent: true, opacity: 0.24, depthWrite: false, side: DoubleSide, blending: AdditiveBlending })
      );
      beam.position.y = 0.68;
      beam.renderOrder = 3;
      group.add(beam);
      glow = new Sprite(
        new SpriteMaterial({ map: glowTexture, color: 0xffc77e, transparent: true, opacity: 0.34, depthWrite: false, blending: AdditiveBlending })
      );
      glow.scale.set(1.9, 1.9, 1);
      glow.position.y = 0.24;
      glow.renderOrder = 4;
      group.add(glow);
    }
    const label = makeLabel(definition.id, definition.name, definition.subtitle, definition.headquarters);
    const marker: Marker = {
      id: definition.id,
      name: definition.name,
      index: definition.index,
      lon: definition.lon,
      lat: definition.lat,
      headquarters: definition.headquarters,
      group,
      ring,
      ringMaterial,
      dot,
      dotMaterial,
      label,
      pulse,
      beam,
      glow,
      world: new Vector3(),
      screen: new Vector2(),
      visible: false
    };
    labels.push(marker);
    return marker;
  }

  const vehicles = OBSERVATION_REGIONS.map((region, index) =>
    addMarker({
      id: region.id,
      name: region.name,
      index,
      lon: region.lon,
      lat: region.lat,
      headquarters: false,
      subtitle: `NODE ${String(index + 1).padStart(2, '0')} · 模拟车辆锚点`
    })
  );
  const headquarters = addMarker({
    id: HEADQUARTERS.id,
    name: HEADQUARTERS.name,
    index: -1,
    lon: HEADQUARTERS.lon,
    lat: HEADQUARTERS.lat,
    headquarters: true,
    subtitle: 'HQ · 漳州港演示近似位置'
  });

  const arcs: ArcVisual[] = [];
  for (const marker of vehicles) {
    const start = surfaceDirection(marker.lon, marker.lat);
    const angle = start.angleTo(HQ_DIRECTION);
    const lift = 0.55 + angle * 2.6;
    const samples: Vector3[] = [];
    for (let index = 0; index <= 96; index++) {
      const t = index / 96;
      const direction = slerpDirection(start, HQ_DIRECTION, t);
      const radius = R + 0.12 + lift * Math.sin(Math.PI * t);
      samples.push(direction.multiplyScalar(radius));
    }
    const curve = new CatmullRomCurve3(samples, false, 'centripetal', 0.5);
    const material = new ShaderMaterial({
      uniforms: {
        uColor: { value: colorValue(initial.theme === 'light' ? '#126f6b' : '#69e5da') },
        uTime: { value: 0 },
        uIntensity: { value: 0.6 },
        uStatus: { value: 0 },
        uSpeed: { value: 0.17 }
      },
      vertexShader: ARC_VERTEX,
      fragmentShader: ARC_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: initial.theme === 'light' ? NormalBlending : AdditiveBlending
    });
    const mesh = new Mesh(new TubeGeometry(curve, 180, 0.037, 4, false), material);
    mesh.renderOrder = 2;
    earthSpin.add(mesh);
    const count = 5;
    const positions = new Float32Array(count * 3);
    const pointGeometry = new BufferGeometry();
    pointGeometry.setAttribute('position', new BufferAttribute(positions, 3));
    pointGeometry.setDrawRange(0, count);
    const pointMaterial = new PointsMaterial({
      color: colorValue(initial.theme === 'light' ? '#167768' : '#b4fff0'),
      size: 0.17,
      map: glowTexture,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      sizeAttenuation: true,
      blending: initial.theme === 'light' ? NormalBlending : AdditiveBlending
    });
    const points = new Points(pointGeometry, pointMaterial);
    points.frustumCulled = false;
    earthSpin.add(points);
    arcs.push({ marker, material, mesh, samples, points, pointMaterial, positions, count });
  }


  function updateIssPosition() {
    const angle = elapsed * 0.06 + 0.9;
    const position = new Vector3(Math.cos(angle) * issOrbit.radius, 0, Math.sin(angle) * issOrbit.radius);
    issPivot.position.copy(position);
    const tangent = new Vector3(-Math.sin(angle), 0, Math.cos(angle)).normalize();
    const radial = new Vector3(Math.cos(angle), 0, Math.sin(angle)).normalize();
    const side = new Vector3().crossVectors(radial, tangent).normalize();
    issPivot.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(side, radial, tangent));
  }
  updateIssPosition();

  const disposedTextures: Texture[] = [];
  const homeState = { direction: new Vector3(0, 0.11, 1).normalize(), distance: 39, target: new Vector3(0, 0, 0) };

  function fitDistance() {
    const aspect = Math.max(0.25, width / Math.max(1, height));
    // 桌面首屏以完整地球为主，左右为透明信息层；窄屏保留独立取景。
    const fraction = narrow() ? 0.42 * aspect : 0.4;
    return clamp(R / (2 * fraction * Math.tan((camera.fov * DEG) / 2)), R * 2.45, R * 9.5);
  }

  function applyViewOffset() {
    if (narrow()) camera.setViewOffset(width, height, 0, height * 0.135, width, height);
    else camera.clearViewOffset();
  }

  function computeHome() {
    homeState.distance = fitDistance();
    homeState.direction.set(0, 0.11, 1).normalize();
    homeState.target.set(0, 0, 0);
    return {
      position: homeState.direction.clone().multiplyScalar(homeState.distance),
      target: homeState.target.clone()
    };
  }

  const home = computeHome();
  camera.position.copy(home.position);
  controls.target.copy(home.target);
  applyViewOffset();
  camera.lookAt(home.target);

  function palette() {
    const dark = settings.theme !== 'light';
    const available = settings.view.available;
    const tone = settings.alert.tone;
    const toneColor = alertColor(tone, dark);
    const base = dark ? '#69e5da' : '#126f6b';
    const node = dark ? '#9ff5df' : '#0d6d72';
    const hq = dark ? '#ffd49a' : '#8a4b00';
    const muted = dark ? '#7b95a5' : '#5b7a86';
    const arc = !available ? muted : tone === 'normal' ? base : tone === 'recovery' ? toneColor : toneColor;
    return { dark, available, tone, toneColor, base, node, hq, muted, arc };
  }

  function applyTheme() {
    const dark = settings.theme !== 'light';
    skyUniforms.uTheme.value = dark ? 0 : 1;
    starUniforms.uOpacity.value = dark ? 1 : 0.12;
    starUniforms.uPx.value = renderer.getPixelRatio();
    sunSprite.visible = dark;
    sunSprite.material.opacity = dark ? 0.38 : 0;
    earthUniforms.uTheme.value = dark ? 0 : 1;
    cloudUniforms.uTheme.value = dark ? 0 : 1;
    earthUniforms.uLight.value = dark ? 0.96 : 1.1;
    cloudUniforms.uLight.value = dark ? 0.96 : 1.1;
    atmosphereUniforms.uLight.value = dark ? 1 : 1.12;
    bloom.strength = dark ? 0.4 : 0.28;
    bloom.radius = dark ? 0.5 : 0.4;
    bloom.threshold = dark ? 0.9 : 1.05;
    renderer.toneMappingExposure = dark ? 0.96 : 1.02;
    const blending = dark ? AdditiveBlending : NormalBlending;
    orbits.forEach((orbit, index) => {
      const colors = ORBIT_PALETTE[index] ?? ORBIT_PALETTE[0];
      orbit.material.blending = blending;
      orbit.material.color.set(dark ? colors.dark : colors.light);
      orbit.material.needsUpdate = true;
      orbit.lineMaterial.blending = blending;
      orbit.lineMaterial.color.set(dark ? colors.dark : colors.light);
      orbit.lineMaterial.opacity = dark ? 0.34 : 0.5;
      orbit.lineMaterial.needsUpdate = true;
    });
    for (const arc of arcs) {
      arc.material.blending = blending;
      arc.material.needsUpdate = true;
      arc.pointMaterial.blending = blending;
      arc.pointMaterial.needsUpdate = true;
    }
    for (const marker of labels) {
      const heading = marker.label.querySelector('b');
      const subtitle = marker.label.querySelector('small');
      if (heading) heading.textContent = t(marker.label.dataset.labelSource || '');
      if (subtitle && marker.headquarters) subtitle.textContent = t(marker.label.dataset.subtitleSource || '');
      if (marker.headquarters) {
        marker.ringMaterial.blending = blending;
        marker.ringMaterial.needsUpdate = true;
        marker.dotMaterial.blending = blending;
        marker.dotMaterial.needsUpdate = true;
        if (marker.pulse) {
          (marker.pulse.material as MeshBasicMaterial).blending = blending;
          (marker.pulse.material as MeshBasicMaterial).needsUpdate = true;
        }
        if (marker.beam) {
          (marker.beam.material as MeshBasicMaterial).blending = blending;
          (marker.beam.material as MeshBasicMaterial).needsUpdate = true;
        }
        if (marker.glow) marker.glow.material.blending = blending;
      } else {
        marker.ringMaterial.blending = blending;
        marker.ringMaterial.needsUpdate = true;
        marker.dotMaterial.blending = blending;
        marker.dotMaterial.needsUpdate = true;
      }
    }
    canvas.dataset.theme = settings.theme;
    needsRender = true;
  }

  function linkColor(link: GlobeDemoLink | undefined, fallback: string) {
    if (!link) return fallback;
    return link.condition === 'fault' ? '#ff526e' : link.condition === 'latency' ? '#ffc265' : '#69e5da';
  }

  function applyVisualState() {
    const state = palette();
    const tone = state.tone;
    const dark = state.dark;
    const arcColor = colorValue(state.arc);
    const nodeColor = colorValue(
      state.available ? (tone === 'normal' || tone === 'recovery' ? state.node : tone === 'unknown' ? state.muted : state.toneColor) : state.muted
    );
    const hqColor = colorValue(state.hq);
    const total = Math.max(1, settings.view.requests);
    for (const marker of labels) {
      if (marker.headquarters) {
        marker.ringMaterial.color.copy(hqColor);
        marker.dotMaterial.color.copy(colorValue(state.available ? state.hq : state.muted));
        marker.ringMaterial.opacity = state.available ? 0.5 : 0.25;
        marker.dotMaterial.opacity = state.available ? 0.95 : 0.4;
        marker.label.style.setProperty('--label', state.available ? state.hq : state.muted);
        if (marker.pulse) (marker.pulse.material as MeshBasicMaterial).color.copy(colorValue(state.available ? state.hq : state.muted));
        if (marker.beam) (marker.beam.material as MeshBasicMaterial).color.copy(colorValue(state.available ? state.hq : state.muted));
        if (marker.glow) {
          marker.glow.material.color.copy(colorValue(state.available ? state.hq : state.muted));
          marker.glow.material.opacity = state.available ? 0.34 : 0.12;
        }
      } else {
        const link = settings.links?.find((item) => item.regionId === marker.id);
        const color = linkColor(link, state.arc);
        marker.ringMaterial.color.copy(link ? colorValue(color) : nodeColor);
        marker.dotMaterial.color.copy(link ? colorValue(color) : nodeColor);
        marker.label.dataset.linkState = link?.condition ?? tone;
        const detail = marker.label.querySelector('small');
        if (link && detail)
          detail.textContent = `${t(GLOBE_LINK_LABELS[link.condition])} · ${link.latencyMs === null ? t('请求超时') : `${link.latencyMs} ms`}`;
        marker.ringMaterial.opacity = state.available ? 0.42 : 0.2;
        marker.dotMaterial.opacity = state.available ? 0.95 : 0.35;
        marker.label.style.setProperty('--label', link ? color : state.available ? (dark ? '#b7f7e9' : '#0b4d57') : state.muted);
      }
      marker.label.classList.toggle('active', marker.id === selected);
    }
    for (let index = 0; index < arcs.length; index++) {
      const arc = arcs[index];
      const region = settings.view.regions[index];
      const link = settings.links?.find((item) => item.regionId === arc.marker.id);
      const share = region.requests / total;
      const active = !selected || selected === HEADQUARTERS.id || selected === arc.marker.id;
      let intensity = state.available ? clamp(0.32 + share * 1.9, 0.35, 1.2) : 0.035;
      if (selected) intensity *= active ? 1.45 : settings.links ? 0.55 : 0.16;
      if (tone === 'critical' || tone === 'warning') intensity *= 1.18;
      if (tone === 'unknown') intensity *= 0.35;
      arc.material.uniforms.uColor.value.copy(link ? colorValue(linkColor(link, state.arc)) : arcColor);
      arc.material.uniforms.uStatus.value = link?.condition === 'fault' ? 2 : link?.condition === 'latency' ? 1 : 0;
      arc.material.uniforms.uSpeed.value = link?.condition === 'latency' ? 0.045 : 0.17;
      arc.material.uniforms.uIntensity.value = intensity;
      const points = state.available && link?.condition !== 'fault' ? clamp(Math.ceil(share * 15), 1, 5) : 0;
      arc.points.geometry.setDrawRange(0, points);
      arc.pointMaterial.color.copy(link ? colorValue(linkColor(link, state.arc)) : arcColor);
      arc.pointMaterial.opacity = state.available ? (active ? 0.9 : 0.22) : 0;
      arc.pointMaterial.size = active ? 0.17 : 0.12;
    }
    canvas.dataset.links = JSON.stringify(settings.links?.map(({ regionId, condition }) => ({ regionId, condition })) ?? []);
    canvas.dataset.tone = tone;
    canvas.dataset.available = String(state.available);
    canvas.dataset.focus = selected ?? '';
    needsRender = true;
  }

  function arcParticlePositions() {
    for (const arc of arcs) {
      const active = !selected || selected === HEADQUARTERS.id || selected === arc.marker.id;
      const link = settings.links?.find((item) => item.regionId === arc.marker.id);
      if (!settings.view.available || link?.condition === 'fault') continue;
      const speed = link?.condition === 'latency' ? 0.03 : 0.115;
      for (let index = 0; index < arc.count; index++) {
        const t = (elapsed * speed + index / arc.count + arc.marker.index * 0.11) % 1;
        const position = sample(arc.samples, t);
        arc.positions[index * 3] = position.x;
        arc.positions[index * 3 + 1] = position.y;
        arc.positions[index * 3 + 2] = position.z;
      }
      arc.points.geometry.attributes.position.needsUpdate = true;
      arc.pointMaterial.opacity = settings.view.available ? (active ? 0.9 : 0.22) : 0;
    }
  }

  function hitTest(clientX: number, clientY: number) {
    const box = canvas.getBoundingClientRect();
    const x = clientX - box.left;
    const y = clientY - box.top;
    let best: Marker | null = null;
    let distance = 24;
    for (const marker of labels) {
      if (!marker.visible) continue;
      const d = Math.hypot(marker.screen.x - x, marker.screen.y - y);
      if (d < distance) {
        best = marker;
        distance = d;
      }
    }
    return best;
  }

  function cancelFlightForInteraction() {
    if (!frameFlight) return;
    frameFlight = null;
    controls.enabled = true;
  }

  function beginFlight(position: Vector3, target: Vector3, duration = 1.35) {
    const flushDamping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = flushDamping;
    frameFlight = {
      fromPosition: camera.position.clone(),
      fromTarget: controls.target.clone(),
      toDirection: position.clone().normalize(),
      toTarget: target.clone(),
      fromDistance: camera.position.distanceTo(controls.target),
      toDistance: position.distanceTo(target),
      progress: 0,
      duration: settings.paused ? 0 : duration
    };
    controls.enabled = false;
  }

  function stepFlight(dt: number) {
    if (!frameFlight) return;
    const flight = frameFlight;
    flight.progress = flight.duration <= 0 ? 1 : Math.min(1, flight.progress + dt / flight.duration);
    const eased = flight.progress < 0.5 ? 4 * flight.progress ** 3 : 1 - (-2 * flight.progress + 2) ** 3 / 2;
    const startDirection = flight.fromPosition.clone().normalize();
    const direction = slerpDirection(startDirection, flight.toDirection, eased);
    const lift = Math.sin(Math.PI * eased) * 1.2;
    const distance = flight.fromDistance + (flight.toDistance - flight.fromDistance) * eased + lift;
    camera.position.copy(direction.multiplyScalar(distance));
    controls.target.lerpVectors(flight.fromTarget, flight.toTarget, eased);
    camera.lookAt(controls.target);
    if (flight.progress >= 1) {
      frameFlight = null;
      controls.enabled = true;
      controls.update();
    }
  }

  function focus(id: string) {
    const marker = labels.find((item) => item.id === id);
    if (!marker) return;
    // 首次点击聚焦，再次点击同一锚点直接进入对应区域地图。
    if(selected === marker.id){options.onMap(marker.id);return;}
    selected = marker.id;
    mapTriggered = false;
    canvas.dataset.focusCount = String(Number(canvas.dataset.focusCount ?? 0) + 1);
    // 聚焦只改变镜头，不改变用户主动设置的自转开关。
    options.onSelect(marker.id);
    earthSpin.updateMatrixWorld(true);
    const markerWorld = marker.group.getWorldPosition(new Vector3()).normalize();
    const hqWorld = headquarters.group.getWorldPosition(new Vector3()).normalize();
    let direction: Vector3;
    let distance: number;
    let target: Vector3;
    if (marker.headquarters) {
      direction = hqWorld.clone();
      distance = R * 2.45;
      target = hqWorld.clone().multiplyScalar(R * 0.3);
    } else {
      direction = markerWorld.clone();
      distance = R * 2.45;
      target = direction.clone().multiplyScalar(R * 0.3);
    }
    beginFlight(direction.multiplyScalar(distance), target);
    applyVisualState();
  }

  function zoom(delta: number) {
    zoomingIn = delta > 0;
    cancelFlightForInteraction();
    frameFlight = null;
    const offset = camera.position.clone().sub(controls.target);
    const distance = clamp(offset.length() * (delta > 0 ? 0.88 : 1.14), R * 1.2, R * 8.8);
    camera.position.copy(controls.target).add(offset.normalize().multiplyScalar(distance));
    controls.update();
    needsRender = true;
  }

  function resetView() {
    selected = null;
    mapTriggered = false;
    zoomingIn = false;
    spinRequested = true;
    lastAutoRotate = true;
    options.onAutoRotateChange(true);
    options.onSelect('');
    earthSpin.rotation.y = INITIAL_SPIN;
    const target = homeState.direction.clone().multiplyScalar(homeState.distance);
    beginFlight(target, homeState.target.clone(), 1.2);
    applyVisualState();
  }

  function applyFlightImmediately() {
    if (!frameFlight) return;
    frameFlight.progress = 1;
    stepFlight(0);
  }

  interface LabelRect {
    x: number;
    y: number;
    w: number;
    h: number;
  }

  let obstacles: LabelRect[] = [];

  function refreshObstacles() {
    const stage = canvas.closest('.globe-stage');
    const origin = canvas.getBoundingClientRect();
    obstacles = [];
    if (!stage) return;
    const information = stage.closest('.globe-app') ?? stage;
    information
      .querySelectorAll(
        '.globe-title, .globe-regions, .globe-detail, .globe-controls, .globe-render-status, .fleet-header, .fleet-left, .fleet-secondary, .fleet-footer'
      )
      .forEach((node) => {
        const box = node.getBoundingClientRect();
        obstacles.push({ x: box.left - origin.left, y: box.top - origin.top, w: box.width, h: box.height });
      });
  }

  function intersects(a: LabelRect, b: LabelRect) {
    return a.x < b.x + b.w + 4 && a.x + a.w + 4 > b.x && a.y < b.y + b.h + 4 && a.y + a.h + 4 > b.y;
  }

  function placeLabel(marker: Marker, accepted: LabelRect[], preferred: Array<'top' | 'right' | 'bottom' | 'left'>) {
    const w = marker.label.offsetWidth || 108;
    const h = marker.label.offsetHeight || 26;
    const gap = marker.headquarters ? 17 : 12;
    const { x, y } = marker.screen;
    for (const side of preferred) {
      const rect =
        side === 'top'
          ? { x: x - w / 2, y: y - gap - h, w, h }
          : side === 'bottom'
            ? { x: x - w / 2, y: y + gap, w, h }
            : side === 'right'
              ? { x: x + gap, y: y - h / 2, w, h }
              : { x: x - gap - w, y: y - h / 2, w, h };
      if (rect.x < 4 || rect.y < 4 || rect.x + w > width - 4 || rect.y + h > height - 4) continue;
      if (accepted.some((item) => intersects(rect, item))) continue;
      accepted.push(rect);
      marker.label.style.transform = `translate3d(${Math.round(rect.x)}px, ${Math.round(rect.y)}px, 0)`;
      marker.label.style.opacity = '1';
      return;
    }
    marker.label.style.opacity = '0';
  }

  function updateLabels() {
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld();
    const ranked = [...labels].sort((a, b) => {
      const rank = (marker: Marker) => (marker.id === selected ? 0 : marker === hovered ? 1 : marker.headquarters ? 2 : 3);
      const difference = rank(a) - rank(b);
      if (difference) return difference;
      return (settings.view.regions[b.index]?.requests ?? 0) - (settings.view.regions[a.index]?.requests ?? 0);
    });
    const accepted = [...obstacles];
    for (const marker of labels) {
      marker.group.getWorldPosition(marker.world);
      const normal = marker.world.clone().normalize();
      const toCamera = camera.position.clone().sub(marker.world).normalize();
      const projected = marker.world.clone().project(camera);
      marker.visible = normal.dot(toCamera) > 0.015 && projected.z < 1 && Math.abs(projected.x) < 1.25 && Math.abs(projected.y) < 1.25;
      marker.screen.set((projected.x * 0.5 + 0.5) * width, (-projected.y * 0.5 + 0.5) * height);
      const anchor = `${Math.round(marker.screen.x)},${Math.round(marker.screen.y)}`;
      if (marker.label.dataset.anchor !== anchor) marker.label.dataset.anchor = anchor;
      if (marker.headquarters) {
        if (marker.pulse) {
          const phase = (elapsed * 0.32) % 1;
          marker.pulse.scale.setScalar(1 + phase * 2.2);
          (marker.pulse.material as MeshBasicMaterial).opacity = marker.visible ? 0.28 * (1 - phase) : 0;
        }
        marker.ring.scale.setScalar(1 + Math.sin(elapsed * 1.4) * 0.04);
        if (marker.glow && settings.view.available) marker.glow.material.opacity = 0.28 + Math.sin(elapsed * 1.4) * 0.07;
      } else {
        const pulse = marker.id === selected ? 0.13 : 0.06;
        marker.ring.scale.setScalar(1 + Math.sin(elapsed * 1.8 + marker.index) * pulse + (marker.id === selected ? 0.12 : 0));
        marker.dot.scale.setScalar(marker.id === selected ? 1.5 : marker === hovered ? 1.25 : 1);
      }
    }
    for (const marker of ranked) {
      if (!marker.visible) {
        marker.label.style.opacity = '0';
        continue;
      }
      placeLabel(marker, accepted, marker.headquarters ? ['top', 'right', 'left', 'bottom'] : ['top', 'right', 'left', 'bottom']);
    }

  }

  function resize() {
    width = Math.max(1, Math.round(canvas.clientWidth));
    height = Math.max(1, Math.round(canvas.clientHeight));
    const pixelRatio = Math.min(
      window.devicePixelRatio || 1,
      narrow() ? 1.35 : 1.5,
      Math.sqrt((narrow() ? 1400000 : 2400000) / (width * height))
    );
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);
    camera.aspect = width / Math.max(1, height);
    applyViewOffset();
    camera.updateProjectionMatrix();
    const nextHome = computeHome();
    const wasHome = camera.position.distanceTo(home.position) < Math.max(1.2, home.position.length() * 0.05);
    home.position.copy(nextHome.position);
    home.target.copy(nextHome.target);
    if (wasHome && !frameFlight && !selected) {
      camera.position.copy(home.position);
      controls.target.copy(home.target);
      camera.lookAt(home.target);
    }
    starUniforms.uPx.value = pixelRatio;
    refreshObstacles();
    needsRender = true;
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  resize();

  let pointerDown: { x: number; y: number; time: number; id: number } | null = null;
  const handlePointerDown = (event: PointerEvent) => {
    cancelFlightForInteraction();
    pointerDown = { x: event.clientX, y: event.clientY, time: performance.now(), id: event.pointerId };
  };
  const handlePointerMove = (event: PointerEvent) => {
    if (!pointerDown) {
      const marker = hitTest(event.clientX, event.clientY);
      if (marker !== hovered) {
        hovered = marker;
        needsRender = true;
      }
      canvas.style.cursor = marker ? 'pointer' : 'grab';
    }
  };
  const handlePointerUp = (event: PointerEvent) => {
    const down = pointerDown;
    pointerDown = null;
    if (!down || down.id !== event.pointerId) return;
    if (Math.abs(event.clientX - down.x) + Math.abs(event.clientY - down.y) > 4 || performance.now() - down.time > 650) return;
    const marker = hitTest(event.clientX, event.clientY);
    if (marker) focus(marker.id);
  };
  const handlePointerLeave = () => {
    pointerDown = null;
    if (hovered) {
      hovered = null;
      needsRender = true;
    }
    canvas.style.cursor = 'grab';
  };
  const handleWheel = (event: WheelEvent) => {
    zoomingIn = event.deltaY < 0;
    cancelFlightForInteraction();
    needsRender = true;
  };
  const handleKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && selected) {
      selected = null;
      options.onSelect('');
      applyVisualState();
    }
  };
  canvas.addEventListener('pointerdown', handlePointerDown, true);
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerup', handlePointerUp);
  canvas.addEventListener('pointerleave', handlePointerLeave);
  canvas.addEventListener('wheel', handleWheel, { passive: true });
  window.addEventListener('keydown', handleKey);
  const handleContextLost = (event: Event) => {
    event.preventDefault();
    options.onError('WebGL 上下文丢失，请刷新页面');
  };
  canvas.addEventListener('webglcontextlost', handleContextLost);

  // 2K 贴图约占原 4K 纹理四分之一显存；限制各向异性采样开销。
  const maxTexture = 2048, anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  /** 只让日间地表阻塞首次可用状态，其余细节随后独立到达。 */
  loadTexture(dayUrl, true, maxTexture, anisotropy).then(texture => {
    if (disposed) { texture.dispose(); return; }
    earthUniforms.uDay.value = texture;
    disposedTextures.push(texture);
    surfaceReady = true;
    needsRender = true;
    // 遮罩下的iframe可能被浏览器暂停动画帧，首帧直接绘制，避免双方互等。
    renderScene();
  }).catch(() => {
    if (!disposed) options.onError('地表影像加载失败，请重试。');
  });

  /** 装饰资源失败不遮住已可用地球；每张贴图到达后立即更新。 */
  function loadDetails() {
    if (disposed) return;
    const textures = [
      [cloudsUrl, false, (texture: Texture) => { earthUniforms.uClouds.value = texture; cloudUniforms.uClouds.value = texture; }],
      [nightUrl, true, (texture: Texture) => { earthUniforms.uNight.value = texture; }],
      [surfaceUrl, false, (texture: Texture) => {
        earthUniforms.uSurf.value = texture;
        const image = texture.image as { width: number; height: number };
        earthUniforms.uTexel.value.set(1 / image.width, 1 / image.height);
      }],
      [milkywayUrl, true, (texture: Texture) => { skyUniforms.uMap.value = texture; }]
    ] as const;
    Promise.allSettled(textures.map(async ([url, srgb, apply]) => {
      const texture = await loadTexture(url, srgb, maxTexture, anisotropy);
      if (disposed) { texture.dispose(); return; }
      apply(texture);
      disposedTextures.push(texture);
      needsRender = true;
    })).then(results => {
      if (!disposed) canvas.dataset.assets = results.every(result => result.status === 'fulfilled') ? 'ready' : 'partial';
    });
    void loadStars();
    void loadIssModel();
  }

  function addProceduralIss() {
    if (disposed || canvas.dataset.satellite !== 'loading') return;
    const fallback = new Group();
    const body = new Mesh(
      new CylinderGeometry(0.07, 0.07, 0.85, 10),
      new MeshStandardMaterial({ color: 0xd8e1e9, metalness: 0.55, roughness: 0.4, emissive: 0x111d27 })
    );
    body.rotation.z = Math.PI / 2;
    fallback.add(body);
    const panelMaterial = new MeshStandardMaterial({ color: 0x2f5478, metalness: 0.3, roughness: 0.34, emissive: 0x0a1b2a });
    for (const side of [-1, 1]) {
      const panel = new Mesh(new BoxGeometry(0.55, 0.02, 0.32), panelMaterial);
      panel.position.x = side * 0.5;
      fallback.add(panel);
    }
    fallback.scale.setScalar(1.1);
    issPivot.add(fallback);
    canvas.dataset.satellite = 'procedural';
    needsRender = true;
  }

  /** 卫星模型异步读取，保留现有解码失败时的简化模型。 */
  async function loadIssModel() {
    let settled = false;
    const fail = () => {
      if (settled) return;
      settled = true;
      addProceduralIss();
    };
    try {
      const buffer = await loadBinary(issUrl);
      if (disposed) return;
      const loader = new GLTFLoader();
      (loader as unknown as { setDRACOLoader(value: unknown): void }).setDRACOLoader(new MainThreadDracoLoader());
      loader.parse(
        buffer,
        '',
        (gltf) => {
          if (disposed || settled) return;
          settled = true;
          try {
            gltf.scene.updateMatrixWorld(true);
            const metal: BufferGeometry[] = [];
            const panels: BufferGeometry[] = [];
            gltf.scene.traverse((object) => {
              if (!(object as Mesh).isMesh) return;
              const mesh = object as Mesh;
              const geometry = mesh.geometry.clone();
              for (const attribute of Object.keys(geometry.attributes)) {
                if (attribute !== 'position' && attribute !== 'normal') geometry.deleteAttribute(attribute);
              }
              if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
              if (!geometry.index) {
                const count = geometry.getAttribute('position').count;
                geometry.setIndex(Array.from({ length: count }, (_, index) => index));
              }
              geometry.applyMatrix4(mesh.matrixWorld);
              if (/poly|panel|solar/i.test(mesh.name) || /poly|panel|solar/i.test(mesh.parent?.name ?? '')) panels.push(geometry);
              else metal.push(geometry);
            });
            const merged = [
              {
                geometries: metal,
                material: new MeshStandardMaterial({ color: 0xdde6ee, metalness: 0.55, roughness: 0.42, emissive: 0x111d27, emissiveIntensity: 0.6 })
              },
              {
                geometries: panels,
                material: new MeshStandardMaterial({ color: 0x2f5d8c, metalness: 0.28, roughness: 0.32, emissive: 0x0a1c2e, emissiveIntensity: 0.8 })
              }
            ];
            const box = new Box3();
            for (const group of merged)
              for (const geometry of group.geometries) {
                geometry.computeBoundingBox();
                if (geometry.boundingBox) box.union(geometry.boundingBox);
              }
            let added = 0;
            if (!box.isEmpty()) {
              const size = box.getSize(new Vector3());
              const center = box.getCenter(new Vector3());
              const scale = 1.25 / Math.max(size.x, size.y, size.z);
              for (const group of merged) {
                const geometry = mergeGeometries(
                  group.geometries.filter((item) => item.getAttribute('position').count > 0),
                  false
                );
                for (const item of group.geometries) item.dispose();
                if (!geometry) continue;
                geometry.scale(scale, scale, scale);
                geometry.translate(-center.x * scale, -center.y * scale, -center.z * scale);
                const mesh = new Mesh(geometry, group.material);
                issPivot.add(mesh);
                added++;
              }
            }
            if (added) {
              canvas.dataset.satellite = 'iss';
              needsRender = true;
            } else {
              addProceduralIss();
            }
          } catch {
            addProceduralIss();
          }
        },
        fail
      );
    } catch {
      fail();
    }
  }
  applyTheme();
  applyVisualState();
  arcParticlePositions();

  /** 首帧与后续动画共用真实绘制结果，绘制失败时终止等待。 */
  function renderScene() {
    if (disposed) return;
    try {
      updateLabels();
      composer.render();
      needsRender = false;
      if (!ready && surfaceReady) {
        ready = true;
        canvas.dataset.ready = 'true';
        options.onReady();
        setTimeout(loadDetails, 0);
      }
    } catch {
      options.onError('地球场景加载失败');
    }
  }

  function frame(now: number) {
    if (disposed) return;
    activeFrame = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    const paused = settings.paused;
    if (paused) {
      if (frameFlight) applyFlightImmediately();
    } else {
      elapsed += dt;
      if (spinRequested && !frameFlight) earthSpin.rotation.y += dt * 0.022;
      clouds.rotation.y += dt * 0.0014;
      earthUniforms.uCloudShift.value = (-clouds.rotation.y / (Math.PI * 2)) % 1;
      for (const orbit of orbits) {
        for (let index = 0; index < orbit.count; index++) {
          const angle = orbit.phases[index] + elapsed * orbit.rates[index];
          orbit.positions[index * 3] = Math.cos(angle) * orbit.radius;
          orbit.positions[index * 3 + 2] = Math.sin(angle) * orbit.radius;
        }
        orbit.points.geometry.attributes.position.needsUpdate = true;
      }
      updateIssPosition();
      if (frameFlight) stepFlight(dt);
      for (const arc of arcs) arc.material.uniforms.uTime.value = elapsed + arc.marker.index * 0.37;
      arcParticlePositions();
      needsRender = true;
    }
    if (!frameFlight && controls.update()) needsRender = true;
    if (selected && zoomingIn && !mapTriggered && camera.position.distanceTo(controls.target) <= R * 1.45) {
      mapTriggered = true;
      zoomingIn = false;
      options.onMap(selected);
    }
    if (needsRender || !paused) renderScene();
  }
  activeFrame = requestAnimationFrame(frame);

  function update(next: GlobeSceneSettings) {
    const themeChanged = next.theme !== settings.theme;
    settings = next;
    if (next.autoRotate !== lastAutoRotate) {
      spinRequested = next.autoRotate;
      lastAutoRotate = next.autoRotate;
    }
    if (themeChanged) applyTheme();
    // Arc width and particle counts follow the 2-second simulated window.
    applyVisualState();
    if (next.paused && frameFlight) applyFlightImmediately();
    needsRender = true;
  }

  function dispose() {
    disposed = true;
    cancelAnimationFrame(activeFrame);
    resizeObserver.disconnect();
    canvas.removeEventListener('pointerdown', handlePointerDown, true);
    canvas.removeEventListener('pointermove', handlePointerMove);
    canvas.removeEventListener('pointerup', handlePointerUp);
    canvas.removeEventListener('pointerleave', handlePointerLeave);
    canvas.removeEventListener('wheel', handleWheel);
    canvas.removeEventListener('webglcontextlost', handleContextLost);
    window.removeEventListener('keydown', handleKey);
    labelLayer.replaceChildren();
    scene.traverse((object) => {
      const mesh = object as Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = mesh.material as MeshBasicMaterial | MeshStandardMaterial | ShaderMaterial | undefined;
      if (Array.isArray(material)) material.forEach((value) => value.dispose());
      else material?.dispose();
    });
    for (const geometry of orbitGeometryCache) geometry.dispose();
    for (const texture of [dayTexture, nightTexture, surfaceTexture, cloudTexture, milkyTexture, glowTexture, ...disposedTextures]) texture.dispose();
    composer.passes.forEach((pass) => pass.dispose?.());
    composer.renderTarget1.dispose();
    composer.renderTarget2.dispose();
    bloom.dispose();
    controls.dispose();
    renderer.dispose();
  }

  return { update, focus, zoom, reset: resetView, dispose };
}
