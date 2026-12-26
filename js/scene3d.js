// The 3D view: terrain of Israel with the clouds standing above it at their forecast heights.
// Loaded only when opened. Plain WebGL2: the terrain is a mesh from assets/elev.bin with the
// map's own shaded image on it, and the clouds are a volume the shader walks through ray by ray.
// Heights are stretched (SCENE.exag) so the weather can be read. It draws only when something changes.
import { BASEMAP, SCENE, STATIONS, FT, GRID_LEVELS } from './config.js';
import { st, actions } from './state.js';
import { $, cssVar, store } from './util.js';
import { cloudVolume } from './volume.js';
import { snap } from './analysis.js';
import { loadElev, ground } from './route.js';

const KM_LAT = 1.109, KM_LON = 1.113 * Math.cos(31.4 * Math.PI / 180); // scene units (100 km) per degree
let gl = null, cv, prog = {}, box, terr, lines, tex = {}, fbo = {}, W = 0, H = 0, raf = 0, volKey = '', lineKey = '', dead = false;
let cam = { az: 28, el: 32, dist: 6.6, tx: 0, ty: 0.2, tz: 0 };
const show = store.get('scene', { frz: false, wind: true });

const upM = SCENE.exag / 1e5;                  // metres -> scene units
const X = lon => (lon - box.lonC) * KM_LON, Z = lat => -(lat - box.latC) * KM_LAT, Y = m => m * upM;

// ---------- small matrix helpers (column-major)
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const persp = (f, a, n, r) => { const t = 1 / Math.tan(f / 2); return new Float32Array([t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0]); };
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function view() {
  const a = cam.az * Math.PI / 180, e = cam.el * Math.PI / 180, T = [cam.tx, cam.ty, cam.tz];
  const eye = [T[0] + cam.dist * Math.cos(e) * Math.sin(a), T[1] + cam.dist * Math.sin(e), T[2] + cam.dist * Math.cos(e) * Math.cos(a)];
  const f = norm(T.map((x, i) => x - eye[i])), r = norm(cross(f, [0, 1, 0])), u = cross(r, f), fov = (W < H ? 52 : 38) * Math.PI / 180;
  const V = new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1]);
  return { eye, f, r, u, tan: Math.tan(fov / 2), asp: W / H, M: mul(persp(fov, W / H, 0.05, 60), V) };
}

// ---------- shaders
const VS_T = `#version 300 es
in vec3 p; in vec2 t; uniform mat4 M; out vec2 uv; out vec3 w; void main(){uv=t;w=p;gl_Position=M*vec4(p,1.);}`;
const FS_T = `#version 300 es
precision highp float; in vec2 uv; in vec3 w; uniform sampler2D img; uniform vec3 fog; uniform vec2 half_; uniform highp sampler3D vol; uniform vec3 bmin,bmax; uniform float shade; out vec4 o;
void main(){ vec3 c=texture(img,uv).rgb;
 vec3 q=(w-bmin)/(bmax-bmin); q.z=1.-q.z; float s=0.;
 for(int i=1;i<9;i++) s+=texture(vol,vec3(q.x,q.z,float(i)/9.)).r;   // cloud shadow on the ground
 c*=1.-shade*min(1.,s*.42);
 vec2 e=1.-smoothstep(half_*.86,half_,abs(w.xz)); c=mix(fog,c,e.x*e.y); o=vec4(c,1.);}`;
