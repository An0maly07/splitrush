import * as THREE from 'three';
import { look } from './looks';

/** Towards the sun. */
export const sunWay = () => new THREE.Vector3(...look.sunWay).normalize();

const v3 = (c: readonly number[]) => `vec3(${c.map((v) => v.toFixed(4)).join(', ')})`;

/** The colour of the sky in one direction, for everything that shows or mirrors it. */
export const skyCode = () => `
  uniform vec3 uSun;
  vec3 skyAt(vec3 way) {
    float y = max(way.y, 0.0);
    vec3 c = mix(${v3(look.low)}, ${v3(look.mid)}, smoothstep(0.0, 0.34, y));
    c = mix(c, ${v3(look.high)}, smoothstep(0.22, 0.95, y));
    float near = max(0.0, dot(way, uSun));
    c += vec3(1.0, 0.86, 0.66) * (pow(near, 8.0) * 0.10 + pow(near, 90.0) * 0.35);
    // Below the horizon it is the light off the land.
    return mix(c, ${v3(look.under)}, smoothstep(0.0, -0.25, way.y));
  }`;

/** The dome over everything, with drifting clouds that are lit by the sun. */
export function skyMaterial(uniforms: { uTime: { value: number }; uNoise: { value: THREE.Texture | null }; uSun: { value: THREE.Vector3 } }) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms,
    vertexShader: 'varying vec3 way; void main(){ way = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 way; uniform float uTime; uniform sampler2D uNoise;
      ${skyCode()}
      // How thick the cloud is at one point of the sky.
      float cloud(vec2 p) {
        vec2 wind = uTime * vec2(0.0016, 0.0009);
        float big = texture2D(uNoise, p * 0.055 + wind).r, mid = texture2D(uNoise, p * 0.17 + wind * 1.7 + 0.31).r, small = texture2D(uNoise, p * 0.53 + wind * 2.6).r, tiny = texture2D(uNoise, p * 1.7 + wind * 4.0).r;
        return big * 0.55 + mid * 0.27 + small * 0.13 + tiny * 0.05;
      }
      void main(){
        vec3 d = normalize(way);
        vec3 c = skyAt(d);
        if (d.y > 0.0) {
          vec2 p = d.xz / (d.y + 0.09);
          float thick = cloud(p), body = smoothstep(0.515, 0.62, thick);
          // Looking a step towards the sun tells which side of the cloud is lit.
          vec2 step1 = normalize(uSun.xz) * 0.22;
          float shade = clamp((cloud(p + step1) - thick) * 7.0 + smoothstep(0.55, 0.78, thick) * 0.75, 0.0, 1.0);
          float near = max(0.0, dot(d, uSun));
          vec3 lit = vec3(1.25, 1.2, 1.14) + vec3(0.9, 0.7, 0.45) * pow(near, 12.0) * (1.0 - body * 0.6);
          vec3 puff = mix(lit, vec3(0.52, 0.60, 0.72), shade);
          puff *= ${v3(look.cloud)};
          // Far clouds sink into the haze.
          puff = mix(min(${v3(look.low)} * 1.1, vec3(1.0)), puff, smoothstep(0.02, 0.3, d.y));
          c = mix(c, puff, body * smoothstep(0.015, 0.16, d.y) * 0.96);
          c += vec3(1.0, 0.92, 0.75) * smoothstep(0.99935, 0.9997, near) * 9.0 * (1.0 - body);
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
