// WebGL renderer. Everything is projected relative to the camera focus: the focus point sits at the
// origin, east = +x, north = +y, up = +z, one unit = one Earth radius. The same formula runs in the
// shaders and in project() below, and uMorph blends it from globe (0) to Mercator map (1).
{
const { DEG, distance } = window.Places;
const PI = Math.PI, TAU = 2 * PI, FOV = 35, LAT_MAX = 84 * DEG;
const COLORS = { bg: '#07384a', deep: '#0c5f7c', shallow: '#2c9fb5', land: ['#f6f3ea', '#efeadc', '#fbf9f2', '#e9e4d3'], visited: '#ffcf4a', border: '#b9ad8c', coast: '#ffffff', route: '#ff4a36', ahead: '#ffffff', ink: '#06303f' };
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return new THREE.Vector3((n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };
const wrap = x => x - TAU * Math.round(x / TAU);
const merc = lat => Math.log(Math.tan(PI / 4 + lat / 2));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

const PROJ = `
#define PI 3.14159265359
uniform vec2 uFocus; uniform float uMorph;
float wrapPi(float x){ return x - 2.0*PI*floor(x/(2.0*PI)+0.5); }
float merc(float a){ return log(tan(PI/4.0+a/2.0)); }
vec3 proj(float dl, float lat, float alt){
  float s0=sin(uFocus.y), c0=cos(uFocus.y), s=sin(lat), c=cos(lat), r=1.0+alt;
  vec3 g=vec3(r*c*sin(dl), r*(c0*s-s0*c*cos(dl)), r*(s0*s+c0*c*cos(dl))-1.0);
  vec3 f=vec3(dl*c0, (merc(clamp(lat,-${LAT_MAX.toFixed(5)},${LAT_MAX.toFixed(5)}))-merc(uFocus.y))*c0, alt);
  return mix(g,f,uMorph);
}`;

function decodeWorld(topo) {
  const { scale: [sx, sy], translate: [tx, ty] } = topo.transform;
  const arcs = topo.arcs.map(arc => { let x = 0, y = 0; return arc.map(d => [(x += d[0]) * sx + tx, (y += d[1]) * sy + ty]); });
  const uses = new Uint8Array(arcs.length);
  const ring = ids => {
    const pts = [];
    for (const id of ids) {
      const i = id < 0 ? ~id : id; uses[i]++;
      const a = id < 0 ? arcs[i].slice().reverse() : arcs[i];
      for (let k = pts.length ? 1 : 0; k < a.length; k++) pts.push(a[k]);
    }
    // Rings that cross the date line continue past ±180 instead of jumping (Antarctica's polar edge stays as is).
    let shift = 0;
    return pts.map((p, k) => {
      const dx = k ? p[0] - pts[k - 1][0] : 0;
      if (Math.abs(dx) > 180 && p[1] > -89) shift -= 360 * Math.sign(dx);
      return [p[0] + shift, p[1]];
    });
  };
  const countries = topo.objects.countries.geometries.map(g => ({
    name: g.properties.name,
    polys: (g.type === 'Polygon' ? [g.arcs] : g.arcs || []).map(p => p.map(ring)),
  }));
  return { arcs, uses, countries };
}

function createScene(canvas) {
  THREE.ColorManagement.enabled = false;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setClearColor(COLORS.bg, 1);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 20);
  const shared = { uFocus: { value: new THREE.Vector2() }, uMorph: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uPx: { value: 1 } };
  const world = decodeWorld(window.WORLD);
  const clear = new THREE.Color(COLORS.bg), bg = new THREE.Color(COLORS.bg), sea = new THREE.Color(COLORS.deep);

  // ---- Land: triangulated in lon/lat, drawn into two textures (whole world + sharp window at the focus)
  const visited = new Uint8Array(256 * 4), visitedTex = new THREE.DataTexture(visited, 256, 1);
  visitedTex.needsUpdate = true;
  const landScene = new THREE.Scene(), landCam = new THREE.Camera();
  const landU = { uCenter: { value: new THREE.Vector2() }, uHalf: { value: new THREE.Vector2(180, 90) }, uVisited: { value: visitedTex }, uSun: { value: rgb(COLORS.visited) }, uTint: { value: 0 } };
  let landMesh;
  {
    const pos = [], idx = [];
    world.countries.forEach((c, ci) => {
      for (const poly of c.polys) {
        const rings = poly.map(r => r.slice(0, -1).map(p => new THREE.Vector2(p[0], p[1])));
        const base = pos.length / 3;
        for (const r of rings) for (const p of r) pos.push(p.x, p.y, ci);
        for (const f of THREE.ShapeUtils.triangulateShape(rings[0], rings.slice(1))) idx.push(base + f[0], base + f[1], base + f[2]);
      }
    });
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('iOff', new THREE.InstancedBufferAttribute(new Float32Array([0, -360, 360]), 1));
    geo.setIndex(idx); geo.instanceCount = 3;
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { ...landU, uLand: { value: COLORS.land.map(rgb) } }, side: THREE.DoubleSide, depthTest: false, transparent: true,
      vertexShader: `attribute float iOff; uniform vec2 uCenter,uHalf; uniform sampler2D uVisited; uniform vec3 uLand[4]; uniform vec3 uSun; uniform float uTint; varying vec4 vC;
        void main(){ int k=int(mod(position.z*7.0,4.0)+0.5); float v=texture2D(uVisited,vec2((position.z+0.5)/256.0,0.5)).r;
          vC=mix(vec4(k==0?uLand[0]:k==1?uLand[1]:k==2?uLand[2]:uLand[3],1.0),vec4(uSun,v*uTint),step(0.01,uTint)); if(uTint<0.01) vC.rgb=mix(vC.rgb,uSun,v);
          gl_Position=vec4((position.x+iOff-uCenter.x)/uHalf.x,(position.y-uCenter.y)/uHalf.y,0.0,1.0); }`,
      fragmentShader: `varying vec4 vC; void main(){ gl_FragColor=vC; }`,
    }));
    mesh.frustumCulled = false; mesh.renderOrder = 2; landScene.add(mesh); landMesh = mesh;
  }
  const target = (w, h, mips, samples = 4) => new THREE.WebGLRenderTarget(w, h, { samples, depthBuffer: false, generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, wrapS: mips ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, anisotropy: mips ? 4 : 1 });
  const baseRT = target(2048, 1024, true), nearRT = target(1024, 1024, false), nearSoft = target(1024, 1024, false, 0);  // the second is for the relief picture, which needs no edge smoothing
  const drawLand = (rt, lon, lat, hx, hy) => {
    landU.uCenter.value.set(lon, lat); landU.uHalf.value.set(hx, hy);
    // copies one turn to the left and right only matter near the date line
    for (const m of landScene.children) m.geometry.instanceCount = Math.abs(lon) + hx > 180 ? 3 : 1;
    renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(landScene, landCam);
    renderer.setRenderTarget(null); renderer.setClearColor(clear, 1);
  };

  // ---- Earth surface
  let surface;
  const surfU = { ...shared, uBase: { value: baseRT.texture }, uNear: { value: nearRT.texture }, uHalfW: { value: new THREE.Vector2(1, 1) }, uD: { value: 1 }, uDeep: { value: rgb(COLORS.deep) }, uShallow: { value: rgb(COLORS.shallow) } };
  {
    const geo = new THREE.PlaneGeometry(TAU, PI, 360, 180);
    {  // order the strips outwards from the focus, so the unseen far side can be left out
      const old = geo.index.array, idx = new old.constructor(old.length); let n = 0;
      for (let k = 0; k < 180; k++) for (const col of [180 + k, 179 - k]) for (let row = 0; row < 180; row++) { const at = (row * 360 + col) * 6; for (let q = 0; q < 6; q++) idx[n++] = old[at + q]; }
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: surfU, side: THREE.DoubleSide,
      vertexShader: `${PROJ} varying vec2 vL; varying vec3 vP; void main(){ vL=position.xy; vP=proj(position.x,position.y,0.0); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.0); }`,
      fragmentShader: `uniform vec2 uFocus,uHalfW; uniform float uMorph,uD; uniform sampler2D uBase,uNear; uniform vec3 uDeep,uShallow; varying vec2 vL; varying vec3 vP;
        const float PI=3.14159265359;
        vec4 land(vec2 l, vec4 far){ vec2 q=vec2(l.x,l.y-uFocus.y)/uHalfW; float e=max(abs(q.x),abs(q.y)); return mix(texture2D(uNear,q*0.5+0.5),far,smoothstep(0.85,0.98,e)); }
        float grid(vec2 l,float s){ vec2 g=l/s, w=fwidth(g)*0.7; vec2 a=abs(fract(g-0.5)-0.5); vec2 k=1.0-smoothstep(w*0.6,w*1.6,a); return max(k.x*step(abs(l.y),1.45),k.y); }
        void main(){
          vec2 uv=vec2((uFocus.x+vL.x)/(2.0*PI)+0.5, vL.y/PI+0.5);
          vec4 t=land(vL,texture2D(uBase,uv));
          vec2 o=vec2(-0.0032/max(0.2,cos(vL.y)),0.0032)*uD; vec2 uo=vec2(o.x/(2.0*PI),o.y/PI);
          float sh=land(vL+o,texture2D(uBase,uv+uo)).a;
          float shelf=smoothstep(0.0,0.9,textureLod(uBase,uv,5.0).a);
          vec3 sea=mix(uDeep,uShallow,shelf*0.75);
          sea=mix(sea,vec3(1.0),0.10*grid(vec2(uFocus.x+vL.x,vL.y),PI/12.0));
          sea*=1.0-0.30*sh;
          vec3 c=t.rgb+sea*(1.0-t.a);
          vec3 n=normalize(vP+vec3(0.0,0.0,1.0));
          float lit=0.80+0.26*max(0.0,dot(n,normalize(vec3(-0.45,0.55,0.75))));
          c*=mix(lit,1.0,uMorph);
          gl_FragColor=vec4(c,1.0); }`,
    }));
    mesh.frustumCulled = false; mesh.renderOrder = 0; scene.add(mesh); surface = mesh;
  }

  // ---- Atmosphere: glow by how closely the view ray passes the globe
  {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1.5, 48, 32), new THREE.ShaderMaterial({
      uniforms: { ...shared, uGlow: { value: rgb('#7fd8e6') } }, side: THREE.BackSide, transparent: true, depthWrite: false,
      vertexShader: `varying vec3 vW; void main(){ vW=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }`,
      fragmentShader: `uniform vec3 uGlow; uniform float uMorph; varying vec3 vW; void main(){ vec3 d=normalize(vW-cameraPosition); float b=length(cross(d,vec3(0.0,0.0,-1.0)-cameraPosition)); gl_FragColor=vec4(uGlow,0.6*exp(-max(0.0,b-1.0)*16.0)*pow(1.0-uMorph,3.0)); }`,
    }));
    mesh.position.z = -1; mesh.frustumCulled = false; mesh.renderOrder = 1; scene.add(mesh);
  }

  // ---- Screen-space lines, one instanced capsule per segment
  const corner = new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3);
  function lineGeometry(segs) {  // each: [lonA,latA,altA,tA, lonB,latB,altB,tB, dashes] in radians
    const geo = new THREE.InstancedBufferGeometry(), buf = new THREE.InstancedInterleavedBuffer(new Float32Array(segs), 9);
    geo.setAttribute('position', corner); geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.setAttribute('iA', new THREE.InterleavedBufferAttribute(buf, 4, 0));
    geo.setAttribute('iB', new THREE.InterleavedBufferAttribute(buf, 4, 4));
    geo.setAttribute('iN', new THREE.InterleavedBufferAttribute(buf, 1, 8));
    geo.instanceCount = segs.length / 9;
    return geo;
  }
  function lineMesh(order, o) {  // part: 1 = only travelled, -1 = only still ahead, 0 = all
    const mesh = new THREE.Mesh(lineGeometry([]), new THREE.ShaderMaterial({
      uniforms: { ...shared, uColor: { value: rgb(o.color) }, uAlpha: { value: o.alpha ?? 1 }, uWidth: { value: o.width }, uPart: { value: o.part || 0 }, uHead: { value: 0 }, uDash: { value: o.dash ? 1 : 0 }, uD: surfU.uD, uGround: { value: o.ground ? 0 : 1 } },
      transparent: true, depthWrite: false,
      vertexShader: `${PROJ}
        attribute vec4 iA,iB; attribute float iN; uniform vec2 uRes; uniform float uWidth,uPx,uGround,uD,uDash; varying vec2 vQ; varying float vLen,vT,vN,vHw;
        void main(){
          float la=wrapPi(iA.x-uFocus.x), lb=la+wrapPi(iB.x-iA.x);
          vec4 a=viewMatrix*vec4(proj(la,iA.y,iA.z*uGround),1.0), b=viewMatrix*vec4(proj(lb,iB.y,iB.z*uGround),1.0);
          float ta=iA.w, tb=iB.w, nz=-uD*0.03;
          if(a.z>nz&&b.z>nz){ gl_Position=vec4(2.0,2.0,2.0,1.0); return; }
          if(a.z>nz){ float k=(nz-b.z)/(a.z-b.z); a=mix(b,a,k); ta=mix(tb,ta,k); } else if(b.z>nz){ float k=(nz-a.z)/(b.z-a.z); b=mix(a,b,k); tb=mix(ta,tb,k); }
          float hw=uWidth*uPx*0.5, bias=1.0-0.0012-hw/uRes.y*2.2; a.xyz*=bias; b.xyz*=bias;
          vec4 pa=projectionMatrix*a, pb=projectionMatrix*b;
          vec2 sa=pa.xy/pa.w*uRes*0.5, sb=pb.xy/pb.w*uRes*0.5, d=sb-sa; float len=length(d); d=len>1e-4?d/len:vec2(1.0,0.0);
          float e=hw+1.0; vec2 q=vec2(position.x<0.5?-e:len+e, position.y*e), s=sa+d*q.x+vec2(-d.y,d.x)*q.y;
          vQ=q; vLen=len; vHw=hw; vT=mix(ta,tb,clamp(q.x/max(len,1e-4),0.0,1.0)); vN=max(1.0,exp2(floor(log2(iN/uD)+0.5)));
          gl_Position=vec4(s/uRes*2.0, position.x<0.5?pa.z/pa.w:pb.z/pb.w, 1.0); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uAlpha,uPart,uHead,uDash; varying vec2 vQ; varying float vLen,vT,vN,vHw;
        void main(){ if(uPart*(vT-uHead)>0.0) discard; if(uDash>0.5&&fract(vT*vN)>0.5) discard;
          float r=length(vec2(max(max(-vQ.x,vQ.x-vLen),0.0),vQ.y)); float a=uAlpha*clamp(vHw+0.5-r,0.0,1.0)*min(1.0,vHw*2.0); if(a<0.01) discard; gl_FragColor=vec4(uColor,a); }`,
    }));
    mesh.frustumCulled = false; mesh.renderOrder = order; scene.add(mesh);
    mesh.setSegments = s => { mesh.geometry.dispose(); mesh.geometry = lineGeometry(s); };
    return mesh;
  }
  const drawn = [];  // outlines that belong to the drawn map style
  {
    const coast = [], border = [];
    world.arcs.forEach((arc, i) => {
      const out = world.uses[i] > 1 ? border : coast;
      for (let k = 1; k < arc.length; k++) {
        const [x0, y0] = arc[k - 1], y1 = arc[k][1]; let x1 = arc[k][0];
        if ((Math.abs(x0) > 179.98 && Math.abs(x1) > 179.98) || (y0 < -89.9 && y1 < -89.9)) continue;
        x1 -= 360 * Math.round((x1 - x0) / 360);
        const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)));  // keep long borders on the surface
        for (let j = 0; j < n; j++) out.push((x0 + (x1 - x0) * j / n) * DEG, (y0 + (y1 - y0) * j / n) * DEG, 0, 0, (x0 + (x1 - x0) * (j + 1) / n) * DEG, (y0 + (y1 - y0) * (j + 1) / n) * DEG, 0, 0, 1);
      }
    });
    drawn.push(lineMesh(2, { color: COLORS.border, width: 0.8, alpha: 0.75 }), lineMesh(2, { color: COLORS.coast, width: 1.1, alpha: 0.9 }));
    drawn[0].setSegments(border); drawn[1].setSegments(coast);
  }
  const shadow = lineMesh(3, { color: COLORS.ink, width: 3, alpha: 0.28, part: 1, ground: true });
  const ahead = lineMesh(4, { color: COLORS.ink, width: 2, alpha: 0.6, part: -1, dash: true });
  const doneEdge = lineMesh(5, { color: '#ffffff', width: 6, part: 1 }), done = lineMesh(6, { color: COLORS.route, width: 3.6, part: 1 });
  const dotRing = lineMesh(7, { color: COLORS.ink, width: 13 }), dotFill = lineMesh(8, { color: '#ffffff', width: 9 }), dotDone = lineMesh(9, { color: COLORS.route, width: 9, part: 1 });
  const moving = [shadow, ahead, doneEdge, done, dotRing, dotFill, dotDone];
  for (const m of moving) m.layers.set(1);
  const headed = [shadow, ahead, doneEdge, done, dotDone];

  // ---- Extras for the richer styles: pictures and shapes in the land textures, line work on top
  const uFine = { value: 1 };
  const flat = (geo, order, o) => {  // geo positions in degrees
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', geo.position); if (geo.index) g.setIndex(geo.index);
    g.setAttribute('iOff', new THREE.InstancedBufferAttribute(new Float32Array([0, -360, 360]), 1)); g.instanceCount = 3;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uCenter: landU.uCenter, uHalf: landU.uHalf, uTex: { value: o.tex }, uFine, uSize: { value: new THREE.Vector2(o.tex.image.width, o.tex.image.height) }, uBox: { value: o.box || new THREE.Vector4(0, 0, 1, 1) } }, side: THREE.DoubleSide, depthTest: false, transparent: true,
      vertexShader: `attribute float iOff; uniform vec2 uCenter,uHalf; uniform vec4 uBox; varying vec2 vUv; void main(){ vUv=(position.xy-uBox.xy)/uBox.zw; gl_Position=vec4((position.x+iOff-uCenter.x)/uHalf.x,(position.y-uCenter.y)/uHalf.y,0.0,1.0); }`,
