// Prints film as fingerprint ridges, live, on the graphics card. One printer for the whole page; each view is a plain canvas it prints onto.
const VS = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0,1);}';
const FS = `precision highp float;varying vec2 v;uniform sampler2D t;
uniform vec2 r,core,at,size,cell,lens;uniform vec4 fade;uniform float per,time,lo,hi,rad,look,iris,wide,edge,swirl;uniform vec3 paper,ink,hot;uniform float flip;
float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float film(vec2 q){vec2 c=clamp((q-at)/size+.5,.004,.996);return dot(texture2D(t,(c+cell)*wide).rgb,vec3(.3,.59,.11));}
float soft(vec2 q){if(edge<=0.)return 1.;vec2 u=(q-at)/size+.5,d=smoothstep(vec2(0),vec2(edge),u)*smoothstep(vec2(0),vec2(edge),1.-u);return d.x*d.y;}
void main(){vec2 q=vec2(v.x,1.-v.y)*r;float m=min(r.x,r.y),raw=film(q),L=smoothstep(lo,hi,raw);
 float keep=soft(q)*(1.-smoothstep(fade.x,fade.y,1.-v.y))*smoothstep(fade.z,fade.w,1.-v.y),halo=edge>0.?.055*(1.-smoothstep(.2,1.15,length(q-core)/m)):0.;
 vec2 d=q-core;d.y*=1.22;float a=length(d)+((n(q/m*5.+time*.05)-.5)*m*.15+(n(q/m*2.1+9.-time*.03)-.5)*m*.3)*swirl;
 float w=.5+.5*cos(a*6.2832/per),b=.92+.3*n(q/9.),aa=min(.5,3./per);
 float tone=max((flip>.5?1.-L:L)*keep,halo)*b;float on=smoothstep(1.-tone-aa*.5,1.-tone+aa*.5,w)*smoothstep(.02,.07,tone);
 vec3 warm=flip>.5?ink:mix(hot,ink,smoothstep(.42,.74,L));vec3 c=mix(paper,warm,on);
 if(rad>0.){vec2 g=q-lens;float e=length(g)/rad;if(e<1.){float z=mix(1./look,1.,pow(e,5.));float k=film(lens+g*z)*soft(lens+g*z);k=smoothstep(.02,.82,k);vec3 clean=mix(vec3(.02,.015,.01),vec3(1.,.985,.95),k);clean+=hot*.35*smoothstep(.86,1.,e);clean*=1.-.35*smoothstep(.7,1.,e);c=mix(c,clean,smoothstep(1.,1.-2.5/rad,e));}}
 if(iris<9.){float e=length(q-core)/m;c=mix(c,vec3(0),smoothstep(iris-.004,iris+.004,e));}
 gl_FragColor=vec4(c,1);}`;
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
export const INK = {
  night: { paper: '#000000', ink: '#f3f1ec', hot: '#ff4a0a' },
  flame: { paper: '#ff4a0a', ink: '#000000', hot: '#000000', flip: 1 },
  bone: { paper: '#f3f1ec', ink: '#000000', hot: '#000000', flip: 1 },
};
let gl,
  sheet,
  U,
  broken = false;
