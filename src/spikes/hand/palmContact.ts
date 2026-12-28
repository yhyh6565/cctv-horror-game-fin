import * as THREE from 'three'

export const FULL_PAD_INDENT = .0025

export interface ContactGlass {
  backX: number
  thickness: number
  pressure: number
  thumbPeel: number
}

// Rest-space support plane of the MHR palm heel and four long finger pads (metres).
const PAD_NORMAL = new THREE.Vector3(.04, .21, 1).normalize()
const PANE_NORMAL = new THREE.Vector3(0, 0, 1)
const WRIST_TO_PADS = .041
const THUMB_OPEN = THREE.MathUtils.degToRad(27)

export function palmAgainstGlass(scene: THREE.Object3D) {
  const thumb = scene.getObjectByName('r_thumb0')!
  const rest = thumb.quaternion.clone()
  const localAxis = new THREE.Vector3(0, 1, 0).applyQuaternion(thumb.getWorldQuaternion(new THREE.Quaternion()).invert())
  const turn = new THREE.Quaternion()
  const blend = new THREE.Quaternion()
  const rotation = new THREE.Matrix4()
  const normal = new THREE.Vector3()
  const wrist = new THREE.Vector3()

  return {
    release() { thumb.quaternion.copy(rest) },
    openThumb(glass: ContactGlass) {
      const angle = (THUMB_OPEN + THREE.MathUtils.degToRad(15) * glass.thumbPeel) * glass.pressure
      thumb.quaternion.copy(rest).multiply(turn.setFromAxisAngle(localAxis, angle))
    },
    align(matrix: THREE.Matrix4, glass: ContactGlass) {
      if (!glass.pressure) return
      wrist.setFromMatrixPosition(matrix)
      normal.copy(PAD_NORMAL).transformDirection(matrix)
      turn.setFromUnitVectors(normal, PANE_NORMAL)
      blend.identity().slerp(turn, glass.pressure)
      matrix.premultiply(rotation.makeRotationFromQuaternion(blend))
      wrist.z = THREE.MathUtils.lerp(wrist.z, -glass.thickness - WRIST_TO_PADS, glass.pressure)
      matrix.setPosition(wrist)
    },
  }
}

// Apply after skinning so the patch travels over the skin as the fingers peel away.
// Only vertices that would cross the back face flatten against it.
export function pressSkinAtGlass(material: THREE.MeshPhysicalMaterial, glass: ContactGlass) {
  const compile = material.onBeforeCompile.bind(material)
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => key + '-contact'
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer)
    shader.uniforms.contactBackX = { value: glass.backX }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float contactBackX; varying vec2 vContact;')
      .replace('#include <project_vertex>', `
        float indent = (modelMatrix * vec4(transformed, 1.0)).x - contactBackX;
        vec3 axis = vec3(modelMatrix[0].x, modelMatrix[1].x, modelMatrix[2].x);
        vContact = vec2(indent, min(indent, 0.0));
        transformed -= axis * (max(0.0, indent) / dot(axis, axis));
        #include <project_vertex>`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vContact;')
      .replace('#include <metalnessmap_fragment>', `
        #include <metalnessmap_fragment>
        float pressure = smoothstep(0.0, ${FULL_PAD_INDENT}, vContact.x) * smoothstep(-0.00015, 0.0, vContact.y);
        roughnessFactor = mix(roughnessFactor, 0.32, pressure);
        diffuseColor.rgb *= 1.0 + 0.52 * pressure;`)
      .replace('#include <clearcoat_normal_fragment_begin>', `
        normal = normalize(mix(normal, viewMatrix[0].xyz, pressure * 0.92));
        #include <clearcoat_normal_fragment_begin>`)
  }
}

export const MARKER_RADIUS = .003
export function markerRadius(joint: number) {
  return MARKER_RADIUS * (joint === 0 ? 1.6 : joint % 4 === 0 ? 1.25 : 1)
}

// Instances are translated and scaled in pane coordinates. Keep each marker's
// round upper half and press only the cap that crosses the player-side surface.
export function flattenMarkerCaps(material: THREE.MeshBasicMaterial) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
      float paneZ = instanceMatrix[3].z + instanceMatrix[2].z * transformed.z;
      transformed.z += max(0.0, -paneZ) / instanceMatrix[2].z;
      #include <project_vertex>`)
  }
}
