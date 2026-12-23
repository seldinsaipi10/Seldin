'use strict';
// FrontCam diagnosis. Only own RHMI screens; no vehicle, camera or cluster requests.
// Lifecycle/RHMI API informed by MIT idrive7-apps kit/runtime/mgu.js (LICENSE).
var SDK=require('oap-sdk');
var flow=require('./flow');
var description=require('../rhmiData/application.json');
var entry=description.application.entryPoints[0].uuid;
var app=new SDK.OnlineApp();
var phase='booting', current=null, busy=false, opening=false, queued=false;
var stackRevision=0, rhmi=null, answers={}, activePromise=null;
function log(e) { console.log('FrontCam diagnosis: '+String(e&&e.message||e)); }
function running() { return phase!=='stopped'&&phase!=='failed'; }
function ensureRunning() { if(!running()) throw new Error('App not running'); }
function invoke(fn) {
  return Promise.resolve().then(function(){ensureRunning();return fn();});
}
function bounded(fn,ms) {
  var timer;
  return Promise.race([invoke(fn),new Promise(function(resolve,reject){
    timer=setTimeout(function(){reject(new Error('HMI/SDK operation timed out'));},ms);
  })]).then(function(v){clearTimeout(timer);ensureRunning();return v;},
    function(e){clearTimeout(timer);throw e;});
}
function active() {
  if(!activePromise) activePromise=bounded(function(){return app.registerActive();},4000);
  return activePromise;
}
app.on('appStatusProxyReady',function(){if(running())active().catch(log);});
app.on('shutdown',function(){
  if(phase==='stopped')return;
  phase='stopped';current=null;queued=false;
  setTimeout(function(){process.exit(0);},200);
});
function open(name) {
  var revision=stackRevision;
  return bounded(function(){return rhmi.openState(name);},4000).then(function(){
    if(stackRevision===revision) current=name;
  });
}
function openEntry(uuid) {
  if(uuid!==entry||!running())return Promise.resolve();
  if(phase!=='ready'){queued=true;return Promise.resolve();}
  if(opening||busy)return Promise.resolve();
  opening=true;
  var revision=stackRevision;
  return bounded(function(){return rhmi.openEntryState(entry);},4000).then(function(){
    if(stackRevision===revision)current='MAIN';
  }).catch(log).then(function(){opening=false;});
}
app.on('entryPointExecute',openEntry);
function wire(name,source,fn) {
  var component=rhmi.getByName(name);
  if(!component||typeof component.on!=='function')throw new Error('Missing component '+name);
  component.on('action',function(){
    if(phase!=='ready'||current!==source||busy||opening)return;
    var actionRevision=stackRevision;
    busy=true;
    invoke(function(){
      if(phase==='ready'&&current===source&&actionRevision===stackRevision)return fn();
    }).catch(log).then(function(){busy=false;});
  });
}
function choose(field,val,next){
  answers[field]=val;
  return open(next||flow.verdict(answers));
}
function setup(){
  ensureRunning();
  rhmi=app.rhmiApplication;
  if(!rhmi)throw new Error('No RHMI available');
  var known=Object.create(null);
  flow.states.forEach(function(name){
    var state=rhmi.getByName(name);
    if(!state||typeof state.updateResources!=='function')throw new Error('Missing RHMI state '+name);
    if(state.getId)known[String(state.getId())]=name;
  });
  rhmi.on('applicationStackChanged',function(stack){
    if(!running())return;
    stackRevision++;
    var list=stack&&Array.isArray(stack.ROOT_APP)?stack.ROOT_APP:[];
    current=list.length?known[String(list[list.length-1])]||null:null;
    var visible=current!==null;
    invoke(function(){return visible?app.registerHmiVisible():app.unregisterHmiVisible();}).catch(log);
  });
  wire('VIDEO','MAIN',function(){
    var ok=false;
    try{
      var video=require('./front'), y=640*480;
      var src=Buffer.alloc(video.SIZE),nv=Buffer.alloc(video.SIZE);
      for(var k=0;k<y;k++)src[k]=nv[k]=(k+Math.floor(k/640))%251;
      for(var j=0;j<y/4;j++){
        var c=(j+Math.floor(j/320))%251;
        src[y+j]=nv[y+2*j]=c;src[y+y/4+j]=nv[y+2*j+1]=255-c;
      }
      var dst=video.atlas(src);
      ok=dst.length===460800&&dst.equals(video.atlas(nv,'NV12'))&&dst.slice(0,y).equals(src.slice(0,y));
      for(var i=0;ok&&i<240;i++){
        var row=y+640*i,u=y+320*i,v=u+y/4;
        ok=dst.slice(row,row+320).equals(src.slice(u,u+320))&&
          dst.slice(row+320,row+640).equals(src.slice(v,v+320));
      }
    }catch(e){log(e);}
    return open(ok?'VIDEO_OK':'VIDEO_FAIL');
  });
  wire('TURN','MAIN',function(){return open('TURN_STATUS');});
  wire('TV_DENIED','TURN_STATUS',function(){return open('NO_FRONT');});
  wire('TV_ON','TURN_STATUS',function(){return open('NO_OUTPUT');});
  wire('TV_OTHER','TURN_STATUS',function(){return open('TV_UNKNOWN');});
  wire('RX_DOWN','RECORDER',function(){return open('RX_STOPPED');});
  wire('RX_WAIT','RECORDER',function(){return open('RX_PENDING');});
  wire('COMPARE','RECORDER_FAIL',function(){return open('HW');});
  wire('HARDWARE','MAIN',function(){return open('HW');});
  wire('HW_A','HW',function(){return open('V1');});
  wire('HW_B','HW',function(){return open('V2');});
  wire('HW_C','HW',function(){return open('UNIDENTIFIED');});
  wire('REPORT','MAIN',function(){return open('OBSERVED');});
  wire('CHECK','MAIN',function(){answers={};return open('OEM');});
  wire('ABOUT','MAIN',function(){return open('LIMITS');});
  ['YES','NO','UNKNOWN'].forEach(function(v){
    wire('OEM_'+v,'OEM',function(){return choose('oem',v,'CLUSTER');});
    wire('CLUSTER_'+v,'CLUSTER',function(){return choose('cluster',v,'RECORDER');});
    wire('RECORDER_'+v,'RECORDER',function(){return choose('recorder',v);});
  });
  flow.states.forEach(function(s){
    if(s!=='MAIN'&&s!=='OEM'&&s!=='CLUSTER'&&s!=='RECORDER')wire(s+'_BACK',s,function(){return open('MAIN');});
  });
  return bounded(function(){
    return Promise.all(flow.states.map(function(name){return rhmi.getByName(name).updateResources();}));
  },4000).then(function(){
    return bounded(function(){return rhmi.mapEntryState(entry,rhmi.getByName('MAIN'));},4000);
  });
}
bounded(function(){return app.start();},12000).then(active).then(setup).then(function(){
  return bounded(function(){return app.initialized();},4000);
}).then(function(){
  ensureRunning();phase='ready';
  var last=app.getLastExecutedEntryPointUuid&&app.getLastExecutedEntryPointUuid();
  if(queued||(last===entry&&['ENTRY_POINT','BOOKMARK','LUM'].indexOf(String(app.startReason))>=0)){
    queued=false;return openEntry(entry);
  }
}).catch(function(e){
  if(phase!=='stopped'){phase='failed';current=null;queued=false;log(e);}
});
