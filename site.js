"use strict";
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const moves = !calm.matches;
if (moves) document.documentElement.classList.add("moves");
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const easeOut = t => 1 - (1 - clamp(t)) ** 4;

// ---- the eye: the same layers the program draws, lids over a ball whose iris moves on its own ----
const FRAMES = 30, SMALL = innerWidth * Math.min(devicePixelRatio, 2) < 1000;
const WIDTH = SMALL ? 900 : 1440, HEIGHT = WIDTH / 1.5, K = WIDTH / 960, LENS = 483 * K;
const DIR = `eye/${SMALL ? "s" : "l"}/`;
const lids = [], parts = {};
const load = name => { const i = new Image(); i.src = DIR + name + ".webp"; return i.decode().then(() => i); };
const plane = () => { const c = document.createElement("canvas"); c.width = WIDTH; c.height = HEIGHT; return c.getContext("2d"); };

// ---- the eye in 3D: a jewel of liquid metal with a front, a back and a ball inside, drawn live ----
const SHAPE = `#version 300 es
precision highp float; precision highp int;
uniform float t; uniform mat3 turn; uniform int part;
const float XI=-1.28,XO=1.28,A=-1.03,B=1.03,PI=3.14159265,D=6.5;
float hump(float u,float k,float p){return pow(clamp(sin(PI*pow(u,k)),0.,1.),p);}
vec2 rim(float x){float u=clamp((x-XI)/(XO-XI),0.,1.),l=.16*(.5-u)+.05*sin(2.*PI*u);return vec2(l-.74*hump(u,.93,1.55),l+.60*hump(u,1.07,1.75));}
vec2 gap(float x){float u=clamp((x-A)/(B-A),0.,1.),l=.115*(.5-u)+.045*sin(2.*PI*u),a=l+hump(u,.90,1.05)*(.235*(1.-t)-.575*t),b=l+hump(u,1.08,1.15)*(.235*(1.-t)+.455*t);return vec2(a,max(a,b));}
float ramp(float a,float b,float x){x=clamp((x-a)/(b-a),0.,1.);return x*x*(3.-2.*x);}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return (mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y)-.5)*3.;}
float bevel(float d,float r){float q=1.-clamp(d/r,0.,1.);return r*sqrt(max(0.,1.-q*q));}
// one column of the shape: outer edge, opening, and how steep each of them runs there
struct Col{vec2 o,g,os,gs;};
Col col(float x){const float e=.01;Col c;c.o=rim(x);c.g=gap(x);vec2 a=(rim(x+e)-rim(x-e))/(2.*e),b=(gap(x+e)-gap(x-e))/(2.*e);c.os=1./sqrt(1.+a*a);c.gs=1./sqrt(1.+b*b);return c;}
float body(Col c,float y){return min((y-c.o.x)*c.os.x,(c.o.y-y)*c.os.y);}
float hole(Col c,float x,float y){if(x<A||x>B)return -length(vec2(x<A?A-x:x-B,y-c.g.x));return min((y-c.g.x)*c.gs.x,(c.g.y-y)*c.gs.y);}
float bulge(float x,float y){return sqrt(max(0.,.5776-min(x*x*.62+(y-.02)*(y-.02),.5625)));}
float base(Col c,float x,float y){float w=max(body(c,y),0.);return bulge(x,y)*.62*ramp(0.,.24,w)+bevel(w,.17)*.9;}
float high(Col c,float x,float y){
  if(part==2)return base(c,x,y)-.06;
  float w=max(body(c,y),0.);
  if(part==3){float r=length(vec2(x*.86,y-.02));return bulge(x,y)*.5*ramp(0.,.24,w)+bevel(w,.17)*.8-.030*exp(-pow((r-.34)/.022,2.))-.022*exp(-pow((r-.17)/.020,2.));}
  float h=base(c,x,y)+bevel(max(-hole(c,x,y),0.),.075)*.85;
  float crease=c.g.x-(.085+.075*t)*pow(clamp(1.-x*x/1.0404,0.,1.),.6),fold=c.g.y+(.080+.02*t)*pow(clamp(1.-x*x/.9025,0.,1.),.6);
  h-=.050*(1.-.72*ramp(.2,.8,t))*exp(-pow((y-crease)/(.024+.016*t),2.))*(1.-ramp(.72,1.,abs(x)))*ramp(.02,.10,w);
  h-=.022*exp(-pow((y-fold)/.027,2.))*(1.-ramp(.55,.92,abs(x)))*ramp(.02,.10,w);
  return h+.010*noise(vec2(x*2.1+9.,y*2.6+4.))*ramp(0.,.12,w);
}
`;
const VERTEX = SHAPE + `in vec2 at; out vec2 p; out vec3 w;
void main(){
  float x=mix(XI,XO,.5-.5*cos(PI*at.x)),v=.5-.5*cos(PI*at.y); Col c=col(x); vec2 g=clamp(c.g,c.o.x,c.o.y);
  float y=part==0?mix(c.o.x,g.x,v):part==1?mix(g.y,c.o.y,v):mix(c.o.x,c.o.y,v),z=high(c,x,y);
  p=vec2(x,y); w=turn*vec3(x,-y,(part==3?-z:z)-.2);
  float far=D-w.z; gl_Position=vec4(w.x*(D-.25)/1.5,w.y*(D-.25),-w.z*.5*far,far);
}`;
const FRAGMENT = SHAPE + `in vec2 p; in vec3 w; out vec4 color;
uniform vec2 look; uniform float wide; uniform sampler2D iris,pupil,gloss;
// a black studio with soft boxes, as polished metal shows it
float studio(vec3 r,float bend){
  float up=atan(r.y,length(r.xz)+1e-6)/(PI/2.)+bend,side=atan(r.x,r.z)/PI;
  float sky=ramp(.02,.16,up)*(1.-.86*ramp(.17,.52,up)),roof=ramp(.70,.78,up)*(1.-ramp(.90,.98,up))*.95,ground=.20*ramp(.02,.55,-up)+.42*ramp(.50,.62,-up)*(1.-ramp(.70,.86,-up));
  float left=ramp(-.52,-.44,side)*(1.-ramp(-.33,-.24,side))*ramp(-.30,.1,up)*.8,right=ramp(.60,.66,side)*(1.-ramp(.80,.88,side))*.45;
  return clamp(.025+sky*.98+roof+ground+left+right,0.,1.15);
}
vec4 pick(sampler2D m,vec2 q){vec2 u=q*.5+.5;return any(lessThan(u,vec2(0)))||any(greaterThan(u,vec2(1)))?vec4(0):texture(m,u);}
void main(){
  float x=p.x,y=p.y; vec3 eye=normalize(vec3(0,0,D)-w); Col c=col(x);
  if(part==2){
    vec3 v=eye*turn; vec2 slide=vec2(v.x,-v.y)/max(v.z,.25),mid=vec2(look.x*.144,.019+look.y*.081);
    float r=length(vec2(x*.8,y-.02))/.6,n=sqrt(max(0.,1.-min(r*r,1.))),l=.055+.20*pow(n,1.5)*(.7-.35*y)+.11*exp(-pow((length(p-mid)-.50)/.13,2.));
    // the iris lies under the cornea and the pupil deeper still, so they shift against each other as it turns
    vec2 q=(p-slide*.10-mid)/.755; vec4 i=pick(iris,q); l=mix(l,i.r,i.a); i=pick(pupil,(p-slide*.15-mid)/(.755*wide)); l=mix(l,i.r,i.a);
    i=pick(gloss,vec2(x/1.5,y)+vec2(look.x*.03,look.y*.025)+slide*vec2(.10,.16)); l=mix(l,i.r,i.a);
    vec2 o=(p-mid)/.51; float k=dot(o,o); if(k<1.){vec3 m=turn*normalize(vec3(o.x*.75,-o.y*.75,1.));l+=studio(reflect(-eye,m),0.)*(.05+.5*pow(1.-max(dot(m,eye),0.),4.))*(1.-ramp(.8,1.,k));}
    float inside=max(hole(c,x,y),0.),shade=max(exp(-max(y-c.g.x,0.)/(.055+.05*t))*.92,exp(-inside/.03)*.75);
    color=vec4(vec3(clamp(l,0.,1.)*(1.-shade)),1); return;
  }
  const float e=.011; Col a=col(x-e),b=col(x+e);
  vec2 g=vec2(high(b,x+e,y)-high(a,x-e,y),high(c,x,y+e)-high(c,x,y-e))/(2.*e);
  vec3 n=turn*normalize(vec3(-g.x,g.y,part==3?-1.:1.)); float l=studio(reflect(-eye,n),.05*noise(vec2(x*1.3,y*1.7)+8.)),edge=body(c,y);
  if(part<2){float h=-hole(c,x,y);l*=.35+.65*ramp(0.,.035,min(edge,h));l+=.55*exp(-pow((h-.012)/.0055,2.))*ramp(0.,.5,1.-abs(x)/1.05)*(.35+.65*ramp(-.25,.35,-y));if(x>A&&x<B)l*=1.-.9*(1.-ramp(.01,.05,t))*exp(-pow((y-c.g.x)/.010,2.));}
  else l*=.35+.65*ramp(0.,.035,edge);
  color=vec4(vec3(pow(clamp(l,0.,1.),1.08)),1);
}`;
const jewel = document.createElement("canvas"); jewel.width = WIDTH; jewel.height = HEIGHT;
const ALONG = 160, ACROSS = 36;
let gl = null, at3 = {};
/** Builds the 3D eye. False where the computer has no graphics for it: then the flat pictures are used. */
function carve() {
  gl = jewel.getContext("webgl2", { alpha: true, antialias: true, failIfMajorPerformanceCaveat: true }); if (!gl) return false;
  const program = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) { const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(program, s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(s)); }
  gl.linkProgram(program); if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(program)); gl = null; return false; }
  gl.useProgram(program);
  const spots = [], order = [];
  for (let j = 0; j <= ACROSS; j++) for (let i = 0; i <= ALONG; i++) spots.push(i / ALONG, j / ACROSS);
  for (let j = 0; j < ACROSS; j++) for (let i = 0; i < ALONG; i++) { const a = j * (ALONG + 1) + i, b = a + ALONG + 1; order.push(a, a + 1, b, b, a + 1, b + 1); }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(spots), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(order), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(program, "at"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  at3 = Object.fromEntries(["t", "turn", "part", "look", "wide", "iris", "pupil", "gloss"].map(n => [n, gl.getUniformLocation(program, n)]));
  ["iris", "pupil", "gloss"].forEach((n, i) => {
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, parts[n]); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.uniform1i(at3[n], i);
  });
  gl.enable(gl.DEPTH_TEST); gl.viewport(0, 0, WIDTH, HEIGHT); gl.clearColor(0, 0, 0, 0); return true;
}
jewel.addEventListener("webglcontextlost", e => e.preventDefault());
jewel.addEventListener("webglcontextrestored", carve);

