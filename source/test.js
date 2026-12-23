'use strict';
var assert = require('assert');
var Module = require('module');
var EventEmitter = require('events');
var path = require('path');
var flow = require('./flow');
assert.equal(flow.verdict({oem:'YES',cluster:'YES',recorder:'YES'}),'RECORDER_FAIL');
assert.equal(flow.verdict({oem:'NO',cluster:'YES',recorder:'YES'}),'OEM_FAIL');
assert.equal(flow.verdict({oem:'YES',cluster:'NO',recorder:'YES'}),'RENDER_FAIL');
assert.equal(flow.verdict({oem:'YES',cluster:'YES',recorder:'NO'}),'STREAM_REPORTED');
assert.equal(flow.verdict({}),'INCONCLUSIVE');
assert.equal(flow.verdict({oem:'UNKNOWN',cluster:'YES',recorder:'YES'}),'INCONCLUSIVE');
var root=path.join(__dirname,'..','package');
var desc=require(path.join(root,'rhmiData','application.json'));
var ui=require(path.join(root,'rhmiData','uiDescriptions','ID7','uiDescription.json'));
var entry=desc.application.entryPoints[0].uuid;
var comps={},open=[],registered=0,mapped=0,instance;
Object.keys(ui.containers).forEach(function(k){
  var c=ui.containers[k];comps[c.name]=new EventEmitter();
  comps[c.name].updateResources=function(){return Promise.resolve();};
  Object.keys(c.components).forEach(function(i){comps[c.components[i].name]=new EventEmitter();});
});
class Mock extends EventEmitter {
  constructor(){super();instance=this;this.startReason='ENTRY_POINT';this.rhmiApplication=new EventEmitter();
    this.rhmiApplication.getByName=function(n){return comps[n];};
    this.rhmiApplication.mapEntryState=function(u,s){assert.equal(u,entry);assert.strictEqual(s,comps.MAIN);mapped++;return Promise.resolve();};
    this.rhmiApplication.openEntryState=function(u){assert.equal(u,entry);open.push('MAIN');return Promise.resolve();};
    this.rhmiApplication.openState=function(n){assert(comps[n]);open.push(n);return Promise.resolve();};
  }
  start(){return Promise.resolve();}
  registerActive(){registered++;return Promise.resolve();}
  registerHmiVisible(){return Promise.resolve();}
  unregisterHmiVisible(){return Promise.resolve();}
  initialized(){this.ready=true;return Promise.resolve();}
  getLastExecutedEntryPointUuid(){return entry;}
}
var original=Module._load;
Module._load=function(n){if(n==='oap-sdk')return {OnlineApp:Mock};return original.apply(this,arguments);};
require(path.join(root,'javascript','app.js'));
function settle(){return new Promise(function(r){setImmediate(r);});}
(async function() {
  await settle();
  assert(instance.ready);assert(registered);assert(mapped);assert.equal(open.pop(),'MAIN');
  comps.REPORT.emit('action'); await settle();assert.equal(open.pop(),'OBSERVED');
  comps.OBSERVED_BACK.emit('action');await settle();assert.equal(open.pop(),'MAIN');
  comps.CHECK.emit('action');await settle();assert.equal(open.pop(),'OEM');
  comps.OEM_YES.emit('action');await settle();assert.equal(open.pop(),'CLUSTER');
  comps.CLUSTER_YES.emit('action');await settle();assert.equal(open.pop(),'RECORDER');
  comps.RECORDER_YES.emit('action');await settle();assert.equal(open.pop(),'RECORDER_FAIL');
  comps.RECORDER_FAIL_BACK.emit('action');await settle();assert.equal(open.pop(),'MAIN');
  instance.emit('entryPointExecute','unexpected');await settle();assert.equal(open.length,0);
  console.log('PASS: 6 classifier cases, mocked native SDK launch, report, navigation, manual diagnosis and unknown entry rejection');
})().catch(function(e){console.error(e);process.exitCode=1;});