const VS_L = `#version 300 es
in vec3 p; in vec4 c; uniform mat4 M; out vec4 k; void main(){k=c;gl_Position=M*vec4(p,1.);}`;
const FS_L = `#version 300 es
precision mediump float; in vec4 k; out vec4 o; void main(){o=vec4(k.rgb*k.a,k.a);}`;
const VS_Q = `#version 300 es
out vec2 uv; void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;
const FS_C = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 uv; uniform sampler2D dep; uniform sampler3D vol,noi; uniform vec3 eye,F,R,U,bmin,bmax,lit,dark,storm,sun; uniform vec2 pr; uniform float asp,near_,far_; uniform int N; out vec4 o;
float den(vec3 w,out float cb){ vec3 q=(w-bmin)/(bmax-bmin); q=vec3(q.x,1.-q.z,q.y); vec2 s=texture(vol,q).rg; cb=s.g;
 vec2 e=smoothstep(vec2(0.),vec2(.05),q.xy)*smoothstep(vec2(0.),vec2(.05),1.-q.xy);
 float c=s.r*e.x*e.y; if(c<.06) return 0.;
 vec3 n=vec3(w.x,w.y*.8,w.z); float a=texture(noi,n*.62).r*.62+texture(noi,n*2.1+.3).r*.27+texture(noi,n*5.7).r*.11;
 return smoothstep(0.,.30,c*1.12-smoothstep(.22,.78,a)); }
void main(){ vec2 s=uv*2.-1.; vec3 d=normalize(F+R*s.x*pr.x+U*s.y*pr.x*(1./asp));
 vec3 a=(bmin-eye)/d,b=(bmax-eye)/d,lo=min(a,b),hi=max(a,b); float t0=max(max(lo.x,lo.y),max(lo.z,0.)),t1=min(hi.x,min(hi.y,hi.z));
 float z=texture(dep,uv).r; if(z<1.){float e=2.*near_*far_/(far_+near_-(z*2.-1.)*(far_-near_)); t1=min(t1,e/dot(d,F));}
 o=vec4(0.); if(t1<=t0) return;
 float dt=(bmax.y-bmin.y)*1.6/float(N)*1.6; int n=min(N*2,int((t1-t0)/dt)+1); dt=(t1-t0)/float(n);
 float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453),T=1.; vec3 acc=vec3(0.); float cb,x;
 for(int i=0;i<n;i++){ vec3 w=eye+d*(t0+(float(i)+j)*dt); float k=den(w,cb); if(k<=.01) continue;
  float up=den(w+sun*.05,x)*.6+den(w+sun*.14,x)*.6, l=exp(-1.5*up), h=(w.y-bmin.y)/(bmax.y-bmin.y);
  vec3 c=mix(dark,lit,l*(.62+.38*h)); c=mix(c,storm*(.35+.65*l),smoothstep(.35,.8,cb)*.55);
  float al=1.-exp(-k*dt*13.); acc+=T*al*c; T*=1.-al; if(T<.02) break; }
 o=vec4(acc,1.-T);}`;
const FS_M = `#version 300 es
precision mediump float; in vec2 uv; uniform sampler2D a,b; out vec4 o; void main(){vec4 c=texture(b,uv);o=vec4(texture(a,uv).rgb*(1.-c.a)+c.rgb,1.);}`;

function program(vs, fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h);
    if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h));
    gl.attachShader(p, h);
  }
  ['p', 't', 'c'].forEach((n, i) => gl.bindAttribLocation(p, i, n));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const loc = {};
  return { p, u: n => loc[n] ?? (loc[n] = gl.getUniformLocation(p, n)) };
}

const texture = (kind, filter, wrap) => { const t = gl.createTexture(); gl.bindTexture(kind, t); [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(k => gl.texParameteri(kind, k, filter)); [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R].forEach(k => gl.texParameteri(kind, k, wrap)); return t; };

// Repeating noise (value noise of three sizes) that breaks smooth cloud cover into puffs.
function noiseTexture() {
  const S = 48, d = new Uint8Array(S ** 3), rnd = (() => { let a = 7; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
  const oct = [6, 12, 24].map(n => ({ n, v: Float32Array.from({ length: n ** 3 }, rnd) })), sm = t => t * t * (3 - 2 * t);
  for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let s = 0, a = 0.57;
    for (const { n, v } of oct) {
      const k = n / S, X0 = Math.floor(x * k), Y0 = Math.floor(y * k), Z0 = Math.floor(z * k), fx = sm(x * k - X0), fy = sm(y * k - Y0), fz = sm(z * k - Z0);
      const g = (i, j, l) => v[((Z0 + l) % n) * n * n + ((Y0 + j) % n) * n + (X0 + i) % n], mx = (p, q, t) => p + (q - p) * t;
      s += a * mx(mx(mx(g(0, 0, 0), g(1, 0, 0), fx), mx(g(0, 1, 0), g(1, 1, 0), fx), fy), mx(mx(g(0, 0, 1), g(1, 0, 1), fx), mx(g(0, 1, 1), g(1, 1, 1), fx), fy), fz);
      a /= 2;
    }
    d[(z * S + y) * S + x] = Math.max(0, Math.min(255, s * 255));
  }
  const t = texture(gl.TEXTURE_3D, gl.LINEAR, gl.REPEAT);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, S, S, S, 0, gl.RED, gl.UNSIGNED_BYTE, d);
  return t;
}

function buffer(attrs, idx = null) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  attrs.forEach(([loc, size, data]) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); });
  if (idx) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); }
  gl.bindVertexArray(null);
  return { vao, n: idx ? idx.length : attrs[0][2].length / attrs[0][1] };
}