class Eye {
  /** part: how much of the full size it is drawn in; small pictures on the page need less */
  constructor(part = 1) { this.out = plane(); this.lid = plane(); this.last = ""; this.size(part); }
  size(part) { this.part = gl ? part : 1; this.out.canvas.width = Math.round(WIDTH * this.part); this.out.canvas.height = Math.round(HEIGHT * this.part); this.last = ""; }
  /** open 0..1, look -1..1, pupil about 1; yaw and pitch turn the whole eye */
  draw(open, lookX = 0, lookY = 0, pupil = 1, yaw = 0, pitch = 0) {
    const state = [open.toFixed(4), lookX.toFixed(3), lookY.toFixed(3), pupil.toFixed(3), yaw.toFixed(4), pitch.toFixed(4)].join();
    if (state === this.last) return this.out.canvas;
    if (gl) {
      if (gl.isContextLost()) return this.out.canvas;
      const a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(pitch), d = Math.sin(pitch), o = this.out, w = o.canvas.width, h = o.canvas.height; this.last = state;
      gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.uniform1f(at3.t, clamp(open, 0, 1.06)); gl.uniform2f(at3.look, lookX, lookY); gl.uniform1f(at3.wide, pupil);
      gl.uniformMatrix3fv(at3.turn, false, [a, b * d, -b * c, 0, c, d, b, -a * d, a * c]);
      for (let i = 0; i < 4; i++) { gl.uniform1i(at3.part, i); gl.drawElements(gl.TRIANGLES, ALONG * ACROSS * 6, gl.UNSIGNED_SHORT, 0); }
      o.globalCompositeOperation = "copy"; o.drawImage(jewel, 0, HEIGHT - h, w, h, 0, 0, w, h); return o.canvas;
    }
    this.last = state;
    const at = clamp(open) * (FRAMES - 1), i = Math.floor(at), part = at - i, l = this.lid, g = this.out;
    // Two frames added up by their share is the exact frame in between.
    l.globalCompositeOperation = "copy"; l.globalAlpha = 1 - part; l.drawImage(lids[i], 0, 0, WIDTH, HEIGHT);
    if (part > 0) { l.globalCompositeOperation = "lighter"; l.globalAlpha = part; l.drawImage(lids[i + 1], 0, 0, WIDTH, HEIGHT); }
    g.globalCompositeOperation = "source-over"; g.clearRect(0, 0, WIDTH, HEIGHT);
    if (at > .375) {
      const x = WIDTH / 2 + lookX * 46 * K, y = 326 * K + lookY * 26 * K, p = LENS * pupil;
      g.drawImage(parts.ball, 0, 0, WIDTH, HEIGHT);
      g.globalCompositeOperation = "source-atop";
      g.drawImage(parts.iris, x - LENS / 2, y - LENS / 2, LENS, LENS);
      g.drawImage(parts.pupil, x - p / 2, y - p / 2, p, p);
      g.drawImage(parts.gloss, lookX * 14 * K, lookY * 8 * K, WIDTH, HEIGHT);
      g.globalCompositeOperation = "source-over";
    }
    g.drawImage(l.canvas, 0, 0);
    return g.canvas;
  }
}

