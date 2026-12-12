import {
  DataTexture,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  RedFormat,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  WebGLRenderer,
} from "three";

// The canvas compositor draws the HUD above the 3D surface. Both rendering
// paths consume the same equirectangular texture, longitude and tilt.
export function gpuGlobe(
  gl: WebGL2RenderingContext,
  texture: Uint8Array<ArrayBuffer>,
  width: number,
) {
  const renderer = new WebGLRenderer({
    canvas: gl.canvas as HTMLCanvasElement,
    context: gl,
    alpha: true,
    antialias: true,
  });
  renderer.setSize(768, 768, false);
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 8);
  camera.position.z = 3;
  const map = new DataTexture(texture, width, width / 2, RedFormat);
  map.wrapS = RepeatWrapping;
  map.magFilter = map.minFilter = LinearFilter;
  map.flipY = true;
  map.needsUpdate = true;
  const material = new ShaderMaterial({
    uniforms: { globeMap: { value: map } },
    vertexShader: `
    varying vec2 coords;
    varying vec3 surface;
    void main() {
      coords=uv;
      surface=normalMatrix*normal;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
    }`,
    fragmentShader: `
    uniform sampler2D globeMap;
    varying vec2 coords;
    varying vec3 surface;
    void main() {
      vec3 n=normalize(surface);
      float edge=clamp(1.0-n.z,0.0,1.0);
      float brightness=texture2D(globeMap,coords).r*(0.88+0.34*n.y+0.36*edge);
      brightness+=0.82*pow(edge,3.0)+0.15*pow(edge,1.3);
      gl_FragColor=vec4(max(0.0,brightness-0.65)*1.8,0.047+brightness*1.12,0.098+brightness*1.66,1.0);
    }`,
  });
  const geometry = new SphereGeometry(1, 128, 96);
  const earth = new Mesh(geometry, material);
  scene.add(earth);
  return {
    draw(angle: number, pitch: number) {
      earth.rotation.set(pitch, -angle - Math.PI / 2, 0);
      renderer.render(scene, camera);
      return renderer.domElement;
    },
    dispose() {
      geometry.dispose();
      map.dispose();
      material.dispose();
      renderer.dispose();
    },
  };
}