async function buildTerrain() {
  const elev = await loadElev(), E = BASEMAP.elev, [[la0, lo0], [la1, lo1]] = BASEMAP.terrainBounds, m = 0.25; // a margin around the weather grid
  const j0 = Math.max(0, Math.floor((box.lat0 - m - E.lat0) / E.step)), j1 = Math.min(E.ny - 1, Math.ceil((box.lat1 + m - E.lat0) / E.step));
  const i0 = Math.max(0, Math.floor((box.lon0 - m - E.lon0) / E.step)), i1 = Math.min(E.nx - 1, Math.ceil((box.lon1 + m - E.lon0) / E.step));
  const nj = j1 - j0 + 1, ni = i1 - i0 + 1, P = new Float32Array(nj * ni * 3), T = new Float32Array(nj * ni * 2), I = new Uint32Array((nj - 1) * (ni - 1) * 6);
  const merc = d => Math.log(Math.tan(Math.PI / 4 + d * Math.PI / 360)), m0 = merc(la0), m1 = merc(la1);
  let k = 0;
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
    const lat = E.lat0 + (j + j0) * E.step, lon = E.lon0 + (i + i0) * E.step, q = j * ni + i, e = elev[(j + j0) * E.nx + i + i0];
    P[q * 3] = X(lon); P[q * 3 + 2] = Z(lat);
    P[q * 3 + 1] = Y(lon > 35.3 ? Math.max(-430, e) : Math.max(0, e)); // below sea level only in the Jordan valley
    T[q * 2] = (lon - lo0) / (lo1 - lo0); T[q * 2 + 1] = (m1 - merc(lat)) / (m1 - m0);
    if (j && i) { I.set([q - ni - 1, q - ni, q, q - ni - 1, q, q - 1], k); k += 6; }
  }
  box.half = [(i1 - i0) * E.step / 2 * KM_LON, (j1 - j0) * E.step / 2 * KM_LAT];
  terr = buffer([[0, 3, P], [1, 2, T]], I);
}

async function terrainImage() {
  const theme = st.shown;
  if (tex.theme === theme) return;
  const im = new Image(); im.src = `assets/terrain-${theme}.jpg`; await im.decode();
  tex.img = tex.img || texture(gl.TEXTURE_2D, gl.LINEAR, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D, tex.img); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
  gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  tex.theme = theme;
}

function updateVolume() {
  const g = st.grid, key = `${g.fetched}|${g.times[0]}|${st.idx}`;
  if (key === volKey) return;
  volKey = key;
  const v = cloudVolume(g, st.idx, SCENE.nz, SCENE.topKm * 1000);
  tex.vol = tex.vol || texture(gl.TEXTURE_3D, gl.LINEAR, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_3D, tex.vol); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, v.w, v.h, v.d, 0, gl.RG, gl.UNSIGNED_BYTE, v.data);
}