/** Lids on a spring, a gaze that follows, and blinks. */
class Motion {
  constructor() { Object.assign(this, { open: 0, speed: 0, x: 0, y: 0, pupil: 1, wide: 0, blink: 1, next: 4, time: 0, wander: [0, 0], turn: 0, spin: 0, spun: 0, tip: 0, held: false, lean: 0, nod: 0 }); }
  step(dt, target, look, focus = 1, stiff = 90) {
    this.time += dt;
    const damp = stiff > 300 ? 34 : 2 * Math.sqrt(stiff);
    for (let left = dt; left > 0; left -= .004) {
      const s = Math.min(left, .004);
      this.speed += ((target - this.open) * stiff - this.speed * damp) * s; this.open += this.speed * s;
      this.wide += ((focus + .025 * Math.sin(this.time * 1.1) - this.pupil) * 70 - this.wide * 9) * s; this.pupil += this.wide * s;
    }
    this.blink = 1;
    if (target > .3 && stiff < 300 && this.time > this.next) {
      this.blink = Math.abs((this.time - this.next) / .1 - 1);
      if (this.time > this.next + .2) { this.blink = 1; this.next = this.time + 2.5 + Math.random() * 4.5; }
    }
    if (!look) {
      // Nobody moves the mouse: it looks around by itself.
      if (this.time > this.turn) { this.turn = this.time + 1.2 + Math.random() * 2.6; this.wander = Math.random() < .35 ? [0, 0] : [(Math.random() - .5) * 1.5, (Math.random() - .5) * .8]; }
      look = this.wander;
    }
    if (!this.held) {
      this.spin += this.spun * dt; this.spun *= Math.exp(-dt * 2.4); this.tip *= Math.exp(-dt * 3);
      if (Math.abs(this.spun) < 2.2) this.spin += (Math.round(this.spin / 6.2832) * 6.2832 - this.spin) * (1 - Math.exp(-dt * 2.6));
    }
    const f = 1 - Math.exp(-dt * (stiff > 300 ? 40 : 8));
    this.x += (clamp(look[0], -1, 1) - this.x) * f; this.y += (clamp(look[1], -1, 1) - this.y) * f;
  }
  /** One full turn, to the side it was pushed from. */
  whirl(way = 1) { this.spun = way * 15.5; }
  paint(eye) { return eye.draw(this.open * this.blink, this.x, this.y, clamp(this.pupil, .6, 1.4), this.x * .5 + .07 * Math.sin(this.time * .7) + this.spin + this.lean, this.y * .32 + .04 * Math.sin(this.time * .9) + this.tip + this.nod); }
}

const mouse = { x: 0, y: 0, at: -1e9 };
addEventListener("pointermove", e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.at = performance.now(); }, { passive: true });
const gaze = (cx, cy) => performance.now() - mouse.at < 5000 ? [(mouse.x - cx) / Math.min(innerWidth * .42, 520), (mouse.y - cy) / 300] : null;

/** Runs draw(dt) only while the element is on the screen; once, when the visitor wants no motion. */
function whileSeen(el, draw) {
  let on = false, last = 0;
  const tick = now => { if (!on) return; const dt = Math.min(.05, (now - last) / 1000); last = now; draw(dt); requestAnimationFrame(tick); };
  if (calm.matches) { draw(0); addEventListener("resize", () => draw(0)); return; }
  new IntersectionObserver(([e]) => { if (e.isIntersecting === on) return; on = e.isIntersecting; if (on) { last = performance.now(); requestAnimationFrame(tick); } }).observe(el);
}
function fit(canvas, ctx) {
  const d = Math.min(devicePixelRatio, 2), w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
  ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, w, h);
  return [w, h];
}

// ---- the room: stars, rays of the iris, the ring and the lights that run on it ----
const room = document.getElementById("room"), rg = room.getContext("2d"), seat = document.getElementById("eye");
const stars = Array.from({ length: 150 }, () => [Math.random(), Math.random(), Math.random() ** 3, Math.random() * 6.28]);
const halo = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 10; i++) { const f = i / 10; r.addColorStop(f, `rgba(255,255,255,${clamp((Math.exp(-f * f * 3.2) - .0408) / .9592)})`); } g.fillStyle = r; g.fillRect(0, 0, 128, 128); return c; })();
const rays = (() => {
  const c = document.createElement("canvas"), R = 700; c.width = c.height = R * 2;
  const g = c.getContext("2d"); g.translate(R, R);
  for (let i = 0; i < 420; i++) {
    const a = i / 420 * 6.283 + Math.random() * .02, from = R * (.3 + Math.random() * .12), to = R * (.5 + Math.random() ** 2 * .5), s = Math.random();
    const l = g.createLinearGradient(Math.cos(a) * from, Math.sin(a) * from, Math.cos(a) * to, Math.sin(a) * to);
    l.addColorStop(0, "rgba(255,255,255,0)"); l.addColorStop(.25, `rgba(255,255,255,${.05 + .2 * s * s})`); l.addColorStop(1, "rgba(255,255,255,0)");
    g.strokeStyle = l; g.lineWidth = .6 + 1.6 * s * s; g.beginPath(); g.moveTo(Math.cos(a) * from, Math.sin(a) * from); g.lineTo(Math.cos(a + .03) * to, Math.sin(a + .03) * to); g.stroke();
  }
  return c;
})();
const glow = (g, x, y, size, alpha) => { if (alpha > .004) { g.globalAlpha = clamp(alpha); g.drawImage(halo, x - size / 2, y - size / 2, size, size); g.globalAlpha = 1; } };

