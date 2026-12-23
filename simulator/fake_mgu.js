'use strict';
// An intentionally limited fake MGU. No BMW software, vehicle access or network.
// Runs actual extracted application JS against an in-memory OAP/RHMI API.
const fs=require('fs'),path=require('path'),vm=require('vm'),EventEmitter=require('events'),assert=require('assert');
const pkg=path.resolve(process.argv[2]);
const desc=JSON.parse(fs.readFileSync(path.join(pkg,'rhmiData/application.json')));
const ui=JSON.parse(fs.readFileSync(path.join(pkg,'rhmiData/uiDescriptions/ID7/uiDescription.json')));
const strings=JSON.parse(fs.readFileSync(path.join(pkg,'rhmiData/variantGroups/Common/texts/de_DE.json')));
const entry=desc.application.entryPoints[0].uuid;
const flow=fs.readFileSync(path.join(pkg,'javascript/flow.js'),'utf8');
const appCode=fs.readFileSync(path.join(pkg,'javascript/app.js'),'utf8');
const cases=[];
function tick(){return new Promise(r=>setImmediate(r));}
function makeUnit(fault={}) {
  const events=[],errors=[],timers=new Map(),components={}, byId={},stateByComponent={};
  let now=0,timerId=0,app,view=null,active=false,ready=false,exited=false,mapped=false;
  const note=(type,data)=>events.push({type,data,ms:now});
  const delayed=(op,fn)=>{
    note(op);
    if(fault[op]==='reject')return Promise.reject(new Error('Simulated '+op+' failure'));
    if(fault[op]==='hang')return new Promise(()=>{});
    if(fault[op]==='late')return new Promise(r=>{timers.set(++timerId,{at:now+20000,fn:()=>r(fn())});});
    try{return Promise.resolve(fn());}catch(e){return Promise.reject(e);}
  };
  Object.entries(ui.containers).forEach(([id,c])=>{
    const comp=components[c.name]=new EventEmitter();byId[id]=c.name;
    comp.getId=()=>Number(id);
    comp.updateResources=()=>delayed('updateResources',()=>{comp.loaded=true;});
    for(const [cid,item] of Object.entries(c.components)){
      const b=components[item.name]=new EventEmitter();b.getId=()=>Number(cid);stateByComponent[item.name]=c.name;
    }
  });
  const rhmi=new EventEmitter();
  function show(n){
    if(exited)throw Error('operation after exit');
    if(n){assert(components[n]&&components[n].loaded,'screen resources have not been loaded');}
    view=n;note('screen',n);
    rhmi.emit('applicationStackChanged',n?{ROOT_APP:[components[n].getId()]}:{});
  }
  rhmi.getByName=n=>components[n]||null;
  rhmi.mapEntryState=(uuid,component)=>delayed('mapEntryState',()=>{assert.equal(uuid,entry);assert.strictEqual(component,components.MAIN);mapped=true;});
  rhmi.openEntryState=uuid=>delayed('openEntryState',()=>{assert.equal(uuid,entry);assert(mapped,'entry not mapped');show('MAIN');});
  rhmi.openState=n=>delayed('openState',()=>{assert(ready,'navigation before initialized');show(n);});
  class OnlineApp extends EventEmitter {
    constructor(){super();app=this;this.startReason=fault.startReason||'ENTRY_POINT';this.rhmiApplication=fault.noRhmi?null:rhmi;}
    start(){return delayed('start',()=>{this.emit('appStatusProxyReady');});}
    registerActive(){return delayed('registerActive',()=>{active=true;});}
    initialized(){return delayed('initialized',()=>{ready=true;});}
    registerHmiVisible(){return delayed('registerHmiVisible',()=>{});}
    unregisterHmiVisible(){return delayed('unregisterHmiVisible',()=>{});}
    getLastExecutedEntryPointUuid(){return fault.entryUuid||entry;}
  }
  const context=vm.createContext({
    Buffer,console:{log:s=>errors.push(String(s))},
    require:n=>{
      if(n==='oap-sdk')return {OnlineApp};
      if(n==='../rhmiData/application.json')return desc;
      if(n==='./front')return fault.badAtlas?{SIZE:460800,atlas:b=>b}:require(path.join(pkg,'javascript/front.js'));
      if(n==='./flow'){let m={exports:{}};vm.runInNewContext(flow,{exports:m.exports,module:m});return m.exports;}
      throw Error('Forbidden module '+n);
    },
    setTimeout:(fn,delay)=>{const id=++timerId;timers.set(id,{at:now+delay,fn});return id;},
    clearTimeout:id=>timers.delete(id),
    process:{exit:code=>{exited=true;note('exit',code);}},
  });
  vm.runInContext(appCode,context,{filename:'javascript/app.js',timeout:1000});
  async function advance(ms){now+=ms;for(const [id,t] of Array.from(timers)){if(t.at<=now){timers.delete(id);t.fn();}}await tick();}
  function press(name,allowStale=false){assert(components[name],'unknown button '+name);if(!allowStale)assert.equal(stateByComponent[name],view,'button not visible');components[name].emit('action',{});}
  return {events,errors,advance,press,stack:ids=>rhmi.emit('applicationStackChanged',{ROOT_APP:ids}),home:()=>show(null),backTo:n=>show(n),entry:uuid=>app.emit('entryPointExecute',uuid||entry),shutdown:()=>app.emit('shutdown',{}),
    get view(){return view;},get ready(){return ready;},get active(){return active;},get exited(){return exited;},get timers(){return timers.size;},count:t=>events.filter(e=>e.type===t).length};
}
async function test(name,fn){try{await fn();cases.push({name,status:'PASS'});}catch(e){cases.push({name,status:'FAIL',detail:e.message});}}
async function sequence(u,o,c,r){u.press('CHECK');await tick();u.press('OEM_'+o);await tick();u.press('CLUSTER_'+c);await tick();u.press('RECORDER_'+r);await tick();}
(async()=>{
  for(const [key,dest] of [['TV_DENIED','NO_FRONT'],['TV_ON','NO_OUTPUT'],['TV_OTHER','TV_UNKNOWN'],['RX_DOWN','RX_STOPPED'],['RX_WAIT','RX_PENDING']]){
    await test('Independent status '+key,async()=>{
      const u=makeUnit();await tick();
      for(const button of key.startsWith('TV')?['TURN']:['CHECK','OEM_YES','CLUSTER_YES']){
        u.press(button);await tick();
      }
      u.press(key);await tick();assert.equal(u.view,dest);
      u.press(dest+'_BACK');await tick();assert.equal(u.view,'MAIN');
    });
  }
  await test('Start, App-Kachel, Bericht, Sicherheit, zurueck',async()=>{
    const u=makeUnit();await tick();assert(u.ready);assert.equal(u.view,'MAIN');u.press('REPORT');await tick();assert.equal(u.view,'OBSERVED');u.press('OBSERVED_BACK');await tick();u.press('ABOUT');await tick();assert.equal(u.view,'LIMITS');u.press('LIMITS_BACK');await tick();assert.equal(u.view,'MAIN');
  });
  for(const [key,dest] of [['A','V1'],['B','V2'],['C','UNIDENTIFIED'],['BACK','MAIN']]){
    await test('Manual HWEL '+key,async()=>{
      const u=makeUnit();await tick();u.press('HARDWARE');await tick();assert.equal(u.view,'HW');
      u.press('HW_'+key);await tick();assert.equal(u.view,dest);
      if(dest!=='MAIN'){u.press(dest+'_BACK');await tick();assert.equal(u.view,'MAIN');}
    });
  }
  for(const badAtlas of [false,true]) await test('Video self-test badAtlas='+badAtlas,async()=>{
    const u=makeUnit({badAtlas});await tick();u.press('VIDEO');await tick();
    assert.equal(u.view,badAtlas?'VIDEO_FAIL':'VIDEO_OK');u.press(u.view+'_BACK');await tick();assert.equal(u.view,'MAIN');
  });
  for(const ids of [[],[1,99999],null]) await test('Ignore hidden controls '+JSON.stringify(ids),async()=>{
    const u=makeUnit();await tick();u.stack(ids);await tick();u.press('CHECK',true);await tick();assert.equal(u.count('openState'),0);
  });
  await test('0 fps -> compare hardware -> unknown -> main',async()=>{
    const u=makeUnit();await tick();await sequence(u,'YES','YES','YES');
    u.press('COMPARE');await tick();assert.equal(u.view,'HW');
    u.press('HW_C');await tick();assert.equal(u.view,'UNIDENTIFIED');
    u.press('UNIDENTIFIED_BACK');await tick();assert.equal(u.view,'MAIN');
  });
  await test('Queued input invalid after Home and immediate restore',async()=>{
    const u=makeUnit();await tick();u.press('VIDEO');u.home();u.backTo('MAIN');await tick();
    assert.equal(u.view,'MAIN');
  });
  // Each of the 27 manual input combinations against an independently written expected table.
  for(const o of ['YES','NO','UNKNOWN'])for(const c of ['YES','NO','UNKNOWN'])for(const r of ['YES','NO','UNKNOWN']){
    await test('Kamera '+o+' / Renderer '+c+' / Recorder OFF+0fps '+r,async()=>{
      const u=makeUnit();await tick();await sequence(u,o,c,r);
      let expected;
      if(o==='NO') expected='OEM_FAIL';
      else if(c==='NO') expected='RENDER_FAIL';
      else if(o==='YES'&&c==='YES') expected=({YES:'RECORDER_FAIL',NO:'STREAM_REPORTED',UNKNOWN:'INCONCLUSIVE'})[r];
      else expected='INCONCLUSIVE';
      assert.equal(u.view,expected);
    });
  }
  await test('Keine Live-Kamera-Freigabe in irgendeiner Ergebnisansicht',async()=>{
    const resultStates=['OEM_FAIL','RENDER_FAIL','RECORDER_FAIL','INCONCLUSIVE','STREAM_REPORTED'];
    for(const state of resultStates){
      const c=Object.values(ui.containers).find(c=>c.name===state);
      const text=Object.values(c.components).flatMap(x=>(x.rows||[]).map(r=>strings[r.Text?.value]||'')).join(' ');
      assert(!/Livebild aktiv|Kamera freigegeben|Live-Stream bereit/i.test(text));
    }
  });
  await test('Home: App ausblenden, erneut oeffnen',async()=>{const u=makeUnit();await tick();u.home();await tick();assert.equal(u.view,null);assert(u.count('unregisterHmiVisible'));u.entry();await tick();assert.equal(u.view,'MAIN');});
  await test('Fremde App-Kachel ignorieren',async()=>{const u=makeUnit();await tick();const n=u.count('openEntryState');u.entry('other-app');await tick();assert.equal(u.count('openEntryState'),n);});
  await test('Kaltstart ohne Kachel: keine UI ungefragt oeffnen',async()=>{const u=makeUnit({startReason:'CONFIG_STATE'});await tick();assert.equal(u.view,null);});
  await test('Doppelklick auf Kachel: hoechstens ein Oeffnen',async()=>{const u=makeUnit();await tick();let n=u.count('openEntryState');u.entry();u.entry();await tick();assert.equal(u.count('openEntryState'),n+1);});
  await test('Verspaetetes Ereignis eines unsichtbaren Menues ignorieren',async()=>{const u=makeUnit();await tick();u.press('OEM_YES',true);await tick();assert.equal(u.view,'MAIN');});
  await test('Home: verspäteten Button ignorieren',async()=>{const u=makeUnit();await tick();u.home();await tick();u.press('CHECK',true);await tick();assert.equal(u.view,null);});
  await test('SDK-Startfehler: nicht als initialisiert melden',async()=>{const u=makeUnit({start:'reject'});await tick();assert.equal(u.ready,false);assert.equal(u.view,null);});
  await test('SDK-Start haengt: nichts oeffnen, keine Folgeoperationen',async()=>{const u=makeUnit({start:'hang'});await tick();await u.advance(20000);assert.equal(u.ready,false);assert.equal(u.view,null);assert(!u.count('openEntryState'));});
  await test('RHMI fehlt: keine erfolgreiche Initialisierung melden',async()=>{const u=makeUnit({noRhmi:true});await tick();assert.equal(u.ready,false);assert.equal(u.view,null);});
  await test('Ressourcen fehlen: keine erfolgreiche Initialisierung melden',async()=>{const u=makeUnit({updateResources:'reject'});await tick();assert.equal(u.ready,false);assert.equal(u.view,null);});
  await test('Ressourcen-Timeout: keine erfolgreiche Initialisierung melden',async()=>{const u=makeUnit({updateResources:'hang'});await tick();await u.advance(6000);assert.equal(u.ready,false);assert.equal(u.view,null);});
  await test('Entry-Mapping Fehler: keine erfolgreiche Initialisierung',async()=>{const u=makeUnit({mapEntryState:'reject'});await tick();assert.equal(u.ready,false);assert.equal(u.view,null);});
  await test('Initialized Fehler: kein Oeffnen',async()=>{const u=makeUnit({initialized:'reject'});await tick();assert(!u.count('openEntryState'));});
  await test('Shutdown: keine weitere Navigation, Prozessende',async()=>{const u=makeUnit();await tick();u.shutdown();u.press('CHECK',true);u.entry();await tick();await u.advance(250);assert(u.exited);assert.equal(u.count('openState'),0);});
  await test('Shutdown waehrend Start: spaete SDK-Antwort darf nicht initialisieren',async()=>{const u=makeUnit({start:'late'});await tick();u.shutdown();await u.advance(250);await u.advance(20000);assert(u.exited);assert(!u.ready);assert(!u.count('openEntryState'));});
  await test('App-Code nutzt nur SDK, eigene Module und RHMI-Manifest',async()=>{const refs=Array.from(appCode.matchAll(/require\(['"]([^'"]+)['"]\)/g),m=>m[1]);assert.deepEqual(refs.sort(),['../rhmiData/application.json','./flow','./front','oap-sdk'].sort());assert(!/child_process|someipBuilders|icam2|cluster-render|ivi-control|writeFile|http\.request/.test(appCode));});
  console.log(JSON.stringify({emulator:'In-memory fake OAP/RHMI, no BMW firmware',version:desc.application.version,total:cases.length,passed:cases.filter(c=>c.status==='PASS').length,failed:cases.filter(c=>c.status==='FAIL').length,cases},null,2));
  process.exitCode=cases.some(c=>c.status==='FAIL')?1:0;
})().catch(e=>{console.error(e);process.exitCode=1;});