// ---------- lines: height ladder, airfield stems, freezing level, wind at the chosen height, route
const rgb = name => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = cssVar(name); c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0] / 255, d[1] / 255, d[2] / 255]; };
const LADDER = [5000, 10000, 18000, 30000];
function updateLines() {
  const g = st.grid, key = [volKey, st.alt, st.shown, show.frz, show.wind, JSON.stringify(st.route?.pts), st.route?.alt].join('|');
  if (key === lineKey) return;
  lineKey = key;
  const P = [], C = [], ink = rgb('--ink'), ice = rgb('--ice'), add = (a, b, c, al) => { P.push(...a, ...b); C.push(...c, al, ...c, al); };
  const [x0, x1, z0, z1] = [X(box.lon0), X(box.lon1), Z(box.lat1), Z(box.lat0)];
  [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].forEach(([x, z]) => add([x, 0, z], [x, Y(30000 / FT), z], ink, 0.25));
  LADDER.forEach(ft => { const y = Y(ft / FT); add([x0, y, z0], [x1, y, z0], ink, 0.22); add([x0, y, z0], [x0, y, z1], ink, 0.22); add([x1, y, z0], [x1, y, z1], ink, 0.1); });
  STATIONS.filter(s => s.id.startsWith('LL')).forEach(s => { const y = Y(ground(s.lat, s.lon)); add([X(s.lon), y - 0.07, Z(s.lat)], [X(s.lon), y + 0.13, Z(s.lat)], ink, 0.8); });
  const { lat0, lon0, step, ny, nx } = g.G;
  if (show.frz) {
    const f = (j, i) => { const v = g.data.freezing_level_height?.[st.idx * g.N + j * nx + i]; return v == null || Number.isNaN(v) ? null : [X(lon0 + i * step), Y(v), Z(lat0 + j * step)]; };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = f(j, i); if (!a) continue; if (i + 1 < nx) { const b = f(j, i + 1); b && add(a, b, ice, 0.55); } if (j + 1 < ny) { const b = f(j + 1, i); b && add(a, b, ice, 0.55); } }
  }
  if (show.wind) {
    // Arrows at the altitude chosen on the tape, pointing where the wind blows.
    const p = [0, ...GRID_LEVELS][st.alt], sN = p ? `wind_speed_${p}hPa` : 'wind_speed_10m', dN = p ? `wind_direction_${p}hPa` : 'wind_direction_10m';
    const hM = p ? 44330.8 * (1 - Math.pow(p / 1013.25, 0.190263)) : null, col = rgb('--flow3');
    for (let j = 1; j < ny; j += 2) for (let i = 1; i < nx; i += 2) {
      const s = g.data[sN]?.[st.idx * g.N + j * nx + i], d = g.data[dN]?.[st.idx * g.N + j * nx + i] * Math.PI / 180;
      if (!(s > 1)) continue;
      const la = lat0 + j * step, lo = lon0 + i * step, y = Y(hM ?? ground(la, lo) + 150), l = 0.07 + Math.min(0.24, s * 0.0035), dx = -Math.sin(d), dz = Math.cos(d), x = X(lo), z = Z(la);
      const tip = [x + dx * l, y, z + dz * l], hd = r => { const c = Math.cos(r), n = Math.sin(r); return [tip[0] - (dx * c - dz * n) * 0.045, y, tip[2] - (dx * n + dz * c) * 0.045]; };
      add([x, y, z], tip, col, 0.95); add(tip, hd(0.5), col, 0.95); add(tip, hd(-0.5), col, 0.95);
    }
  }
  if (st.route?.pts.length > 1) {
    const y = Y(st.route.alt / FT), c = rgb('--sig'), R = st.route.pts;
    for (let k = 1; k < R.length; k++) for (const e of [0, 0.006, 0.012]) add([X(R[k - 1][1]), y + e, Z(R[k - 1][0])], [X(R[k][1]), y + e, Z(R[k][0])], c, 1);
    R.forEach(q => add([X(q[1]), Y(ground(q[0], q[1])), Z(q[0])], [X(q[1]), y, Z(q[0])], c, 0.6));
  }
  if (lines) gl.deleteVertexArray(lines.vao);
  lines = buffer([[0, 3, Float32Array.from(P)], [2, 4, Float32Array.from(C)]]);
}

// ---------- drawing
function target(name, w, h, depth) {
  const f = fbo[name] || (fbo[name] = { f: gl.createFramebuffer(), t: texture(gl.TEXTURE_2D, gl.LINEAR, gl.CLAMP_TO_EDGE), d: depth ? texture(gl.TEXTURE_2D, gl.NEAREST, gl.CLAMP_TO_EDGE) : null });
  if (f.w === w && f.h === h) return f;
  f.w = w; f.h = h;
  gl.bindTexture(gl.TEXTURE_2D, f.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, f.t, 0);
  if (f.d) { gl.bindTexture(gl.TEXTURE_2D, f.d); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, f.d, 0); }
  return f;
}
const bind = (unit, kind, t, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, t); gl.uniform1i(loc, unit); };