const hero = new Eye(), motion = new Motion();
let ready = false, rush = 0, age = 0, awake = 0, along = 0, pace = .35, shine = 0, alert = false, fright = 0, slow = 0, darts = [0, 0], dartAt = 0;

function ring(g, front, cx, cy, size, open) {
  const wide = size * .597, tall = size * .171, X = a => cx + Math.sin(a) * wide, Y = a => cy + size * .009 + Math.cos(a) * tall - Math.sin(a) * wide * .15;
  for (let i = 0; i < 48; i++) {
    const from = (front ? -.5 : .5) * Math.PI + Math.PI * i / 48, to = from + Math.PI / 48, mid = (from + to) / 2;
    const back = Math.abs(Math.atan2(Math.sin(mid), Math.cos(mid))) / Math.PI, there = clamp((open * 1.15 - back) * 8), near = (Math.cos(mid) + 1) / 2;
    g.lineWidth = .9 + .8 * near; g.strokeStyle = `rgba(246,246,247,${(.1 + (.42 + .38 * shine) * near * near) * there})`;
    g.beginPath(); g.moveTo(X(from), Y(from)); g.lineTo(X(to), Y(to)); g.stroke();
  }
  for (let n = 0; n < 3; n++) {
    const head = -along + n * Math.PI * 2 / 3, tail = .16 + pace * .14;
    for (let i = 21; i >= 0; i--) {
      const a = head + tail * i / 21, deep = Math.cos(a);
      if (deep >= 0 !== front) continue;
      const near = (deep + 1) / 2, fade = (1 - i / 22) ** 2 * (.35 + .65 * near) * open, dot = (1.7 + 2.2 * near) * (1 - .6 * i / 21);
      g.strokeStyle = g.fillStyle = `rgba(246,246,247,${fade})`;
      if (!i) { glow(g, X(a), Y(a), dot * 16, (.4 + .45 * shine) * fade); g.beginPath(); g.arc(X(a), Y(a), dot / 2, 0, 7); g.fill(); }
      else { const b = a - tail / 21; g.lineWidth = dot * .8; g.beginPath(); g.moveTo(X(a), Y(a)); g.lineTo(X(b), Y(b)); g.stroke(); }
    }
  }
}

function paintRoom(dt) {
  const still = calm.matches, [w, h] = fit(room, rg), at = seat.getBoundingClientRect(), top = room.getBoundingClientRect().top;
  const cx = at.left + at.width / 2, cy = at.top - top + at.height * .51, size = at.width;
  age += dt; if (ready) awake += dt;
  // A slow computer gets a smaller eye before it gets a stuttering one.
  if (ready && gl && !still) { slow = dt > .026 ? slow + 1 : Math.max(0, slow - 1); if (slow > 30 && hero.part > .4) { hero.size(hero.part - .25); slow = 0; } }
  const gone = clamp(-top / (h * .62)), opened = still ? 1 : easeOut((age - .15) / 1.3);
  if (still) { if (ready) { motion.open = .62; } }
  else {
    fright = Math.max(0, fright - dt);
    if (fright && age > dartAt) { dartAt = age + .09 + Math.random() * .2; darts = [(Math.random() - .5) * 1.7, (Math.random() - .5) * .8]; }
    // Shut until its pictures are here, then it wakes. It shuts again as the page leaves it.
    const target = awake < .5 ? .01 : fright ? 1 : (alert ? .86 : .62) * (1 - gone) + .01;
    motion.step(dt, target, fright ? darts : gaze(cx, cy + top), alert || fright ? .8 : 1, fright ? 900 : awake < 1.6 ? 60 : 90);
    motion.lean = gone * 1.5 + rush * .12; motion.nod = -gone * .55 - rush * .1;
    pace += ((fright ? 7.5 : alert ? 2.2 : .35) - pace) * (1 - Math.exp(-dt * 2.6)); shine += ((alert || fright ? 1 : 0) - shine) * (1 - Math.exp(-dt * 5)); along += (pace + Math.abs(rush) * 1.6) * dt;
    room.parentElement.style.setProperty("--sheen", (motion.y * 7 + motion.x * 4).toFixed(1) + "%");
  }
  const lit = clamp(motion.open * motion.blink / .62, 0, 1.4);
  glow(rg, cx, cy, size * 2.1, .045 + .03 * lit);
  rg.save(); rg.translate(cx, cy); rg.rotate(along * .05); rg.globalAlpha = clamp(.16 + .5 * lit + .3 * shine) * opened * .62; const r = size * (.98 + .05 * lit + .05 * shine); rg.drawImage(rays, -r, -r, r * 2, r * 2); rg.restore();
  for (const [sx, sy, big, off] of stars) {
    const near = .25 + .75 * big; let x = sx - (motion.x * .012 + along * .006) * near, y = sy - motion.y * .012 * near + gone * .12 * near; x -= Math.floor(x); y -= Math.floor(y);
    const s = 1 + 1.8 * big; rg.fillStyle = `rgba(246,246,247,${(.16 + .6 * big) * (.7 + .3 * Math.sin(age * (.6 + big) + off))})`; rg.beginPath(); rg.arc(x * w, y * h, s / 2, 0, 7); rg.fill();
  }
  ring(rg, false, cx, cy, size, opened);
  if (ready) {
    const shake = fright ? 5 * Math.exp(-(1.5 - fright) * 5) + .6 : 0;
    rg.globalAlpha = still ? 1 : clamp(awake / .5);
    rg.drawImage(motion.paint(hero), cx - size / 2 + shake * Math.sin(age * 83), cy - size * .34 + shake * Math.cos(age * 71), size, size / 1.5); rg.globalAlpha = 1;
  }
  ring(rg, true, cx, cy, size, opened);
}
whileSeen(room, paintRoom);
document.getElementById("download").addEventListener("pointerover", () => alert = true);
document.getElementById("download").addEventListener("pointerout", () => alert = false);
/** Lets a finger or the mouse turn an eye. A press without a pull startles it and it whirls round once. */
function turnable(el, m, startled) {
  let from = null, far = 0; el.style.touchAction = "pan-y"; el.style.cursor = "grab";
  el.addEventListener("pointerdown", e => { if (e.button) return; from = [e.clientX, e.clientY]; far = 0; el.setPointerCapture(e.pointerId); });
  el.addEventListener("pointermove", e => { if (!from || calm.matches) return; const dx = e.clientX - from[0], dy = e.clientY - from[1]; from = [e.clientX, e.clientY]; far += Math.abs(dx) + Math.abs(dy); if (far < 7) return; m.held = true; const k = 3.6 / el.clientWidth; m.spin += dx * k; m.spun = clamp(dx * k * 45, -16, 16); if (e.pointerType === "mouse") m.tip = clamp(m.tip + dy * k, -1.1, 1.1); });
  const end = e => { if (from && e.type === "pointerup" && far < 7 && !calm.matches) { const b = el.getBoundingClientRect(); m.whirl(e.clientX < b.left + b.width / 2 ? -1 : 1); startled?.(); } from = null; m.held = false; };
  el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
}
turnable(seat, motion, () => { fright = 1.5; });