const pots = new WeakMap();
function open() {
  if (gl || broken) return gl;
  sheet = document.createElement('canvas');
  gl = sheet.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) {
    broken = true;
    return null;
  }
  sheet.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    gl = null;
    broken = true;
  });
  const part = (k, s) => {
      const x = gl.createShader(k);
      gl.shaderSource(x, s);
      gl.compileShader(x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(x));
      return x;
    },
    P = gl.createProgram();
  gl.attachShader(P, part(gl.VERTEX_SHADER, VS));
  gl.attachShader(P, part(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(P);
  if (!gl.getProgramParameter(P, gl.LINK_STATUS)) {
    broken = true;
    return (gl = null);
  }
  gl.useProgram(P);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(P, 'p');
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  U = {};
  const count = gl.getProgramParameter(P, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const { name } = gl.getActiveUniform(P, i);
    U[name] = gl.getUniformLocation(P, name);
  }
  return gl;
}
const set = (k, ...x) => U[k] && gl[`uniform${x.length}f`](U[k], ...x);
const live = s => s instanceof HTMLVideoElement,
  ready = s => (live(s) ? s.readyState >= 2 : s.complete && s.naturalWidth > 0);
function pot(s) {
  let p = pots.get(s);
  if (!p) {
    p = { t: gl.createTexture(), at: -1 };
    pots.set(s, p);
    gl.bindTexture(gl.TEXTURE_2D, p.t);
    for (const [k, x] of [
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, x);
  }
  gl.bindTexture(gl.TEXTURE_2D, p.t);
  const now = live(s) ? s.currentTime : 0;
  if (p.at !== now) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, s);
    p.at = now;
  }
}
/* A view. frame = how the film sits: height as a share of the canvas ('cover' fills it), x and y of its middle, 0 to 1. Lens and core are in CSS pixels. */
export class View {
  constructor(canvas, o = {}) {
    Object.assign(
      this,
      {
        canvas,
        ctx: canvas.getContext('2d', { alpha: false }),
        ink: INK.night,
        per: 6,
        lo: 0.07,
        hi: 0.78,
        edge: 0,
        swirl: 1,
        fade: [2, 3, -2, -1],
        look: 1.5,
        most: 2.4e6,
        h: 0,
        x: 0.5,
        y: 0.5,
        zoom: 1,
        grid: 1,
        frame: 0,
        lens: null,
        iris: 10,
        core: null,
      },
      o,
    );
    this.size();
    new ResizeObserver(() => this.size()).observe(canvas);
  }
  size() {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.w = w;
    this.t = h;
    this.d = Math.min(devicePixelRatio || 1, 2, Math.sqrt(this.most / (w * h)));
    this.canvas.width = Math.round(w * this.d);
    this.canvas.height = Math.round(h * this.d);
    this.dirty = true;
  }
  film(s) {
    if (s !== this.src) {
      this.src = s;
      this.dirty = true;
    }
  }
  draw(time) {
    const s = this.src,
      { width: W, height: H } = this.canvas;
    if (!s || !ready(s) || !W || !this.w) return false;
    const d = this.d,
      sw = (s.videoWidth || s.naturalWidth) / this.grid,
      sh = (s.videoHeight || s.naturalHeight) / this.grid,
      ar = sw / sh;
    const fh = (this.h ? this.h * H : Math.max(H, W / ar)) * this.zoom,
      fw = fh * ar;
    let cx = this.x * W,
      cy = this.y * H;
    if (!this.h) {
      cx = W / 2 + (0.5 - this.x) * fw;
      cy = H / 2 + (0.5 - this.y) * fh;
      cx = Math.min(fw / 2, Math.max(W - fw / 2, cx));
      cy = Math.min(fh / 2, Math.max(H - fh / 2, cy));
    }
    if (!open()) {
      this.ctx.fillStyle = this.ink.paper;
      this.ctx.fillRect(0, 0, W, H);
      const g = this.grid,
        f = this.frame;
      this.ctx.filter = 'grayscale(1) contrast(1.2)';
      this.ctx.drawImage(s, (f % g) * sw, Math.floor(f / g) * sh, sw, sh, cx - fw / 2, cy - fh / 2, fw, fh);
      return true;
    }
    if (sheet.width < W || sheet.height < H) {
      sheet.width = Math.max(sheet.width, W);
      sheet.height = Math.max(sheet.height, H);
    }
    gl.viewport(0, sheet.height - H, W, H);
    pot(s);
    const g = this.grid,
      k = this.core ?? [this.w * 0.5, this.t * 0.5];
    set('r', W, H);
    set('core', k[0] * d, k[1] * d);
    set('at', cx, cy);
    set('size', fw, fh);
    set('cell', this.frame % g, Math.floor(this.frame / g));
    set('wide', 1 / g);
    set('per', Math.max(3.2, this.per * d));
    set('time', time);
    set('lo', this.lo);
    set('hi', this.hi);
    set('edge', this.edge);
    set('fade', ...this.fade);
    set('look', this.look);
    set('swirl', this.swirl);
    set('iris', this.iris);
    const l = this.lens;
    set('lens', (l?.x ?? 0) * d, (l?.y ?? 0) * d);
    set('rad', (l?.r ?? 0) * d);
    set('paper', ...rgb(this.ink.paper));
    set('ink', ...rgb(this.ink.ink));
    set('hot', ...rgb(this.ink.hot));
    set('flip', this.ink.flip ?? 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.ctx.drawImage(sheet, 0, 0, W, H, 0, 0, W, H);
    return true;
  }
}
export const film = (name, box = document.body) => {
  const v = document.createElement('video');
  v.muted = v.loop = v.playsInline = true;
  v.setAttribute('muted', '');
  v.setAttribute('playsinline', '');
  v.preload = 'none';
  v.src = `/site/${name}.mp4`;
  v.name = name;
  return v;
};
