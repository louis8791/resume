const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
const entries=all('article'), dialog=$('dialog');
all('.filters button').forEach((b,i)=>b.onclick=()=>{
 all('.filters button').forEach(t=>t.setAttribute('aria-pressed',String(t===b)));
 entries.forEach(a=>a.hidden=i!==0 && +a.dataset.group!==i);
});
all('.card').forEach(b=>b.onclick=()=>{
 const a=entries[b.dataset.i];
 $('#title').textContent=a.querySelector('h3').textContent;
 $('#date').textContent=a.querySelector('time').textContent;
 $('#desc').textContent=a.querySelector('p').textContent;
 dialog.showModal();
});
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
const {sin,cos,PI}=Math, tau=2*PI;
function sculpture(){
 const el=$('#knot'),c=el.getContext('2d'),motion=matchMedia('(prefers-reduced-motion: reduce)');
 const toggle=$('.shape'),lite=(navigator.hardwareConcurrency||8)<=4||matchMedia('(pointer:coarse)').matches;
 const rings=lite?176:256,steps=lite?36:48;
 let last=-100,angle=0,target=0,mix=0,frame,visible=false;
 function render(){
 const w=el.width,h=el.height,r=Math.min(w/7.3,h/7.5);
 c.clearRect(0,0,w,h);c.save();c.translate(w*.5,h*.495);
 c.fillStyle='#638ccb55';
 for(let x=-9;x<=9;x++)for(let y=-7;y<=7;y++)c.fillRect(x*r/2,y*r/2,2,2);
 c.rotate(-.35);
 c.strokeStyle='#6fb5ff45';c.lineWidth=1.4;
 c.beginPath();c.ellipse(0,0,3.42*r,1.25*r,0,0,tau);c.stroke();
 for(let t of [.3,3.36,5.7]){c.beginPath();c.arc(3.42*r*cos(t),1.25*r*sin(t),.038*r,0,tau);c.fillStyle='#9fefff';c.fill()}
 c.globalCompositeOperation='lighter';
 for(let j=0;j<rings;j++){
 let t=tau*j/rings,a=2*t+angle,b=3*t+.6,rad=2+.83*cos(b),x=rad*cos(a),y=rad*sin(a),z=sin(b);
 let d=-2.49*sin(b),len=Math.hypot(d,2*rad),nx=(2*rad*cos(a)+d*sin(a))/len,ny=(2*rad*sin(a)-d*cos(a))/len;
 let q=3*cos(b)/Math.hypot(len,3*cos(b));
 for(let k=0;k<steps;k++){
 let f=k*tau/steps,u=.59*cos(f),v=.59*sin(f);
 let X=x+nx*u+ny*q*v,Y=y+ny*u-nx*q*v,Z=z+v*Math.sqrt(1-q*q);
 if(mix){
 const lat=Math.asin(2*(k+.5)/steps-1),lon=t+angle*3+lat*1.4;
 X+=(2.78*cos(lat)*cos(lon)-X)*mix;
 Y+=(2.78*sin(lat)-Y)*mix;
 Z+=(1.55*cos(lat)*sin(lon)-Z)*mix;
 }
 let light=(Z+1.6)/3.2;
 c.fillStyle=light>.62?'#42e7fa':light>.32?'#3881ff':'#5451ee';
 c.globalAlpha=.32+.65*light;
 let s=(lite?1.55:1.2)*r*(.014+.023*light);
 c.fillRect(X*r,(Y*.91-Z*.41)*r,s,s)
 }
 }
 c.restore()
 }
 new ResizeObserver(()=>{el.width=el.clientWidth*2;el.height=el.clientHeight*2;render()}).observe(el);
 function start(){
 cancelAnimationFrame(frame);
 if(motion.matches){mix=target;angle=0;render();return}
 if(visible)frame=requestAnimationFrame(tick)
 }
 function tick(t){
 if(t-last>(mix!==target?25:lite?75:45)){
 angle=.18*sin(t/3500);
 mix+=Math.sign(target-mix)*Math.min(Math.abs(target-mix),Math.min(t-last,60)/850);
 render();last=t
 }
 frame=requestAnimationFrame(tick)
 }
 toggle.onclick=()=>{target=1-target;toggle.setAttribute('aria-pressed',String(!!target));start()};
 motion.addEventListener('change',start);
 new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;start()}).observe(el);
}
function cover(el,n){
 const c=el.getContext('2d'),ink=['#58fadd','#f6acfa','#69daff','#ffda86','#a3ffcb','#dbbeff'][n];
 let seed=173,rand=()=> (seed=seed*16807%2147483647)/2147483647;
 const line=(points,col,width=2)=>{c.strokeStyle=col;c.lineWidth=width;c.beginPath();points.forEach(([x,y])=>c.lineTo(x,y));c.stroke()};
 const dot=(x,y,r,color=ink)=>{c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,tau);c.fill()};
 let g=c.createLinearGradient(0,0,720,360);g.addColorStop(0,['#245362','#482665','#0e3867','#144e54','#133955','#322a68'][n]);g.addColorStop(1,'#0b1528');c.fillStyle=g;c.fillRect(0,0,720,360);
 for(let x=0;x<720;x+=24)for(let y=0;y<360;y+=24)dot(x,y,1.2,ink+'44');
 if(n===0){
 c.translate(360,180);c.rotate(-.19);
 for(let y=-132;y<=132;y++){c.fillStyle='rgba(170,205,226,'+(.1+rand()*.25+.22*cos(y/28))+')';c.fillRect(-272,y,544,1)}
 for(let j=0;j<3;j++){
 let x=[-189,12,136][j],y=[-72,12,-64][j],w=[120,76,92][j];
 for(let k=0;k<220;k++){let t=rand();dot(x+w*(.15+.7*t),y+40+sin(t*9)*10+rand()*18,rand()*4,'#0a182d88')}
 c.strokeStyle=ink;c.lineWidth=3;c.strokeRect(x,y,w,88)
 }
 }else if(n===1){
 for(let j=0;j<3;j++)for(let x=50;x<674;x+=8){
 let y=94+87*j,h=4+Math.abs(sin(x/37+j)*cos(x/82))*(14+rand()*32);
 line([[x,y-h],[x,y+h]],[ink,'#97acff','#78e7ed'][j],5)}
 line([[402,32],[402,328]],'#ffffff',3);dot(402,36,9,'#ffffff')
 }else if(n===2){
 for(let r=45;r<280;r+=45){c.beginPath();c.arc(360,180,r,0,tau);c.strokeStyle=ink+'55';c.stroke()}
 for(let j=0;j<90;j++)line([[360,180],[360+280*cos(-j/85),180+280*sin(-j/85)]],ink+'22',4);
 for(let j=0;j<26;j++){let x=120+rand()*480,y=rand()*310+25;line([[360,180],[x,y]],ink+'44');dot(x,y,14,ink+'33');dot(x,y,5)}
 }else if(n===3){
 c.translate(360,180);c.rotate(-.35);for(let x=-460;x<480;x+=52)line([[x,-400],[x,400]],'#457777',7);
 for(let y=-400;y<400;y+=66)line([[-480,y],[480,y]],'#457777',7);
 let pts=[[-208,0],[-104,0],[-104,-66],[52,-66],[52,66],[208,66]];line(pts,ink,8);
 for(let [x,y] of pts){dot(x,y,14);dot(x,y,8,'#144e54')}
 }else if(n===4){
 for(let j=0;j<29;j++){let x=58+21*j;for(let k=0;k<2;k++){let h=18+190*Math.exp(-(((j-10-8*k)/6)**2))+rand()*36;c.fillStyle=k?ink:'#7398ff';c.fillRect(x+8*k,308-h,7,h)}}
 }else{
 let pts=Array.from({length:52},()=>[70+rand()*580,30+rand()*300]);
 for(const a of pts)for(const b of pts)if(Math.hypot(a[0]-b[0],a[1]-b[1])<128)line([a,b],ink+'33');
 for(let [x,y] of pts){dot(x,y,16,ink+'22');dot(x,y,3+rand()*7)}
 }
}
all('.card canvas').forEach(cover);sculpture();

const fine=matchMedia('(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)');
for(const el of all('.card,.actions a')){
 const card=el.matches('.card');
 let raf;
 function clear(){
  cancelAnimationFrame(raf);
  el.style.removeProperty('transform');
  el.style.removeProperty('--spot');
 }
 el.onpointermove=e=>{
  if(!fine.matches||e.pointerType!=='mouse')return;
  cancelAnimationFrame(raf);
  raf=requestAnimationFrame(()=>{
   const rect=el.getBoundingClientRect();
   const x=(e.clientX-rect.left)/rect.width-.5,y=(e.clientY-rect.top)/rect.height-.5;
   el.style.transform=card?
    'perspective(950px) translateY(-5px) rotateX('+(-10*y)+'deg) rotateY('+(10*x)+'deg)':
    'translate('+x*14+'px,'+y*12+'px)';
   if(card)el.style.setProperty('--spot',((x+.5)*100)+'% '+((y+.5)*100)+'%');
  });
 };
 el.onpointerleave=el.onpointercancel=clear;
 fine.addEventListener('change',clear);
}