// ---- pictures of the eye, nearest first: it can wake while the rest is on its way ----
const flat = () => Promise.all([...Array.from({ length: FRAMES }, (_, i) => load("lids-" + String(i).padStart(2, "0")).then(p => lids[i] = p)), load("ball").then(p => parts.ball = p)]);
Promise.all(["iris", "pupil", "gloss"].map(n => load(n).then(p => parts[n] = p))).then(() => carve() || flat()).then(() => {
  if (gl && moves) motion.spin = -2.7;
  ready = true;
  if (calm.matches) paintRoom(0);
  const one = new Eye(.5);
  for (const c of document.querySelectorAll(".steps canvas, .plans canvas")) {
    const g = c.getContext("2d"), want = +c.dataset.open, m = new Motion(); c.width = one.out.canvas.width; c.height = one.out.canvas.height;
    m.next = 2 + Math.random() * 4; turnable(c, m);
    whileSeen(c, dt => {
      if (calm.matches) m.open = want; else { const b = c.getBoundingClientRect(), come = clamp((innerHeight * .98 - b.top - b.height / 2) / (innerHeight * .42)); m.lean = -2.4 * (1 - come) ** 2; m.step(dt, want * come + .008, gaze(b.left + b.width / 2, b.top + b.height / 2)); }
      g.globalCompositeOperation = "copy"; g.drawImage(m.paint(one), 0, 0);
    });
  }
  const bed = document.getElementById("sleeper"), bg = bed.getContext("2d"), dream = new Eye(.6), m = new Motion(); let up = false, until = 0;
  bed.width = dream.out.canvas.width; bed.height = dream.out.canvas.height;
  bed.addEventListener("pointerenter", () => up = true); bed.addEventListener("pointerleave", () => up = false); turnable(bed, m, () => until = m.time + 3);
  whileSeen(bed, dt => {
    const b = bed.getBoundingClientRect(); if (!calm.matches) m.step(dt, up || m.time < until ? .6 : .012 + .012 * Math.sin(m.time * 1.5), gaze(b.left + b.width / 2, b.top + b.height / 2));
    bg.globalCompositeOperation = "copy"; bg.drawImage(m.paint(dream), 0, 0);
  });
}).catch(e => console.error("The pictures of the eye did not load", e));