function draw(fine) {
  if (!gl || !terr || !st.grid || dead) return;
  const dpr = Math.min(1.5, devicePixelRatio || 1);
  W = cv.clientWidth; H = cv.clientHeight;
  if (!W || !H) return;
  const w = Math.round(W * dpr), h = Math.round(H * dpr);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  updateVolume(); updateLines();
  const v = view(), night = st.shown === 'night', bg = rgb('--sea'), top = Y(SCENE.topKm * 1000);
  const bmin = [X(box.lon0), 0, Z(box.lat1)], bmax = [X(box.lon1), top, Z(box.lat0)];
  // 1. Terrain and lines, with depth.
  const A = target('scene', w, h, true);
  gl.bindFramebuffer(gl.FRAMEBUFFER, A.f); gl.viewport(0, 0, w, h);
  gl.clearColor(...bg, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  let p = prog.t; gl.useProgram(p.p);
  gl.uniformMatrix4fv(p.u('M'), false, v.M); gl.uniform3fv(p.u('fog'), bg); gl.uniform2fv(p.u('half_'), box.half); gl.uniform3fv(p.u('bmin'), bmin); gl.uniform3fv(p.u('bmax'), bmax); gl.uniform1f(p.u('shade'), night ? 0.25 : 0.3);
  bind(0, gl.TEXTURE_2D, tex.img, p.u('img')); bind(1, gl.TEXTURE_3D, tex.vol, p.u('vol'));
  gl.bindVertexArray(terr.vao); gl.drawElements(gl.TRIANGLES, terr.n, gl.UNSIGNED_INT, 0);
  p = prog.l; gl.useProgram(p.p); gl.uniformMatrix4fv(p.u('M'), false, v.M);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  gl.bindVertexArray(lines.vao); gl.drawArrays(gl.LINES, 0, lines.n); gl.depthMask(true);
  gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  // 2. Clouds, at lower resolution.
  const q = fine ? 0.75 / dpr : 0.42 / dpr, cw = Math.max(2, Math.round(w * q)), ch = Math.max(2, Math.round(h * q)), B = target('cloud', cw, ch, false);
  gl.bindFramebuffer(gl.FRAMEBUFFER, B.f); gl.viewport(0, 0, cw, ch);
  p = prog.c; gl.useProgram(p.p);
  const U3 = (n, a) => gl.uniform3fv(p.u(n), a);
  U3('eye', v.eye); U3('F', v.f); U3('R', v.r); U3('U', v.u); U3('bmin', bmin); U3('bmax', bmax);
  U3('lit', night ? [0.86, 0.9, 0.95] : [1, 1, 1]); U3('dark', night ? [0.3, 0.36, 0.44] : [0.55, 0.62, 0.71]); U3('storm', night ? [0.98, 0.76, 0.32] : [0.93, 0.5, 0.36]); U3('sun', norm([-0.5, 0.8, 0.35]));
  gl.uniform2f(p.u('pr'), v.tan * v.asp, 0); gl.uniform1f(p.u('asp'), v.asp); gl.uniform1f(p.u('near_'), 0.05); gl.uniform1f(p.u('far_'), 60); gl.uniform1i(p.u('N'), fine ? 72 : 36);
  bind(0, gl.TEXTURE_2D, A.d, p.u('dep')); bind(1, gl.TEXTURE_3D, tex.vol, p.u('vol')); bind(2, gl.TEXTURE_3D, tex.noi, p.u('noi'));
  gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3);
  // 3. Together.
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
  p = prog.m; gl.useProgram(p.p); bind(0, gl.TEXTURE_2D, A.t, p.u('a')); bind(1, gl.TEXTURE_2D, B.t, p.u('b')); gl.drawArrays(gl.TRIANGLES, 0, 3);
  placeLabels(v);
}

let fineT = 0;
// Quick frame while moving, a finer one when things settle.
function request() {
  if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(false); });
  clearTimeout(fineT); fineT = setTimeout(() => draw(true), 160);
}

function placeLabels(v) {
  const put = (el, x, y, z) => {
    const m = v.M, cw = m[3] * x + m[7] * y + m[11] * z + m[15], px = (m[0] * x + m[4] * y + m[8] * z + m[12]) / cw, py = (m[1] * x + m[5] * y + m[9] * z + m[13]) / cw;
    el.style.transform = `translate(${((px + 1) / 2 * W).toFixed(1)}px,${((1 - py) / 2 * H).toFixed(1)}px)`; el.hidden = cw <= 0;
  };
  $('slabels').querySelectorAll('[data-f]').forEach(el => { const s = STATIONS[+el.dataset.f]; put(el, X(s.lon), Y(ground(s.lat, s.lon)) + 0.13, Z(s.lat)); if (st.S[+el.dataset.f]) el.style.color = `var(--${snap(st.S[+el.dataset.f], st.idx).cat.toLowerCase()})`; });
  $('slabels').querySelectorAll('[data-h]').forEach(el => put(el, X(box.lon0), Y(+el.dataset.h / FT), Z(box.lat1)));
}

