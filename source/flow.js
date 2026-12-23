'use strict';
// Manual answers only, never inferred from live vehicle data.
exports.states = ['MAIN','TURN_STATUS','NO_FRONT','NO_OUTPUT','TV_UNKNOWN','RX_STOPPED','RX_PENDING','VIDEO_OK','VIDEO_FAIL','HW','V1','V2','UNIDENTIFIED','OBSERVED','LIMITS','OEM','CLUSTER','RECORDER','OEM_FAIL','RENDER_FAIL','RECORDER_FAIL','INCONCLUSIVE','STREAM_REPORTED'];
exports.verdict = function(a) {
  if (a.oem === 'NO') return 'OEM_FAIL';
  if (a.cluster === 'NO') return 'RENDER_FAIL';
  if (a.oem === 'YES' && a.cluster === 'YES' && a.recorder === 'YES') return 'RECORDER_FAIL';
  if (a.oem === 'YES' && a.cluster === 'YES' && a.recorder === 'NO') return 'STREAM_REPORTED';
  return 'INCONCLUSIVE';
};