// Catmull-Rom filtering plus light sharpening where the picture is magnified: clearly crisper than the GPU's own smoothing
      fragmentShader: `uniform sampler2D uTex; uniform vec2 uSize; uniform float uFine; varying vec2 vUv;
        vec3 cubic(vec2 uv){ vec2 p=uv*uSize, c=floor(p-0.5)+0.5, f=p-c;
          vec2 w0=f*(-0.5+f*(1.0-0.5*f)), w1=1.0+f*f*(-2.5+1.5*f), w2=f*(0.5+f*(2.0-1.5*f)), w3=f*f*(-0.5+0.5*f), w=w1+w2;
          vec2 a=(c-1.0)/uSize, b=(c+w2/w)/uSize, d=(c+2.0)/uSize;
          #define T(x,y) textureLod(uTex,vec2(x,y),0.0).rgb
          return (T(a.x,a.y)*w0.x+T(b.x,a.y)*w.x+T(d.x,a.y)*w3.x)*w0.y+(T(a.x,b.y)*w0.x+T(b.x,b.y)*w.x+T(d.x,b.y)*w3.x)*w.y+(T(a.x,d.y)*w0.x+T(b.x,d.y)*w.x+T(d.x,d.y)*w3.x)*w3.y; }
        void main(){ vec2 g=fwidth(vUv*uSize); vec3 c=uFine>0.5&&max(g.x,g.y)<0.9?cubic(vUv):texture2D(uTex,vUv).rgb;
          c+=0.55*(c-textureLod(uTex,vUv,2.0).rgb)*(1.0-smoothstep(0.5,1.2,max(g.x,g.y))); gl_FragColor=vec4(clamp(c,0.0,1.0),1.0); }`,
    }));
    m.frustumCulled = false; m.renderOrder = order; landScene.add(m); return m;
  };
  const pictureQuad = (img, x, y, w, h, order) => {
    const tex = new THREE.Texture(img); tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
    return flat({ position: new THREE.Float32BufferAttribute([x, y, 0, x + w, y, 0, x + w, y + h, 0, x, y + h, 0], 3), index: [0, 1, 2, 0, 2, 3] }, order, { tex, box: new THREE.Vector4(x, y, w, h) });
  };
  // Line work in 15° cells, so only the part of the world in view is drawn
  function lineLayer(order, lines) {
    const cells = new Map(), base = lineMesh(order, { color: '#000000', width: 1 }); scene.remove(base);
    for (const l of lines) for (let k = 1; k < l.length; k++) {
      const [x0, y0] = l[k - 1], [x1, y1] = l[k], n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 0.01)), key = Math.floor((x0 + 180) / 15) + ',' + Math.floor((y0 + 90) / 15);
      if (!cells.has(key)) cells.set(key, []);
      const out = cells.get(key); for (let j = 0; j < n; j++) out.push((x0 + (x1 - x0) * j / n) * DEG, (y0 + (y1 - y0) * j / n) * DEG, 0, 0, (x0 + (x1 - x0) * (j + 1) / n) * DEG, (y0 + (y1 - y0) * (j + 1) / n) * DEG, 0, 0, 1);
    }
    const list = [...cells].map(([key, segs]) => { const [i, j] = key.split(',').map(Number), m = new THREE.Mesh(lineGeometry(segs), base.material); m.frustumCulled = false; m.renderOrder = order; m.visible = false; scene.add(m); return { m, lon: i * 15 - 172.5, lat: j * 15 - 82.5 }; });
    const u = base.material.uniforms;
    return {
      look([color, width, alpha]) { u.uColor.value = rgb(color); u.uWidth.value = width; this.alpha = alpha; },
      show(cam, far) {  // fades in below the given camera distance
        const a = far ? clamp((far - cam.d) / (far * 0.25), 0, 1) : 0; u.uAlpha.value = a * this.alpha * (cam.d > 1 ? Math.max(0.45, 1 / cam.d) : 1);
        const reach = Math.min(PI, cam.d * 2.2) / DEG + 12, here = { lon: cam.lon / DEG, lat: cam.lat / DEG };
        for (const c of list) c.m.visible = a > 0 && distance(here, c) / DEG < reach;
      },
    };
  }
  let style = null, extras = null; const pictures = {};
  async function setStyle(s) {  // resolves once the style is on screen; throws when its data can't be loaded
    if (s?.lines && !extras) {
      const raw = await loadLines();
      extras = { roads: raw.roads.map((l, i) => lineLayer(2.6 - i * 0.1, l)), rivers: raw.rivers.map(l => lineLayer(2.2, l)), border: lineLayer(2.3, raw.borders[0]) };
    }
    if (s?.picture && !pictures[s.picture]) pictures[s.picture] = { world: pictureQuad(await loadPicture(`data/${s.picture}/world.jpg`), -180, -90, 360, 180, 0), parts: new Map() };
    style = s;
    for (const [k, p] of Object.entries(pictures)) { p.world.visible = k === s?.picture; for (const q of p.parts.values()) if (q.quad) q.quad.visible = false; }
    if (extras && s?.lines) { extras.roads.forEach((r, i) => r.look(s.roads[i])); extras.rivers.forEach(r => r.look(s.rivers)); extras.border.look(s.border); }
    landMesh.material.uniforms.uLand.value = (s?.land || COLORS.land).map(rgb); landU.uSun.value = rgb(s?.visited || COLORS.visited); landU.uTint.value = s?.picture ? 0.42 : 0;
    surfU.uDeep.value = rgb(s?.deep || COLORS.deep); surfU.uShallow.value = rgb(s?.shallow || COLORS.shallow);
    sea.set(s?.sea || COLORS.deep); landDirty = true;
    for (const m of drawn) m.visible = !s?.picture;
  }
  // Sharper pieces of the picture around the focus, loaded when the camera is close enough to need them
  function pictureParts(cam, hx, hy) {
    const p = style?.picture && pictures[style.picture]; if (!p) return false;
    const now = performance.now(); let waiting = false;
    for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) {
      const lon = i * 45 - 157.5, lat = 67.5 - j * 45, key = `${i}-${j}`, near = cam.d < 0.9 && Math.abs(wrap(lon * DEG - cam.lon)) < hx + 22.5 * DEG && Math.abs(lat * DEG - cam.lat) < hy + 22.5 * DEG;
      let q = p.parts.get(key);
      if (near && !q) {
        p.parts.set(key, q = {});
        loadPicture(`data/${style.picture}/${key}.jpg`).then(img => { q.quad = pictureQuad(img, lon - 22.5, lat - 22.5, 45, 45, 1); version++; }, () => { q.failed = true; });
      }
      if (near && !q.quad && !q.failed) waiting = true;
      if (q?.quad) { q.quad.visible = near; if (near) q.used = now; }
    }
    const idle = [...p.parts].filter(([, q]) => q.quad && !q.quad.visible).sort((a, b) => a[1].used - b[1].used);
    for (const [k, q] of idle.slice(0, Math.max(0, p.parts.size - 9))) { landScene.remove(q.quad); q.quad.material.uniforms.uTex.value.dispose(); q.quad.geometry.dispose(); p.parts.delete(k); }
    return waiting;
  }

  // ---- Vehicles: x forward, y left, z up, about 2 units long
  scene.add(new THREE.AmbientLight(0xffffff, 1.9));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-0.5, 0.4, 1); scene.add(sun);
  for (const l of scene.children) if (l.isLight) l.layers.enable(1);
  const vehicles = buildVehicles(); for (const v of Object.values(vehicles)) { v.visible = false; v.traverse(o => o.layers.set(1)); scene.add(v); }

  // ---- Shared projection on the CPU
  function project(lon, lat, alt, out) {
    const f = shared.uFocus.value, m = shared.uMorph.value, dl = wrap(lon - f.x), s0 = Math.sin(f.y), c0 = Math.cos(f.y), s = Math.sin(lat), c = Math.cos(lat), r = 1 + alt;
    const my = (merc(clamp(lat, -LAT_MAX, LAT_MAX)) - merc(f.y)) * c0;
    const gx = r * c * Math.sin(dl), gy = r * (c0 * s - s0 * c * Math.cos(dl)), gz = r * (s0 * s + c0 * c * Math.cos(dl)) - 1;
    return out.set(gx + (dl * c0 - gx) * m, gy + (my - gy) * m, gz + (alt - gz) * m);
  }

  const view = { w: 1, h: 1 }; let quality = 1, version = 0;
  function resize() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, px = Math.min(window.devicePixelRatio || 1, 2) * quality;
    if (view.w === w && view.h === h && view.px === px) return false;
    Object.assign(view, { w, h, px });
    renderer.setPixelRatio(px); renderer.setSize(w, h, false);
    camera.aspect = w / h; shared.uRes.value.set(w * px, h * px); shared.uPx.value = px;
    return true;
  }

  const setQuality = q => { quality = q; };  // share of the full resolution, for moving pictures on slow machines
  function setRoute(samples, stops) {  // samples: per leg [[lon,lat,alt], …] in radians; stops: {lon,lat,t}
    const air = [], all = [];
    samples.forEach((pts, li) => {
      const n = pts.length - 1, D = segLen(pts[0], pts[n]);
      for (let k = 0; k < n; k++) {
        const s = [...pts[k], li + k / n, ...pts[k + 1], li + (k + 1) / n, D * 28];
        all.push(...s); if (pts[n >> 1][2] > 0) air.push(...s);
      }
    });
    shadow.setSegments(air); for (const m of [ahead, doneEdge, done]) m.setSegments(all);
    const dots = stops.flatMap(s => [s.lon, s.lat, 0, s.t, s.lon, s.lat, 0, s.t, 1]);
    for (const m of [dotRing, dotFill, dotDone]) m.setSegments(dots);
  }
  const segLen = (a, b) => distance({ lon: a[0] / DEG, lat: a[1] / DEG }, { lon: b[0] / DEG, lat: b[1] / DEG });

  // ---- Countries
  const inRing = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  function countryAt(lon, lat) {
    let i = world.countries.findIndex(c => c.polys.some(p => [-360, 0, 360].some(o => p.reduce((v, r) => v !== inRing(r, lon + o, lat), false))));
    if (i >= 0) return i;
    let best = 0.6;  // coastal towns can sit just off the simplified shoreline
    world.countries.forEach((c, k) => { for (const p of c.polys) for (const q of p[0]) { const d = Math.hypot((q[0] - lon) * Math.cos(lat * DEG), q[1] - lat); if (d < best) { best = d; i = k; } } });
    return i;
  }
  const level = new Float32Array(256); let wanted = new Set(), landDirty = true;
  const setVisited = set => { wanted = set; };
  function fadeCountries(dt) {
    let moving = false;
    for (let i = 0; i < 256; i++) {
      const goal = wanted.has(i) ? 1 : 0;
      if (level[i] === goal) continue;
      level[i] = goal ? Math.min(1, level[i] + dt * 1.8) : Math.max(0, level[i] - dt * 3);
      visited[i * 4] = level[i] * 255; moving = true;
    }
    if (moving) { visitedTex.needsUpdate = true; landDirty = true; }
    return moving;
  }

  // cam: {lon,lat (radians), d, tilt, bearing, morph, lift}; vehicle: {mode, at, next (lon,lat,alt), size} | null
  const P = new THREE.Vector3(), Q = new THREE.Vector3(), U = new THREE.Vector3(), L = new THREE.Vector3(), M = new THREE.Matrix4();
  function render(cam, head, vehicle) {
    shared.uFocus.value.set(cam.lon, cam.lat); shared.uMorph.value = cam.morph; surfU.uD.value = cam.d;
    for (const m of headed) m.material.uniforms.uHead.value = head;
    const st = Math.sin(cam.tilt), sb = Math.sin(cam.bearing), cb = Math.cos(cam.bearing);
    camera.position.set(-sb * st * cam.d, -cb * st * cam.d, Math.cos(cam.tilt) * cam.d + cam.lift);
    camera.up.set(sb, cb, 0); camera.near = cam.d * 0.03; camera.far = cam.d + 9;
    camera.lookAt(0, 0, cam.lift); camera.setViewOffset(view.w, view.h, cam.ox, cam.oy, view.w, view.h); camera.updateProjectionMatrix(); camera.updateMatrixWorld();

    for (const v of Object.values(vehicles)) v.visible = false;
    if (vehicle && vehicle.size > 0.01) {
      const v = vehicles[vehicle.mode], a = vehicle.at, b = vehicle.next;
      project(...a, P); project(...b, Q).sub(P).normalize();
      project(a[0], a[1], a[2] + 0.01, U).sub(P).normalize();
      const s = camera.position.distanceTo(P) * (vehicle.mode === 'train' ? 0.044 : 0.034) * vehicle.size * Math.min(1.25, Math.max(0.8, 700 / view.h));
      P.addScaledVector(U, s * 0.12).lerp(camera.position, 0.012); L.crossVectors(U, Q).normalize(); U.crossVectors(Q, L);
      if (vehicle.mode !== 'plane' && cam.morph > 0) {  // seen from straight above, lean back a little so the side shows
        const lean = 0.75 * cam.morph, side = L.y < 0 || (L.y === 0 && L.x > 0) ? 1 : -1;
        P.addScaledVector(U, s * 0.2); U.multiplyScalar(Math.cos(lean)).addScaledVector(L, -side * Math.sin(lean)); L.crossVectors(U, Q).normalize();
      }
      v.matrixAutoUpdate = false; v.matrix.copy(M.makeBasis(Q, L, U)).scale(new THREE.Vector3(s, s, s)).setPosition(P); v.visible = true;
    }
    // While the camera rests, the map itself is drawn once and kept; only route and vehicle are redrawn on top.
    if (landDirty) version++;
    const now = [cam.lon, cam.lat, cam.d, cam.tilt, cam.bearing, cam.morph, cam.lift, cam.ox, cam.oy, view.w, view.h, view.px, version].join();
    const resting = now === lastView; lastView = now;
    if (resting && now === keptView) { overlay(); return false; }
    renderer.setClearColor(clear.copy(bg).lerp(sea, cam.morph), 1);
    let waiting = false;
    const picture = style?.picture && pictures[style.picture]; if (picture) for (const q of picture.parts.values()) if (q.quad) q.quad.visible = false;
    if (landDirty) { drawLand(baseRT, 0, 0, 180, 90); landDirty = false; }
    // The sharp window only spans what the camera sees, which reaches further the more it tilts
    const r = Math.min(1.25, cam.d * (0.6 + 1.7 * st * st) * Math.max(1, view.w / view.h / 1.4)), hx = Math.min(PI, r / Math.max(0.25, Math.cos(cam.lat)));
    if (pictureParts(cam, hx, r)) waiting = true;
    if (extras) {
      const on = style?.lines;
      extras.roads.forEach((l, i) => l.show(cam, on ? [1.3, 0.5, 0.2][i] : 0)); extras.rivers.forEach((l, i) => l.show(cam, on ? [2.4, 0.6][i] : 0)); extras.border.show(cam, on ? 9 : 0);
    }
    // How far east and west of the focus the camera can see
    let span = PI; const c0 = Math.cos(cam.lat);
    if (cam.morph === 1 && cam.tilt < 0.02) span = cam.d * Math.tan(FOV * DEG / 2) * Math.hypot(view.w, view.h) / view.h / c0 * 1.3;
    else if (cam.morph === 0) { const cap = Math.acos(1 / (1 + cam.d)) + cam.d * st; if (Math.abs(cam.lat) + cap < 1.45) span = Math.asin(Math.min(1, Math.sin(cap) / c0)) * 1.05; }
    surface.geometry.setDrawRange(0, Math.min(180, Math.ceil(span / DEG) + 2) * 2 * 180 * 6);
    // As many texels as the screen can show: fewer while moving, all of them at rest
    const settling = resting || waiting, near = style?.picture ? nearSoft : nearRT, wantPx = view.h * view.px * r / (cam.d * Math.tan(FOV * DEG / 2)) * 1.1;
    const size = clamp(Math.ceil(wantPx / 256) * 256, 1024, Math.min(renderer.capabilities.maxTextureSize, settling ? 4096 : 1536));
    if (near.width !== size) near.setSize(size, size);
    uFine.value = settling ? 1 : 0; surfU.uNear.value = near.texture;
    drawLand(near, cam.lon / DEG, cam.lat / DEG, hx / DEG, r / DEG); surfU.uHalfW.value.set(hx, r);
    if (resting && !waiting) {
      const w = canvas.width, h = canvas.height;
      if (!kept || kept.width !== w || kept.height !== h) { kept?.depthTexture.dispose(); kept?.dispose(); kept = new THREE.WebGLRenderTarget(w, h, { samples: 4, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }); }
      camera.layers.set(0); renderer.setRenderTarget(kept); renderer.render(scene, camera); renderer.setRenderTarget(null);
      keptView = now; overlay();
    } else { camera.layers.enableAll(); renderer.render(scene, camera); }
    return waiting || !resting;  // one more frame lets the resting picture be kept
  }
  let lastView = '', keptView = '', kept = null;
  const copyScene = new THREE.Scene(), copy = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { uColor: { value: null }, uDepth: { value: null } }, depthFunc: THREE.AlwaysDepth,
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
    fragmentShader: `uniform sampler2D uColor; uniform highp sampler2D uDepth; varying vec2 vUv; void main(){ gl_FragColor=vec4(texture2D(uColor,vUv).rgb,1.0); gl_FragDepth=texture2D(uDepth,vUv).r; }`,
  }));
  copy.frustumCulled = false; copyScene.add(copy);
  function overlay() {
    copy.material.uniforms.uColor.value = kept.texture; copy.material.uniforms.uDepth.value = kept.depthTexture;
    renderer.render(copyScene, landCam);
    renderer.autoClear = false; camera.layers.set(1); renderer.render(scene, camera); renderer.autoClear = true;
  }

  // Screen position of a ground point, or null when it is behind the globe or off screen
  function toScreen(lon, lat) {
    project(lon, lat, 0, P);
    if (cameraHidden(lon, lat, P)) return null;
    P.project(camera);
    if (P.z > 1 || Math.abs(P.x) > 1.05 || Math.abs(P.y) > 1.05) return null;
    return [(P.x + 1) / 2 * view.w, (1 - P.y) / 2 * view.h];
  }
  function cameraHidden(lon, lat, p) {
    if (shared.uMorph.value > 0.6) return false;
    project(lon, lat, 0.01, Q).sub(p);
    return Q.dot(U.subVectors(camera.position, p)) < 0;
  }
  return { render, resize, setQuality, setStyle, countries: world.countries, setRoute, setVisited, fadeCountries, countryAt, countryName: i => world.countries[i].name, toScreen, view, fov: FOV * DEG };
}