// ---------- mouse, touch, keyboard
function controls() {
  const P = new Map(); let pinch = 0, mid = null;
  const pan = (dx, dy) => { const a = cam.az * Math.PI / 180, k = cam.dist / H * 0.9; cam.tx = Math.max(-2, Math.min(2, cam.tx - (dx * Math.cos(a) + dy * Math.sin(a)) * k)); cam.tz = Math.max(-3, Math.min(3, cam.tz - (-dx * Math.sin(a) + dy * Math.cos(a)) * k)); };
  const zoom = f => { cam.dist = Math.max(1.6, Math.min(12, cam.dist * f)); };
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; mid = null; });
  cv.addEventListener('pointermove', e => {
    const o = P.get(e.pointerId); if (!o) return;
    const dx = e.clientX - o[0], dy = e.clientY - o[1]; P.set(e.pointerId, [e.clientX, e.clientY]);
    if (P.size === 1) { if (e.shiftKey || e.buttons === 2) pan(dx, dy); else { cam.az -= dx * 0.35; cam.el = Math.max(6, Math.min(88, cam.el + dy * 0.3)); } }
    else { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (pinch) { zoom(pinch / d); pan(m[0] - mid[0], m[1] - mid[1]); } pinch = d; mid = m; }
    request();
  });
  const up = e => { P.delete(e.pointerId); pinch = 0; mid = null; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0012)); request(); }, { passive: false });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true; });
  addEventListener('resize', () => { if (st.scene) request(); });
}

function bar() {
  $('scenebar').innerHTML = `<b>תלת־ממד</b><button type="button" class="chip${show.wind ? ' on' : ''}" data-k="wind">רוח בגובה הנבחר</button><button type="button" class="chip${show.frz ? ' on' : ''}" data-k="frz">מפלס האפס</button>
    <button type="button" class="chip" id="sTop">מלמעלה</button><button type="button" class="chip" id="sSide">מהצד</button><button type="button" class="x" id="sx" aria-label="סגירת התלת־ממד">×</button><span class="unit">גרירה מסובבת, גלגלת או צביטה מקרבות. הגבהים מוגדלים פי ${SCENE.exag}.</span>`;
  $('scenebar').querySelectorAll('[data-k]').forEach(b => { b.onclick = () => { show[b.dataset.k] = !show[b.dataset.k]; store.set('scene', show); bar(); request(); }; });
  $('sTop').onclick = () => { Object.assign(cam, { az: 0, el: 80 }); request(); };
  $('sSide').onclick = () => { Object.assign(cam, { az: 270, el: 9 }); request(); };
  $('sx').onclick = () => actions.toggleScene();
}

// Opens (first time: builds) the scene. Throws when the device has no WebGL2.
export async function openScene() {
  if (!gl || dead) {
    if (dead) { const n = $('scenecv').cloneNode(); $('scenecv').replaceWith(n); prog = {}; tex = {}; fbo = {}; terr = lines = null; volKey = lineKey = ''; dead = false; }
    cv = $('scenecv');
    gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no webgl2');
    const G = st.grid.G;
    box = { lat0: G.lat0, lat1: G.lat0 + (G.ny - 1) * G.step, lon0: G.lon0, lon1: G.lon0 + (G.nx - 1) * G.step };
    box.latC = (box.lat0 + box.lat1) / 2; box.lonC = (box.lon0 + box.lon1) / 2;
    prog = { t: program(VS_T, FS_T), l: program(VS_L, FS_L), c: program(VS_Q, FS_C), m: program(VS_Q, FS_M) };
    tex.noi = noiseTexture();
    await buildTerrain();
    if (innerWidth <= 700) cam.dist = 8.2;
    $('slabels').innerHTML = STATIONS.map((s, k) => s.id.startsWith('LL') ? `<button type="button" class="sf" data-f="${k}" hidden><i></i><span>${s.id}</span></button>` : '').join('') + LADDER.map(f => `<span class="sh" data-h="${f}" hidden>${f >= 18000 ? 'FL' + f / 100 : f.toLocaleString('en')}</span>`).join('');
    $('slabels').querySelectorAll('[data-f]').forEach(b => { b.onclick = () => { const s = STATIONS[+b.dataset.f]; actions.openPoint(s.lat, s.lon, +b.dataset.f); }; });
    controls();
  }
  bar();
  await terrainImage();
  request();
}

// Called on every change of hour, altitude, theme or route while the scene is open.
export async function updateScene() { if (!gl || dead || !st.grid) return; await terrainImage(); request(); }
