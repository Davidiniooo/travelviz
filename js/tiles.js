// Map tiles (OpenStreetMap by default) draped over the globe and the flat map.
// Only tiles in view are requested, a few at a time, and only once the camera has wanted them for a moment.
{
const PI = Math.PI, TAU = 2 * PI, KEEP = 260, PARALLEL = 4, SETTLE = 160, RETRY = 30000;
const wrap = x => x - TAU * Math.round(x / TAU);
const clampUnit = x => Math.min(1, Math.max(0.02, x));
const latOf = y => 2 * Math.atan(Math.exp(y)) - PI / 2;

function createTiles({ scene, shared, proj, project, anisotropy }) {
  const patch = grid => {
    const geo = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(1, 1, grid, grid);
    geo.setIndex(plane.index); geo.setAttribute('position', plane.attributes.position); geo.setAttribute('uv', plane.attributes.uv);
    geo.setAttribute('iCopy', new THREE.InstancedBufferAttribute(new Float32Array([0, 1]), 1)); geo.instanceCount = 2;
    return geo;
  };
  const coarse = patch(24), fine = patch(96);  // big tiles need a finer mesh to follow the globe's curve
  const tiles = new Map(), queue = new Map();
  let config = null, active = 0, on = false, failures = 0, onError = () => {}, missing = 0;

  const material = tex => new THREE.ShaderMaterial({
    uniforms: { ...shared, uTex: { value: tex }, uBox: { value: new THREE.Vector4() } }, side: THREE.DoubleSide, depthWrite: false,
    // The second copy fills the gap where a tile hangs over the edge of the flat map.
    vertexShader: `${proj} attribute float iCopy; uniform vec4 uBox; varying vec2 vUv; varying vec3 vP;
      void main(){ vUv=uv; float dl=uBox.x+uv.x*uBox.y-iCopy*2.0*PI*(uBox.x+uBox.y*0.5>0.0?1.0:-1.0), lat=2.0*atan(exp(uBox.z+uv.y*uBox.w))-PI*0.5;
        vP=proj(dl,lat,0.0); vec4 v=viewMatrix*vec4(vP,1.0); v.xyz*=1.0-0.0006; gl_Position=projectionMatrix*v; }`,
    fragmentShader: `uniform sampler2D uTex; uniform float uMorph; varying vec2 vUv; varying vec3 vP;
      void main(){ vec3 n=normalize(vP+vec3(0.0,0.0,1.0)); float lit=0.84+0.2*max(0.0,dot(n,normalize(vec3(-0.45,0.55,0.75)))); gl_FragColor=vec4(texture2D(uTex,vUv).rgb*mix(lit,1.0,uMorph),1.0); }`,
  });

  function load(t) {
    active++; t.state = 'loading';
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => {
      active--; failures = 0;
      const tex = new THREE.Texture(img); tex.anisotropy = anisotropy; tex.needsUpdate = true;
      t.mesh = new THREE.Mesh(t.z < 3 ? fine : coarse, material(tex)); t.mesh.frustumCulled = false; t.mesh.renderOrder = 0.1 + t.z * 0.01; t.mesh.visible = false;
      t.mesh.material.uniforms.uBox.value.set(0, TAU / 2 ** t.z, PI - TAU * (t.y + 1) / 2 ** t.z, TAU / 2 ** t.z);
      scene.add(t.mesh); t.state = 'ready';
    };
    img.onerror = () => { active--; t.state = 'failed'; t.retry = performance.now() + RETRY; if (++failures === 4) onError(); };
    img.src = config.url.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y);
  }
  function drop(k, t) { if (t.mesh) { scene.remove(t.mesh); t.mesh.material.uniforms.uTex.value.dispose(); t.mesh.material.dispose(); } tiles.delete(k); }

  const P = new THREE.Vector3(), V = new THREE.Vector3(), C = new THREE.Vector3();
  function select(cam, camera, view, fov) {
    const want = [], focal = view.h / 2 / Math.tan(fov / 2), flat = cam.morph > 0.5;
    const visit = (z, x, y) => {
      const n = 2 ** z, w = TAU / n, l0 = -PI + x * w, y1 = PI - y * w;
      let near = Infinity, facing = z < 2, x0 = 9, x1 = -9, v0 = 9, v1 = -9, behind = 0, slant = 0;
      let holds = false;  // the tile under the camera's focus
      const dl = wrap(l0 + w / 2 - cam.lon), my = Math.log(Math.tan(PI / 4 + cam.lat / 2));
      if (Math.abs(dl) <= w / 2 && my <= y1 && my >= y1 - w) { near = cam.d; facing = holds = true; slant = Math.cos(cam.tilt); }
      const m = z < 4 ? 4 : 2;
      for (let i = 0; i <= m; i++) for (let j = 0; j <= m; j++) {
        const lon = l0 + w * i / m, lat = latOf(y1 - w * j / m);
        project(lon, lat, 0, P); const far = V.subVectors(camera.position, P).length(); near = Math.min(near, far);
        const up = project(lon, lat, 0.01, C).sub(P).dot(V) / (far * 0.01); slant = Math.max(slant, up); if (flat || up > 0) facing = true;
        P.applyMatrix4(camera.matrixWorldInverse);
        if (P.z > -camera.near) { behind++; continue; }
        P.applyMatrix4(camera.projectionMatrix); x0 = Math.min(x0, P.x); x1 = Math.max(x1, P.x); v0 = Math.min(v0, P.y); v1 = Math.max(v1, P.y);
      }
      const edge = Math.abs(dl) + w / 2 > PI;  // spans the far meridian, so its corners don't bound it
      if (!facing || (z > 1 && !holds && behind === (m + 1) ** 2) || (z > 1 && !behind && !edge && (x0 > 1 || x1 < -1 || v0 > 1 || v1 < -1))) return;
      const size = w * (flat ? Math.cos(cam.lat) : Math.cos(latOf(y1 >= 0 && y1 - w <= 0 ? 0 : Math.min(Math.abs(y1), Math.abs(y1 - w))))) / near * focal * Math.sqrt(clampUnit(slant));  // tiles seen at a slant need less detail
      if (size > 380 && z < config.maxZoom) { for (const i of [0, 1]) for (const j of [0, 1]) visit(z + 1, 2 * x + i, 2 * y + j); }
      else want.push({ z, x, y, key: `${z}/${x}/${y}`, near });
    };
    visit(0, 0, 0);
    return want.sort((a, b) => a.near - b.near);
  }

  // Shows the best tiles available for this view. Returns true while more are on their way.
  function update(cam, camera, view, fov) {
    if (!on || !config) return false;
    const now = performance.now(), want = select(cam, camera, view, fov), shown = new Set(), wanted = new Set(want.map(t => t.key));
    let waiting = false; missing = 0;
    for (const t of want) {
      let z = t.z, x = t.x, y = t.y;
      const own = tiles.get(t.key);
      if (own?.state !== 'ready' && !(own?.state === 'failed' && own.retry > now)) {
        waiting = true; missing++;
        if (!queue.has(t.key)) queue.set(t.key, now);
        if (own?.state !== 'loading' && active < PARALLEL && now - queue.get(t.key) >= SETTLE) { const fresh = { z, x, y }; tiles.set(t.key, fresh); load(fresh); }
      }
      for (; z >= 0; z--, x >>= 1, y >>= 1) if (tiles.get(`${z}/${x}/${y}`)?.state === 'ready') { shown.add(`${z}/${x}/${y}`); break; }
    }
    for (const k of queue.keys()) if (!wanted.has(k)) queue.delete(k);
    for (const [k, t] of tiles) {
      if (!t.mesh) continue;
      t.mesh.visible = shown.has(k);
      if (t.mesh.visible) { t.used = now; const w = TAU / 2 ** t.z; t.mesh.material.uniforms.uBox.value.x = wrap(-PI + (t.x + 0.5) * w - cam.lon) - w / 2; }
    }
    if (tiles.size > KEEP) for (const [k, t] of [...tiles].filter(([k, t]) => t.state !== 'loading' && !shown.has(k)).sort((a, b) => (a[1].used || 0) - (b[1].used || 0)).slice(0, tiles.size - KEEP)) drop(k, t);
    return waiting;
  }
  return {
    update, counts: () => ({ missing, ready: [...tiles.values()].filter(t => t.mesh).length, shown: [...tiles.values()].filter(t => t.mesh?.visible).length, active }),
    setOn(v, cfg, fail) { on = v; if (cfg) config = cfg; if (fail) onError = fail; failures = 0; queue.clear(); if (!v) for (const t of tiles.values()) if (t.mesh) t.mesh.visible = false; },
  };
}
window.createTiles = createTiles;
}
