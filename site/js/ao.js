// Contact shading: darkens the creases where things meet (kerbs, doorways, under cars, feet on the ground).
// Works from the depth buffer alone, so the city is not drawn twice.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
const VS = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const AO = `varying vec2 v;uniform sampler2D tD;uniform mat4 iP,P;uniform vec2 px;uniform float near,far;
float vz(vec2 u){float d=texture2D(tD,u).r;return near*far/((far-near)*d-far);}
vec3 at(vec2 u){float z=vz(u);vec4 c=iP*vec4(u*2.-1.,0.,1.);vec3 r=c.xyz/c.w;return r*(z/r.z);}
void main(){vec3 p=at(v);float D=-p.z;if(D>140.){gl_FragColor=vec4(1.);return;}
 vec3 l=p-at(v-vec2(px.x,0.)),r=at(v+vec2(px.x,0.))-p,b=p-at(v-vec2(0.,px.y)),t=at(v+vec2(0.,px.y))-p;
 vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(b.z)<abs(t.z)?b:t));
 float R=.75+D*.018,a=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832,occ=0.;
 float s=min(R*P[1][1]*.5/D,.16);
 for(int i=0;i<12;i++){float k=(float(i)+.5)/12.,g=a+float(i)*2.39996;vec2 u=v+vec2(cos(g)*px.x/px.y,sin(g))*s*k*k;
  vec3 d=at(u)-p;float L=length(d);occ+=max(0.,dot(n,d)/(L+1e-4)-.12-D*.0012)*smoothstep(R*1.6,R*.3,L);}
 float ao=1.-occ/12.*2.1;gl_FragColor=vec4(vec3(mix(clamp(ao,0.,1.),1.,smoothstep(70.,140.,D))),1.);}`;
const MIX = `varying vec2 v;uniform sampler2D tC,tA,tD;uniform vec2 px;uniform float near,far;
float vz(vec2 u){float d=texture2D(tD,u).r;return near*far/((far-near)*d-far);}
void main(){vec4 c=texture2D(tC,v);float z=vz(v),s=0.,w=0.;for(int j=-2;j<2;j++)for(int i=-2;i<2;i++){vec2 u=v+(vec2(i,j)+.5)*px;float k=exp(-abs(vz(u)-z)*12./(1.-z*.05));s+=texture2D(tA,u).r*k;w+=k;}
 float a=w>0.?s/w:1.,l=dot(c.rgb,vec3(.3,.59,.11));a=mix(a,1.,smoothstep(.8,2.5,l)*.6);gl_FragColor=vec4(c.rgb*mix(vec3(a),vec3(1.),.10),c.a);}`;
export class ContactShade extends Pass {
  constructor(cam) { super(); this.cam = cam; const U = o => Object.fromEntries(Object.entries({ tD: null, px: new THREE.Vector2(), near: .1, far: 1, ...o }).map(([k, value]) => [k, { value }])), mk = (f, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: f, uniforms: U(u), depthTest: false, depthWrite: false });
    this.a = mk(AO, { iP: null, P: null }); this.m = mk(MIX, { tC: null, tA: null }); this.q = new FullScreenQuad(this.a); this.rt = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }); }
  setSize(w, h) { this.rt.setSize(w, h); for (const m of [this.a, this.m]) m.uniforms.px.value.set(1 / w, 1 / h); }
  render(r, out, inp) { const c = this.cam; for (const m of [this.a, this.m]) { const u = m.uniforms; u.tD.value = inp.depthTexture; u.near.value = c.near; u.far.value = c.far; } this.a.uniforms.iP.value = c.projectionMatrixInverse; this.a.uniforms.P.value = c.projectionMatrix; this.q.material = this.a; r.setRenderTarget(this.rt); this.q.render(r); this.m.uniforms.tC.value = inp.texture; this.m.uniforms.tA.value = this.rt.texture; this.q.material = this.m; r.setRenderTarget(this.renderToScreen ? null : out); this.q.render(r); }
  dispose() { this.a.dispose(); this.m.dispose(); this.rt.dispose(); this.q.dispose(); }
}