function buildVehicles() {
  const mat = c => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide });
  const white = mat('#ffffff'), red = mat('#ff4a36'), ink = mat('#0b3c4d'), sun = mat('#ffcf4a'), glass = mat('#5fc3d8');
  const add = (g, geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
  const slab = (pts, h) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth: h, bevelEnabled: false });
  const mirror = pts => pts.map(([x, y]) => [x, -y]);

  const plane = new THREE.Group();
  const body = [[0, -1.15], [0.05, -1.1], [0.13, -0.7], [0.17, -0.3], [0.17, 0.65], [0.13, 0.85], [0.07, 0.97], [0, 1]].map(p => new THREE.Vector2(...p));
  add(plane, new THREE.LatheGeometry(body, 20), white).rotation.z = -PI / 2;
  const wing = [[0.35, 0.1], [-0.35, 1.2], [-0.55, 1.2], [-0.2, 0.1]], tail = [[-0.8, 0.05], [-1.08, 0.46], [-1.2, 0.46], [-1.08, 0.05]];
  for (const w of [wing, mirror(wing)]) add(plane, slab(w, 0.035), white, 0, 0, -0.06);
  for (const w of [tail, mirror(tail)]) add(plane, slab(w, 0.03), red, 0, 0, 0.03);
  add(plane, slab([[-0.7, 0.1], [-1.08, 0.55], [-1.24, 0.55], [-1.1, 0.05]], 0.04), red, 0, 0.02, 0).rotation.x = PI / 2;
  for (const y of [0.45, -0.45]) add(plane, new THREE.CylinderGeometry(0.075, 0.06, 0.3, 14), ink, 0.12, y, -0.13).rotation.z = PI / 2;
  add(plane, box(0.1, 0.2, 0.07), ink, 0.84, 0, 0.07);

  // High-speed train in ICE livery: white, dark window band, red stripe, long sloping nose at both ends
  const train = new THREE.Group(), paint = Object.fromEntries(Object.entries({ white: '#f7f8f8', roof: '#d3d8db', glass: '#17232b', red: '#e2001a', under: '#5b666d' }).map(([k, c]) => [k, new THREE.Color(c)]));
  const RING = [[0, 0.05], [0.13, 0.05], [0.165, 0.09], [0.172, 0.13], [0.174, 0.145], [0.174, 0.205], [0.171, 0.235], [0.16, 0.325], [0.135, 0.385], [0.09, 0.425], [0, 0.435]];  // half a cross-section: y, z
  const SKIN = ['under', 'under', 'white', 'white', 'red', 'white', 'glass', 'white', 'roof', 'roof'];
  function coach(length, nosed) {
    const ring = [...RING, ...RING.slice(1, -1).reverse().map(([y, z]) => [-y, z])], half = RING.length - 1, xs = nosed ? [0, 0.35, 0.5, 0.6, 0.68, 0.76, 0.83, 0.89, 0.94, 0.98, 1] : [0, 0.03, 0.97, 1];
    const at = (u, [y, z]) => {  // the nose drops and narrows along a smooth curve
      const n = nosed ? Math.max(0, (u - 0.5) / 0.5) : 0, low = 1 - 0.8 * n ** 2.2, thin = 1 - 0.62 * n ** 3;
      return [u * length, y * thin, 0.05 + (z - 0.05) * low];
    };
    const pos = [], col = [], quads = [], rows = xs.map(u => ring.map(p => at(u, p)));
    for (let i = 0; i + 1 < xs.length; i++) for (let k = 0; k < ring.length; k++) {
      const m = k < half ? k : ring.length - 1 - k, u = (xs[i] + xs[i + 1]) / 2; let c = SKIN[m];
      if (nosed && u > 0.6 && c === 'glass') c = 'white';
      if (nosed && u > 0.68 && u < 0.83 && m >= 7) c = 'glass';  // windscreen
      else if (nosed && u > 0.6 && c === 'roof') c = 'white';
      if (!nosed && (i === 0 || i === xs.length - 2)) c = 'under';  // gangway between coaches
      quads.push([rows[i][k], rows[i + 1][k], rows[i + 1][(k + 1) % ring.length], rows[i][(k + 1) % ring.length], paint[c]]);
    }
    for (const [a, b, c, d, color] of quads) { pos.push(...a, ...b, ...c, ...a, ...c, ...d); for (let n = 0; n < 6; n++) col.push(color.r, color.g, color.b); }
    for (const [row, color] of [[rows[0], paint.under], [rows.at(-1), nosed ? paint.white : paint.under]]) for (let k = 1; k + 1 < row.length; k++) { pos.push(...row[0], ...row[k], ...row[k + 1]); col.push(color.r, color.g, color.b, color.r, color.g, color.b, color.r, color.g, color.b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    return g;
  }
  const shell = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), head = coach(0.95, true), middle = coach(0.7, false);
  add(train, head, shell, 0.72); add(train, head, shell, -0.72).rotation.z = PI;
  add(train, middle, shell, 0.01); add(train, middle, shell, -0.71);
  add(train, box(0.16, 0.12, 0.02), ink, 0.36, 0, 0.45); add(train, box(0.03, 0.26, 0.015), ink, 0.36, 0, 0.5);  // pantograph

  const car = new THREE.Group();
  add(car, box(1.6, 0.74, 0.26), red, 0, 0, 0.3);
  add(car, slab([[-0.62, 0], [0.42, 0], [0.16, 0.3], [-0.46, 0.3]], 0.64), glass, 0, 0.32, 0.43).rotation.x = PI / 2;
  add(car, box(0.62, 0.66, 0.05), white, -0.15, 0, 0.74);
  for (const x of [0.5, -0.5]) for (const y of [0.36, -0.36]) add(car, new THREE.CylinderGeometry(0.17, 0.17, 0.12, 18), ink, x, y, 0.17);
  for (const y of [0.24, -0.24]) add(car, box(0.05, 0.16, 0.08), sun, 0.8, y, 0.34);

  const ship = new THREE.Group();
  const hull = [[1.15, 0], [0.6, 0.27], [-0.9, 0.27], [-1, 0.2], [-1, -0.2], [-0.9, -0.27], [0.6, -0.27]];
  add(ship, slab(hull, 0.24), ink); add(ship, slab(hull, 0.05), red, 0, 0, 0.23);
  add(ship, box(1.2, 0.4, 0.16), white, -0.2, 0, 0.36); add(ship, box(0.9, 0.34, 0.14), white, -0.26, 0, 0.51); add(ship, box(0.18, 0.36, 0.07), glass, 0.16, 0, 0.53);
  for (const x of [-0.18, -0.5]) { add(ship, new THREE.CylinderGeometry(0.08, 0.09, 0.26, 14), red, x, 0, 0.7).rotation.x = PI / 2; add(ship, new THREE.CylinderGeometry(0.083, 0.083, 0.07, 14), ink, x, 0, 0.84).rotation.x = PI / 2; }
  return { plane, train, car, ship };
}
window.createScene = createScene;
}
