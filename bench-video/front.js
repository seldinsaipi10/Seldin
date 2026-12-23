'use strict';
// In-process adapter for a dedicated cluster_render_client.js instance.
// Input: decoded, tightly packed 640x480 I420 frames with monotonic capture times.
const W=640,H=480,Y=W*H,SIZE=Y*3/2;
function atlas(src,format='I420'){
  if(!Buffer.isBuffer(src)||src.length!==SIZE||!['I420','NV12'].includes(format)) throw Error('Invalid 640x480 frame');
  const out=Buffer.alloc(SIZE);
  src.copy(out,0,0,Y);
  for(let i=0;i<H/2;i++){
    if(format==='NV12'){
      const row=Y+i*W;
      for(let j=0;j<W/2;j++){
        out[row+j]=src[row+2*j];out[row+W/2+j]=src[row+2*j+1];
      }
      continue;
    }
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
  let now=-Infinity,stateAt=-Infinity,layout=null;
  function status(state){
    if(closed)return false;
    let t;
    try{t=clock();}catch(e){stop();return false;}
    if(!Number.isFinite(t)||t<now||!state||!Number.isFinite(state.at)||
       state.at<stateAt||state.at>t||t-state.at>=150||
       state.gear!=='P'||state.speedKmh!==0){stop();return false;}
    now=t;stateAt=state.at;
    return true;
  }
  function push(frame,state){
    if(!status(state))return false;
    const m=/(?:^|,)map:(\d+)x(\d+)(?:,|$)/.exec(client.targets);
    const fresh=t=>Number.isFinite(t)&&now>=t&&now-t<150;
    if(client.ready!==true||client.backend!=='id7'||client.quarantine||!m||
       +m[1]<W||+m[2]<H||+m[1]>1920||+m[2]>720||
       (layout!==null&&layout!==client.targets)){stop();return false;}
    if(
       !frame||frame.view!=='front'||!fresh(frame.at)||frame.at<=last||
       !['I420','NV12'].includes(frame.format)||frame.width!==W||frame.height!==H||
       !Buffer.isBuffer(frame.data)||frame.data.length!==SIZE){
      clear();return false;
    }
    try{
      layout=client.targets;
      if(ref===null)ref=client.video({target:'map',x:2*Math.floor((+m[1]-W)/4),
        y:2*Math.floor((+m[2]-H)/4),w:W,h:H,vw:W,vh:H,stall_ms:150,
        contend:0,yield:1,guide_hold:1});
      if(closed){clear();return false;}
      if(!Number.isSafeInteger(ref)||ref<=0){ref=null;stop();return false;}
      const bytes=atlas(frame.data,frame.format);
      if(!status(state)||!fresh(frame.at)){clear();return false;}
      if(!client.frame(ref,bytes,++seq)||closed){stop();return false;}
      if(!status(state)||!fresh(frame.at)){clear();return false;}
      last=frame.at;
      clearTimeout(timer);timer=setTimeout(clear,Math.max(1,150-Math.max(now-frame.at,now-state.at)));
      return true;
    }catch(err){stop();return false;}
  }
  return {push,status,stop};
}
module.exports={attach,atlas,SIZE};
