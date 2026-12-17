import * as T from 'three'

// A periodic volume follows the viewer. Wrap only at its invisible edges so
// droplets remain in world space as the camera moves through them.
export function rainfall(uniforms: Record<string, T.IUniform>) {
  const geometry = new T.InstancedBufferGeometry()
  const drops = Float32Array.from({ length: 44000 * 4 }, () => T.MathUtils.seededRandom())
  geometry.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0], 3))
  geometry.setAttribute('seed', new T.InstancedBufferAttribute(drops, 4))
  geometry.instanceCount = drops.length / 4
  const lines = new T.LineSegments(
    geometry,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec4 seed;
        uniform float time, rain, shelter;
        uniform vec2 wind, drift;
        varying float opacity;
        void main() {
          float speed = 15. + 9.*seed.w;
          vec3 travel = vec3(drift.x*2650.,-speed*time,drift.y*2650.);
          vec3 local = mod(seed.xyz*112.+travel-cameraPosition,112.)-56.;
          float d = length(local);
          vec3 p = cameraPosition+local;
          vec3 velocity = vec3(wind.x*7.95,-speed,wind.y*7.95);
          p += velocity * (.014+.012*seed.x)*position.x;
          opacity = (.085+.215*seed.w)*(.4+.6*position.x)*rain;
          opacity *= smoothstep(1.,9.,d)*(1.-smoothstep(30.,55.,d))*smoothstep(0.,.45,p.y);
          opacity *= 1.-shelter*(1.-smoothstep(3.,17.,d))*.84;
          gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader: `
        uniform vec3 tint;
        varying float opacity;
        void main(){ gl_FragColor=vec4(vec3(.86,.93,.99)*tint*1.45,opacity); }`,
    }),
  )
  lines.frustumCulled = false
  lines.renderOrder = 4
  return lines
}