// ---- the looks of the menu ----
const menu = document.getElementById("menu"), stage = document.getElementById("stage"), tabs = [...menu.querySelectorAll("[role=tab]")];
async function pick(tab, focus) {
  if (tab.getAttribute("aria-selected") === "true") { if (focus) tab.focus(); return; }
  const next = stage.querySelector(`[data-look=${tab.dataset.look}]`), at = stage.getBoundingClientRect(), x = at.left + at.width * .5, y = at.top + at.height * .405;
  if (calm.matches || !document.startViewTransition || y < 0 || y > innerHeight) return dress(tab, focus);
  next.loading = "eager"; await next.decode().catch(() => {});
  // The new look opens out of the pupil and takes the whole page with it.
  menu.classList.add("swap");
  const t = document.startViewTransition(() => dress(tab, focus)), far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  t.ready.then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${at.width * .046}px at ${x}px ${y}px)`, `circle(${at.width * .04}px at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`], offset: [0, .2, .3, 1], easing: ["ease-out", "ease-in-out", "cubic-bezier(.6,0,.2,1)"] }, { duration: 950, pseudoElement: "::view-transition-new(root)" })).catch(() => {});
  t.finished.finally(() => menu.classList.remove("swap"));
}
function dress(tab, focus) {
  menu.dataset.look = tab.dataset.look; stage.setAttribute("aria-labelledby", tab.id);
  for (const t of tabs) { const on = t === tab; t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; }
  for (const i of stage.children) { const on = i.dataset.look === tab.dataset.look; i.classList.toggle("on", on); i.setAttribute("aria-hidden", !on); if (on) i.loading = "eager"; }
  if (focus) tab.focus();
}
tabs.forEach((t, i) => {
  t.addEventListener("click", () => pick(t));
  t.addEventListener("keydown", e => { const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (by) { e.preventDefault(); pick(tabs[(i + by + tabs.length) % tabs.length], true); } });
});

// ---- from one place to another: the eye comes at you, you fall through its pupil and come out somewhere else ----
const dive = document.createElement("canvas"); dive.id = "dive"; dive.setAttribute("aria-hidden", "true"); document.body.append(dive);
const cover = dive.getContext("2d"), diver = new Eye(), sparks = Array.from({ length: 150 }, (_, i) => [i / 150 * 6.2832 + Math.random() * .04, .05 + Math.random() ** 2 * .5, .25 + .75 * Math.random()]);
let falling = false;
function streaks(w, h, r, alpha) {
  if (alpha <= 0) return; cover.lineWidth = 1.4;
  for (const [a, long, light] of sparks) { const x = Math.cos(a), y = Math.sin(a), to = r + long * r + 12; cover.strokeStyle = `rgba(246,246,248,${alpha * light})`; cover.beginPath(); cover.moveTo(w / 2 + x * r, h / 2 + y * r); cover.lineTo(w / 2 + x * to, h / 2 + y * to); cover.stroke(); }
}
function travel(go, way, target) {
  if (calm.matches) return go();
  if (falling) return; falling = true; dive.style.display = "block";
  let start, gone = false; const IN = 620, OUT = 720;
  const tick = now => {
    start ??= now; const [w, h] = fit(dive, cover), far = Math.hypot(w, h) / 2 + 4;
    if (!gone) {
      const p = Math.min(1, (now - start) / IN), fall = p ** 3.4;
      cover.fillStyle = `rgba(5,5,6,${clamp(p * 2.6)})`; cover.fillRect(0, 0, w, h);
      // Its pupil is .17 of its width and has to swallow the screen.
      const wide = Math.min(w * .5, 620) * (.55 + .45 * easeOut(p * 2)) * Math.exp(fall * Math.log(far / (Math.min(w * .5, 620) * .085)));
      if (ready) { cover.globalAlpha = clamp(p * 5); cover.drawImage(diver.draw(.35 + .65 * easeOut(p * 1.6), 0, 0, 1 + .15 * p, way * 2.6 * (1 - easeOut(p * 1.35)), 0), w / 2 - wide / 2, h / 2 - wide * .3396, wide, wide / 1.5); cover.globalAlpha = 1; }
      streaks(w, h, far * (.12 + fall), clamp((p - .45) * 1.6) * .7);
      if (p === 1) { gone = true; cover.fillStyle = "#050506"; cover.fillRect(0, 0, w, h); go(); start = performance.now() + 30; target()?.animate([{ transform: "scale(.9)" }, { transform: "none" }], { duration: OUT + 260, easing: "cubic-bezier(.16,1,.3,1)" }); }
    } else {
      const p = clamp((now - start) / OUT); if (p === 1) { dive.style.display = "none"; falling = false; return; }
      const r = far * 1.05 * (p < .5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2);
      cover.fillStyle = "#050506"; cover.beginPath(); cover.rect(0, 0, w, h); cover.arc(w / 2, h / 2, Math.max(.1, r), 0, 7, true); cover.fill(); streaks(w, h, r, .85 * (1 - p));
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
document.addEventListener("click", e => {
  const a = e.target.closest('a[href^="#"]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const to = document.getElementById(a.hash.slice(1)); if (!to) return;
  e.preventDefault();
  travel(() => { history.pushState(null, "", a.hash); to.scrollIntoView({ behavior: "instant", block: "start" }); to.tabIndex = -1; to.focus({ preventScroll: true }); }, to.getBoundingClientRect().top < 0 ? -1 : 1, () => to);
});

// ---- the two 3D scenes: fetched shortly before they are seen ----
const NAMES = ["Crystals, anchors and totems", "Small helpers that work on their own", "See the players others miss", "Light, crystals and everything that shines", "The menu, its looks and your friends", "Aim and timing for close fights", "What the world does when someone falls", "Modules you marked with the middle button"];
const soon = (el, start) => new IntersectionObserver((seen, o) => { if (seen.some(e => e.isIntersecting)) { o.disconnect(); start().catch(e => { el.closest("section").classList.add("flat"); console.error("The 3D model did not start", e); }); } }, { rootMargin: "700px" }).observe(el);
const guiStage = document.getElementById("gui-stage"), partTabs = [...document.querySelectorAll(".parts button")];
let model = null, wanted = 0;
function mark(i) {
  wanted = i; partTabs.forEach((t, n) => { t.setAttribute("aria-selected", n === i); t.tabIndex = n === i ? 0 : -1; });
  document.getElementById("gui-line").textContent = NAMES[i]; guiStage.setAttribute("aria-labelledby", "part-" + i);
}
partTabs.forEach((t, i) => {
  t.addEventListener("click", () => { mark(i); model?.show(i); });
  t.addEventListener("keydown", e => { const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (by) { e.preventDefault(); const n = partTabs[(i + by + 8) % 8]; n.focus(); n.click(); } });
});
const pictures = new Promise(done => { const look = () => ready ? done() : setTimeout(look, 60); look(); });
soon(guiStage, async () => {
  const [{ gui }] = await Promise.all([import("./depth.js"), pictures]), canvas = guiStage.querySelector("canvas");
  model = await gui(canvas, { eye: new Eye(.6), motion: new Motion(), gaze, onSection: mark, calm: () => calm.matches });
  guiStage.classList.add("ready"); if (wanted) model.show(wanted); whileSeen(canvas, model.draw);
});
const cast = document.querySelector(".cast canvas");
soon(cast, async () => {
  const { makers } = await import("./depth.js"), scene = await makers(cast, ["skins/qwestal.png"], { mouse, calm: () => calm.matches });
  whileSeen(cast, scene.draw);
});

// ---- the pictures of the effects come alive ---- without 3D, or without motion, they stay the photos they are
const photo = src => { const i = new Image(); i.src = src; return i.decode().then(() => i); };
function living(img) {
  const c = document.createElement("canvas"); c.setAttribute("role", "img"); c.setAttribute("aria-label", img.alt); c.width = img.naturalWidth; c.height = img.naturalHeight; return c;
}
const NIGHT = [[0x8f92c8, 1.5], [0xffe2c4, .75], [0xcfd4ff, 1.2]];
const EFFECTS = {
  dusk: { at: [500, 300], size: [580, 460], feet: [790, 692], scale: 9.3, above: .3, light: [[0xa79ac4, 1.7], [0xffc9a0, .9], [0xff9a70, 1.5]], lights: 3, circles: 0, glow: .8 },
  halo: { at: [14, 125], size: [386, 240], feet: [206, 342], scale: 5, zoom: 2, above: .34, light: [[0xffffff, 1.9], [0xffffff, 1.7], [0xffffff, 1.2]], lights: 0, circles: 0, glow: 0 },
  night: { at: [180, 300], size: [640, 560], feet: [488, 668], scale: 9.7, above: .36, light: NIGHT, lights: 3, circles: 3, glow: .75 },
};
if (moves) soon(document.querySelector(".dusk"), async () => {
  const names = Object.keys(EFFECTS), photos = names.map(n => document.querySelector(`#vfx img[src="img/${n}.webp"]`)); photos.forEach(i => i.loading = "eager");
  const [{ effects }, ...empty] = await Promise.all([import("./depth.js"), ...names.map(n => photo(`img/${n}-empty.webp`)), ...photos.map(i => i.decode())]);
  // They take the place of the photos only once the first picture is drawn; the place is needed before, to know what is around them.
  const all = names.map((n, i) => ({ ...EFFECTS[n], photo: photos[i], empty: empty[i], canvas: living(photos[i]) }));
  all.forEach(o => { o.canvas.hidden = true; o.photo.after(o.canvas); });
  let draws; try { draws = await effects(all, "skins/player.png", { mouse }); } catch (e) { all.forEach(o => o.canvas.remove()); throw e; }
  all.forEach((o, i) => { draws[i](0); o.canvas.hidden = false; o.photo.remove(); whileSeen(o.canvas, draws[i]); });
});

