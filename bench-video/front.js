'use strict';
// In-process adapter for a dedicated cluster_render_client.js instance.
// Input: decoded, tightly packed 640x480 I420 frames with monotonic capture times.
const W=640,H=480,Y=W*H,SIZE=Y*3/2;
function atlas(src){
  if(!Buffer.isBuffer(src)||src.length!==SIZE) throw Error('Invalid I420 frame');
  const out=Buffer.alloc(SIZE);
  src.copy(out,0,0,Y);
  for(let i=0;i<H/2;i++){
    const u=Y+i*W/2,v=u+Y/4;
    src.copy(out,Y+i*W,u,u+W/2);
    src.copy(out,Y+i*W+W/2,v,v+W/2);
  }
  return out;
}
function attach(client,clock){
  let ref=null,last=-Infinity,seq=0,timer=null,closed=false;
  function clear(){
    clearTimeout(timer);
    const old=ref;ref=null;
    if(old!==null){try{client.drop(old);}catch(e){stop();}}
  }
  function stop(){
    if(closed)return;
    closed=true;
    ['disconnected','refused','quarantine'].forEach(e=>client.removeListener(e,stop));
    clear();
  }
  ['disconnected','refused','quarantine'].forEach(e=>client.on(e,stop));
  function push(frame,state){
    if(closed)return false;
    const now=clock();
    if(!Number.isFinite(now)){stop();return false;}
    const m=/(?:^|,)map:(\d+)x(\d+)(?:,|$)/.exec(client.targets);
    const fresh=t=>Number.isFinite(t)&&now>=t&&now-t<=150;
    if(!client.ready||client.backend!=='id7'||client.quarantine||!m||
       +m[1]<W||+m[2]<H||+m[1]>1920||+m[2]>720||
       !state||state.gear!=='P'||state.speedKmh!==0||!fresh(state.at)||
       !frame||frame.view!=='front'||!fresh(frame.at)||frame.at<=last||
       frame.format!=='I420'||frame.width!==W||frame.height!==H||
       !Buffer.isBuffer(frame.data)||frame.data.length!==SIZE){
      clear();return false;
    }
    try{
      if(ref===null)ref=client.video({target:'map',x:2*Math.floor((+m[1]-W)/4),
        y:2*Math.floor((+m[2]-H)/4),w:W,h:H,vw:W,vh:H,stall_ms:250,
        contend:0,yield:1,guide_hold:1});
      if(closed||!Number.isSafeInteger(ref)||ref<=0){ref=null;stop();return false;}
      if(!client.frame(ref,atlas(frame.data),++seq)||closed){clear();return false;}
      last=frame.at;
      clearTimeout(timer);timer=setTimeout(clear,Math.max(1,150-Math.max(now-frame.at,now-state.at)));
      return true;
    }catch(err){stop();throw err;}
  }
  return {push,stop};
}
module.exports={attach,atlas,SIZE};
