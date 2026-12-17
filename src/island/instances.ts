import * as T from 'three'

// Keep each mesh in one draw. Only rewrite slots whose visible instance changed.
export function instances(
  geometry: T.BufferGeometry,
  material: T.ShaderMaterial,
  transforms: T.Matrix4[],
  colors?: T.Color[],
  windMargin = 0,
) {
  const mesh = new T.InstancedMesh(geometry, material, transforms.length)
  mesh.frustumCulled = false
  geometry.computeBoundingSphere()
  const bounds = transforms.map(matrix => {
    const sphere = geometry.boundingSphere!.clone().applyMatrix4(matrix)
    sphere.radius += windMargin
    return sphere
  })
  const visible = new Int32Array(transforms.length).fill(-1)

  function show(view?: T.Frustum) {
    let count = 0
    let changed = false
    for (let i = 0; i < bounds.length; i++) {
      if (view && !view.intersectsSphere(bounds[i])) continue
      if (visible[count] !== i) {
        visible[count] = i
        mesh.setMatrixAt(count, transforms[i])
        if (colors) mesh.setColorAt(count, colors[i])
        changed = true
      }
      count++
    }
    mesh.count = count
    if (changed) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }
  show()
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.instanceColor?.setUsage(T.DynamicDrawUsage)
  return { mesh, show, transforms }
}