// the keyboard plays along: it runs, jumps and clicks to the same beat
if (moves) soon(document.querySelector('#vfx img[src="img/keys.webp"]'), async () => {
  const img = document.querySelector('#vfx img[src="img/keys.webp"]'); img.loading = "eager"; await Promise.all([img.decode(), document.fonts.load("500 20px Host")]);
  const c = living(img), g = c.getContext("2d"), Z = 2, keys = {}; c.width = 660 * Z; c.height = 250 * Z;
  const row = (names, x, y) => [...names].forEach((n, i) => keys[n] = [x + i * 37.3, y, 32.5, 32.5]);
  row("1234567890", 73, 49); row("QWERTYUIOP", 88.3, 86.4); row("ASDFGHJKL", 93.3, 124); row("ZXCVBNM", 115.4, 161.4);
  Object.assign(keys, { Shift: [39, 161.4, 71.5, 32.5], Space: [146, 199, 175, 32.5], left: [502, 38.5, 62.5, 76.5], right: [571.5, 38.5, 62.5, 76.5] });
  // which key, on which half beat, for how many of them
  const PLAY = [["W", 0, 7], ["A", 1, 2], ["D", 3, 2], ["A", 5, 2], ["Space", 6, 2], ["W", 8, 7], ["Shift", 8, 3], ["D", 9, 2], ["2", 11, 1], ["A", 12, 2], ["Space", 14, 2]], CLICKS = [0, 1, 2, 3, 4, 4.5, 5, 6, 8, 9, 9.5, 10, 10.5, 11, 13, 14], RIGHT = [7, 7.5, 12, 15];
  const lit = Object.fromEntries(Object.keys(keys).map(k => [k, 0])); let at = 0, last = "Space", extra = 0; const host = img.closest("figure"), done = [[], []];
  host.addEventListener("click", () => extra = .5); let age = 0, was = 0;
  const paint = dt => {
    age += dt; was = at; at = (at + dt * 6 / Math.PI * 2) % 16; extra = Math.max(0, extra - dt);
    const held = new Set(PLAY.filter(([, from, long]) => at >= from && at < from + long - .15).map(([k]) => k)), beat = t => was <= at ? t >= was && t < at : t >= was || t < at;
    for (const [k, from] of PLAY) if (beat(from)) last = k;
    [[CLICKS, "left"], [RIGHT, "right"]].forEach(([list, k], i) => { if (list.some(beat)) { lit[k] = 1.25; done[i].push(age); } done[i] = done[i].filter(t => age - t < 1); });
    g.setTransform(Z, 0, 0, Z, 0, 0); g.drawImage(img, 0, 0, 660, 250);
    g.fillStyle = "#060608"; g.fillRect(36, 20, 64, 22); g.fillStyle = "#a3a3a6"; g.font = "500 17px Host, sans-serif"; g.textAlign = "left"; g.fillText(last, 38.5, 36.5);
    // how many clicks in the last second
    for (const x of [520, 588]) g.drawImage(img, 553, 143, 28, 30, x, 143, 28, 30); g.fillStyle = "#0b0b0d"; g.font = "500 31px Host, sans-serif"; g.textAlign = "center"; g.fillText(done[0].length, 534, 169); g.fillText(done[1].length, 602, 169);
    for (const k in keys) {
      const on = held.has(k) || extra > 0; lit[k] += ((on ? 1 : 0) - lit[k]) * (1 - Math.exp(-dt * (on ? 34 : 9))); const l = Math.min(1, lit[k]); if (l < .01) continue;
      const [x, y, w, h] = keys[k], s = 1 - .07 * l, mx = x + w / 2, my = y + h / 2 + 1.2 * l, big = k === "left" || k === "right";
      const shape = () => { g.beginPath(); g.roundRect(mx - w * s / 2, my - h * s / 2, w * s, h * s, big ? 17 : 8); g.fill(); };
      if (!big) { g.fillStyle = "#1d1d20"; g.beginPath(); g.roundRect(x - 1, y - 1, w + 2, h + 2, 8); g.fill(); g.shadowColor = `rgba(255,255,255,${.95 * l})`; g.shadowBlur = 30 * l; g.fillStyle = "#8f8f91"; shape(); g.shadowBlur = 0; g.shadowColor = "transparent"; g.drawImage(img, x, y, w, h, mx - w * s / 2, my - h * s / 2, w * s, h * s); }
      // the key turns white and what is written on it stays dark
      const v = Math.round(112 * l); g.globalCompositeOperation = "color-dodge"; g.fillStyle = `rgb(${v},${v},${v})`; shape(); g.globalCompositeOperation = "source-over";
    }
  };
  paint(0); img.replaceWith(c); whileSeen(c, paint);
});

const nav = document.querySelector("nav"), links = [...nav.querySelectorAll(".links a")], places = links.map(a => document.getElementById(a.hash.slice(1)));
const spot = document.createElement("i"); spot.className = "spot"; document.body.append(spot);
function over() {
  nav.style.setProperty("--read", clamp(scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)));
  nav.classList.toggle("over", scrollY > innerHeight * .75);
  let here = -1; places.forEach((p, i) => { if (p.getBoundingClientRect().top < innerHeight * .45) here = i; });
  links.forEach((a, i) => i === here ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current"));
  const b = links[here]?.getBoundingClientRect(); spot.style.opacity = b?.width ? 1 : 0; if (b?.width) spot.style.transform = `translateX(${b.left + b.width / 2}px)`;
}

