/* Cascade's water power: streams, splash, drops and ripples drawn in code around the
   Water power clip (power-cascade.mp4). Everything is worked out from the clip's own time,
   so it stays in step with the flippers and can pause or restart with the video.
   paint(back, front, seconds): `back` sits behind Cascade and `front` in front, both
   square and 8% bigger than the picture on every side. Distances are in 720ths of the picture. */
window.CascadeWater=(()=>{
const P=720;
const rnd=k=>{const x=Math.sin(k*127.1)*43758.5453;return x-Math.floor(x)},cl=x=>x<0?0:x>1?1:x,ss=(a,b,x)=>{x=cl((x-a)/(b-a));return x*x*(3-2*x)};
const T0=.78,MEET=1.45,END=2.75; // flippers open, streams meet overhead, flippers drop
const arc=(u,t,k)=>{const a=Math.PI*(1-u),w=Math.sin(Math.PI*u),o=Math.sin(u*9+k*2.1-t*7)*15*w+(k-2)*9*w;return[(.5+Math.cos(a)*.358)*P+Math.cos(a)*o,(.475-Math.sin(a)*.455)*P-Math.sin(a)*o]};
const drop=(c,x,y,r,al)=>{if(al<=0)return;c.globalAlpha=al;const g=c.createRadialGradient(x-r*.3,y-r*.4,r*.1,x,y,r);g.addColorStop(0,'#f4fdff');g.addColorStop(.45,'#7fd6ff');g.addColorStop(1,'#1b82e6');c.fillStyle=g;c.beginPath();c.arc(x,y,r,0,7);c.fill();c.globalAlpha=al*.9;c.fillStyle='#fff';c.beginPath();c.arc(x-r*.35,y-r*.4,r*.22,0,7);c.fill()};
const paint=(back,front,t)=>{
 const bx=back.getContext('2d'),fx=front.getContext('2d'),Z=back.width/(P*1.16);
 for(const c of [bx,fx]){c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,back.width,back.height);c.setTransform(Z,0,0,Z,P*.08*Z,P*.08*Z);c.globalAlpha=1;c.lineCap='round';c.lineJoin='round'}
 if(t<T0||t>3.9)return;
 const grow=ss(T0,MEET,t)*.5,fade=1-ss(END,END+.45,t),slip=ss(END,END+.45,t)*.5;
 // ripples on the ground
 for(let k=0;k<4;k++){const q=(t-T0-k*.45)/1.3;if(q<=0||q>=1)continue;bx.globalAlpha=(1-q)*.75;bx.strokeStyle='#dff6ff';bx.lineWidth=5*(1-q)+1.5;bx.beginPath();bx.ellipse(.5*P,.862*P,q*.5*P,q*.075*P,0,0,7);bx.stroke()}
 // two streams rise from the flipper tips and meet over the cap
 const S=[[24,'rgba(35,130,235,.42)'],[15,'rgba(60,165,250,.75)'],[13,'rgba(130,215,255,.85)'],[8,'rgba(205,243,255,.95)'],[4,'#ffffff']];
 if(fade>0)for(let k=0;k<5;k++)for(const side of [0,1]){
  const N=44,a=slip,b=grow;if(b-a<.004)continue;const L=[],R=[];
  for(let i=0;i<=N;i++){const e=a+(b-a)*i/N,z=arc(side?1-e:e,t,k),z2=arc(side?1-e-.004:e+.004,t,k),dx=z2[0]-z[0],dy=z2[1]-z[1],m=Math.hypot(dx,dy)||1;
   const w=S[k][0]*.5*Math.min(1,.25+i/6,(N-i)/5+(b>.49?1:.1))*(.85+.15*Math.sin(e*46-t*9+k));L.push([z[0]-dy/m*w,z[1]+dx/m*w]);R.push([z[0]+dy/m*w,z[1]-dx/m*w])}
  bx.globalAlpha=fade;bx.fillStyle=S[k][1];bx.beginPath();for(const q of L.concat(R.reverse()))bx.lineTo(q[0],q[1]);bx.closePath();bx.fill()}
 // glow and spray at each flipper tip
 const on=ss(T0,T0+.25,t)*fade;
 for(const side of [0,1]){const x=(side?.858:.142)*P,y=(.475+.012*Math.sin(t*5))*P,g=fx.createRadialGradient(x,y,0,x,y,58);g.addColorStop(0,'rgba(225,248,255,.8)');g.addColorStop(.4,'rgba(95,195,255,.35)');g.addColorStop(1,'rgba(60,160,255,0)');fx.globalAlpha=on;fx.fillStyle=g;fx.fillRect(x-58,y-58,116,116)}
 for(let i=0;i<46;i++){const side=i&1,b=T0+rnd(i)*(END-T0),a=t-b;if(a<0||a>.9)continue;const d=side?1:-1,x=(side?.858:.142)*P+d*(-20+rnd(i+90)*80)*a*1.4,y=.475*P-(110+rnd(i+50)*190)*a+420*a*a;drop(fx,x,y,(3+rnd(i+20)*7)*(1-a*.5),1-ss(.6,.9,a))}
 // crown splash where the streams meet
 for(let i=0;i<30;i++){const a=t-MEET;if(a<0||a>1.15)continue;const h=-Math.PI*(.08+.84*rnd(i+200)),v=110+rnd(i+230)*230,x=.5*P+Math.cos(h)*v*a*1.25,y=.03*P+Math.sin(h)*v*a*.45+430*a*a;drop(bx,x,y,4+rnd(i+260)*8,1-ss(.75,1.15,a))}
 // the arc falls as rain when the flippers drop
 for(let i=0;i<34;i++){const a=t-END-rnd(i+300)*.25;if(a<0||a>1)continue;const z=arc(.04+.92*rnd(i+330),END,2);drop(bx,z[0],z[1]+30*a+620*a*a,4+rnd(i+360)*7,1-ss(.55,.95,a))}
 // sparkles
 for(let i=0;i<14;i++){const q=(t-T0-.3-rnd(i+400)*1.7)/.5;if(q<=0||q>=1)continue;const z=arc(rnd(i+430),t,rnd(i+460)*5),r=15*Math.sin(Math.PI*q);fx.globalAlpha=1;fx.fillStyle='#fff';fx.beginPath();for(let k=0;k<8;k++){const h=k*Math.PI/4,m=k&1?r*.2:r;fx.lineTo(z[0]+Math.cos(h)*m,z[1]+Math.sin(h)*m)}fx.fill()}
};
return {paint};
})();
