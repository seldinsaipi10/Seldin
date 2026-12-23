'use strict';
const assert=require('assert'),EventEmitter=require('events');
const {attach,atlas,SIZE}=require(process.argv[2]||'./front');
let now=1000,active=false,dropped=0;
const client=Object.assign(new EventEmitter(),{ready:true,backend:'id7',targets:'map:1088x480,panel:1920x720',
  video(o){assert.equal(o.target,'map');assert.equal(o.x,224);assert.equal(o.y,0);assert(!o.contend&&o.yield);active=true;return 7;},
  frame(ref,b,id){assert.equal(ref,7);assert(active);assert.equal(b.length,SIZE);return true;},
  drop(ref){assert.equal(ref,7);active=false;dropped++;}
});
const s=attach(client,()=>now),p={gear:'P',speedKmh:0,at:now};
const f={view:'front',format:'I420',width:640,height:480,data:Buffer.alloc(SIZE),at:now};
assert(s.push(f,p));assert(!s.push(f,p));assert(!active);now+=5;f.at=now;
for(const bad of [{view:'rear'},{at:0},{at:now+50},{width:1},{format:'NV21'},{data:Buffer.alloc(1)}])
 assert(!s.push(Object.assign({},f,bad),p));
s.stop();
for(const bad of [{gear:'D'},{speedKmh:1},{at:0},null,{at:999}]){
 const run=attach(client,()=>now);
 assert(run.push(f,p));assert(active);
 assert(!run.status(bad===null?null:Object.assign({},p,bad)));assert(!active);
 assert(!run.push(f,p));
}
for(const event of ['disconnected','quarantine','refused']){
 const run=attach(client,()=>now);
 assert(run.push(f,p));client.emit(event);assert(!active);assert(!run.push(f,p));
}
for(const kind of ['backend','clock','layout','exception']){
 const run=attach(client,()=>{if(client.fail)throw Error('clock');return now;});
 assert(run.push(f,p));
 if(kind==='backend')client.backend='id8';
 if(kind==='layout')client.targets='map:960x480';
 if(kind==='clock')now--;
 if(kind==='exception')client.fail=true;
 assert(!run.push(Object.assign({},f,{at:now}),p));assert(!active);
 if(kind==='clock')now++;
 client.backend='id7';client.targets='map:1088x480,panel:1920x720';client.fail=false;
 assert(!run.push(f,p));
}
for(const invalid of [0,null,undefined,-1,NaN]){
 const broken=Object.assign(new EventEmitter(),{ready:true,backend:'id7',targets:'map:1088x480',video(){return invalid;},frame(){throw Error('invalid ref');}});
 const attempt=attach(broken,()=>now);
 assert(!attempt.push(f,p));assert(!attempt.push(f,p));
}
const stream=attach(client,()=>now);
let buf=Buffer.alloc(0),n=0;
process.stdin.on('data',chunk=>{
 buf=Buffer.concat([buf,chunk]);
 while(buf.length>=SIZE){
   const b=buf.slice(0,SIZE),a=atlas(b),y=640*480;
   assert(a.slice(0,y).equals(b.slice(0,y)));
   for(let j=0;j<240;j++){
     const off=y+j*640,u=y+j*320,v=u+y/4;
     assert(a.slice(off,off+320).equals(b.slice(u,u+320)));
     assert(a.slice(off+320,off+640).equals(b.slice(v,v+320)));
   }
   const nv=Buffer.from(b);
   for(let i=0;i<y/4;i++){nv[y+2*i]=b[y+i];nv[y+2*i+1]=b[y+y/4+i];}
   assert(atlas(nv,'NV12').equals(a));
   now+=67;p.at=f.at=now;f.data=n%2?nv:b;f.format=n%2?'NV12':'I420';
   assert(stream.push(f,p));n++;buf=buf.slice(SIZE);
 }
});
process.stdin.on('end',()=>{
 assert.equal(buf.length,0);assert.equal(n,45);assert(active);
 setTimeout(()=>{assert(!active);assert(dropped>=3);stream.stop();console.log('PASS: 45 frames checked in I420 and NV12, Y/U/V, centering, input guards, disconnect, timeout');},270);
});