// ---- everything opens the way the eye does, while it comes up the page ----
const openers = moves ? [...document.querySelectorAll(".head, #makers .wrap, .trio figure, .looks, .parts, .steps li, .plans article, .log article, .cast, footer")] : [];
// It opens on the way down, and again when you come back down to it.
const opened = new IntersectionObserver(seen => { for (const e of seen) { if (e.isIntersecting) e.target.classList.add("seen"); else if (e.boundingClientRect.top > innerHeight * .86) e.target.classList.remove("seen"); } }, { rootMargin: "0px 0px -14% 0px", threshold: [0, .05] });
// Titles stand up letter by letter. A reader hears them whole.
if (moves) for (const h of document.querySelectorAll("h2")) {
  const words = h.textContent.split(" "); let n = 0; h.setAttribute("aria-label", h.textContent); h.textContent = "";
  words.forEach((word, i) => { const w = document.createElement("span"); w.className = "word"; w.setAttribute("aria-hidden", "true"); for (const c of word) { const l = document.createElement("span"); l.className = "ch"; l.textContent = c; l.style.setProperty("--c", n++); w.append(l); } if (i) h.append(" "); h.append(w); });
}
for (const el of openers) { el.classList.add("shut"); opened.observe(el); }
document.querySelectorAll(".parts button, .looks button, .log li, .plans article").forEach(el => el.style.setProperty("--i", [...el.parentElement.children].indexOf(el)));
// These follow the scroll itself, forward and back.
const follow = moves ? [[guiStage, .98, .5], [stage, .98, .5], [document.querySelector(".dusk"), 1, 1.6]] : [];
let asked = false, wasAt = scrollY, wasWhen = 0;
function scrolled(now) {
  asked = false; over();
  const tops = follow.map(([el]) => el.getBoundingClientRect().top);
  follow.forEach(([el, from, way], i) => { const p = clamp((innerHeight * from - tops[i]) / (innerHeight * way)); el.style.setProperty("--p", p.toFixed(4)); el.classList.toggle("whole", p === 1); });
  const dt = Math.max(8, now - wasWhen); if (dt < 200) rush += (clamp((scrollY - wasAt) / dt / 2.2, -2.5, 2.5) - rush) * .35; wasAt = scrollY; wasWhen = now;
}
const ask = () => { if (!asked) { asked = true; requestAnimationFrame(scrolled); } };
addEventListener("scroll", ask, { passive: true }); addEventListener("resize", ask); addEventListener("load", ask); scrolled(0);
if (moves) setInterval(() => { if (Math.abs(rush) > .002 && performance.now() - wasWhen > 40) rush *= .8; }, 40);

// ---- every press: the button gives way, and an iris bursts open under the finger ----
const PRESS = "a, button", SOFT = "figure, .stage, h1, h2, .log article, .steps li, .cast, footer, #eye, #gui-stage";
function burst(x, y, el) {
  const i = document.createElement("i"), b = el.getBoundingClientRect(), light = el.matches(".metal, .parts [aria-selected=true]");
  i.className = "burst"; i.setAttribute("aria-hidden", "true"); i.style.cssText = `left:${x}px;top:${y}px;color:${getComputedStyle(el.closest("section") || document.body).color};--size:${clamp(b.width * 1.3, 130, 260)}px`;
  document.body.append(i); i.onanimationend = e => { if (e.target === i) i.remove(); };
  // and a wave of light runs through the button itself
  const wave = document.createElement("span"); wave.className = "wave"; wave.setAttribute("aria-hidden", "true"); wave.style.cssText = `--x:${x - b.left}px;--y:${y - b.top}px;color:${light ? "#0e0e10" : "currentColor"}`;
  if (el.matches(".metal, .glass, .parts button")) { el.append(wave); wave.onanimationend = () => wave.remove(); }
}
if (moves) {
  let held = null;
  const let_go = () => { if (!held) return; const el = held; held = null; el.animate([{ scale: .93 }, { scale: 1.045, offset: .38 }, { scale: .988, offset: .68 }, { scale: 1 }], { duration: 520, easing: "ease-out" }); el.classList.remove("held"); };
  addEventListener("pointerdown", e => { const el = e.button === 0 && e.target.closest?.(PRESS); if (!el) return; let_go(); held = el; el.classList.add("held"); burst(e.clientX, e.clientY, el); }, { passive: true });
  for (const end of ["pointerup", "pointercancel", "blur"]) addEventListener(end, let_go);
  // What is not a button answers too: pictures sink where they are touched, titles hop, a name turns over, the lines of an update run.
  addEventListener("click", e => {
    if (!e.detail || e.target.closest(PRESS)) return; const el = e.target.closest(SOFT); if (!el) return; burst(e.clientX, e.clientY, el);
    const spring = "cubic-bezier(.16,1,.3,1)", row = (list, move) => list.forEach((l, i) => l.animate(move, { duration: 620, delay: i * 26, easing: "ease-out" })), b = el.getBoundingClientRect(), x = (e.clientX - b.left) / b.width - .5, y = (e.clientY - b.top) / b.height - .5;
    if (el.matches("figure, .stage")) (el.querySelector("img.on") ?? el.querySelector("img, canvas")).animate([{ transform: `perspective(900px) rotateX(${-y * 34}deg) rotateY(${x * 34}deg) scale(.92)`, offset: .22, easing: "ease-out" }, { transform: `perspective(900px) rotateX(${y * 9}deg) rotateY(${-x * 9}deg) scale(1.025)`, offset: .58 }, { transform: "none" }], { duration: 760 });
    else if (el.matches("h2")) row([...el.querySelectorAll(".ch")], [{ transform: "none" }, { transform: "perspective(500px) translateY(-.38em) rotateX(38deg)", offset: .35 }, { transform: "translateY(.05em)", offset: .7 }, { transform: "none" }]);
    else if (el.matches("h1")) el.animate([{ transform: "perspective(900px) rotateX(0)" }, { transform: "perspective(900px) rotateX(360deg)" }], { duration: 1100, easing: spring });
    else if (el.matches(".log article")) row([...el.querySelectorAll("li")], [{ transform: "none" }, { transform: "translateX(16px)", offset: .35 }, { transform: "none" }]);
    if (e.target.matches(".cast p, footer .name")) e.target.animate([{ transform: "perspective(900px) rotateY(0)" }, { transform: "perspective(900px) rotateY(360deg)" }], { duration: 1100, easing: spring });
  });
  // Pictures lean towards the mouse.
  for (const el of document.querySelectorAll("figure, .stage")) {
    el.addEventListener("pointermove", e => { if (e.pointerType !== "mouse") return; const b = el.getBoundingClientRect(); el.style.setProperty("--ry", ((e.clientX - b.left) / b.width - .5) * 9 + "deg"); el.style.setProperty("--rx", ((e.clientY - b.top) / b.height - .5) * -9 + "deg"); });
    el.addEventListener("pointerleave", () => { el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg"); });
  }
  // From the keyboard there is no finger: it opens in the middle.
  addEventListener("click", e => { const el = e.detail === 0 && e.target.closest?.(PRESS); if (!el) return; const b = el.getBoundingClientRect(); held = el; burst(b.left + b.width / 2, b.top + b.height / 2, el); let_go(); }, true);
}
