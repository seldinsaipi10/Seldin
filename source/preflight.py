"""Offline-only G30 camera diagnostic analysis. No vehicle or network access."""
from dataclasses import dataclass, asdict
import argparse
import json
import re
import sys
from pathlib import Path

MAX_INPUT = 1024 * 1024

@dataclass(frozen=True)
class Report:
    firmware: str | None
    hw_family: str
    renderer_connected: bool
    oem_camera_working: bool | None
    recorder_request_seen: bool
    recorder_stayed_off: bool
    zero_fps_seen: bool
    no_camera_seen: bool
    front_request_denied_seen: bool
    verdict: str
    rationale: str
    native_surface: str
    release_blocked: bool = True

def inspect_text(text: str, *, oem_camera_working: bool | None = None,
                 camera_hwel: str | None = None) -> Report:
    """Parse exported text or a manual transcription, never send any commands."""
    if len(text.encode('utf-8')) > MAX_INPUT:
        raise ValueError('Input too large (max 1 MiB)')
    firmware_match = re.search(r'\bP18_\d{2}w\d{2}\.\d+-\d+-\d+\b', text, re.I)
    firmware = firmware_match.group(0) if firmware_match else None
    # HWEL must be supplied as an actual camera ECU identifier, never inferred
    # from text that might mention other vehicles or the known issue.
    hw = (camera_hwel or '').strip().upper()
    if re.fullmatch(r'0000207D(?:_\d{3}_\d{3}_\d{3})?', hw):
        family = 'ICAM2 V1 (reported identifier)'
    elif re.fullmatch(r'0000807D(?:_\d{3}_\d{3}_\d{3})?', hw):
        family = 'ICAM2 V2 (reported identifier)'
    else:
        family = 'Unknown; not confirmed'
    rates = re.findall(r'(?<![\d.,-])(\d+(?:[.,]\d+)?)\s*fps\b', text, re.I)
    renderers = re.findall(r'cluster[ \t]+renderer[ \t:=-]*(not[ \t]+connected|disconnected|connected)\b', text, re.I)
    checks = {
        'front_request_denied_seen': bool(re.search(r'\bfront view not given\b',text,re.I)),
        'renderer_connected': bool(renderers and renderers[-1].lower() == 'connected'),
        'recorder_request_seen': bool(re.search(r'\bDR_ACTIVE\b', text, re.I)),
        'recorder_stayed_off': bool(re.search(r'(?:camera\s+ECU|XView3D\s+(?:gave\s+no\s+front\s+view|shows))[^\n]*\bOFF\s*/', text, re.I)),
        'zero_fps_seen': bool(rates and all(float(v.replace(',','.')) == 0 for v in rates)),
        'no_camera_seen': bool(re.search(r'\b(?:no camera|no drive-recorder cameras(?: found)?|front view not given|the camera did not answer)\b', text, re.I)),
    }
    rejected = checks['recorder_request_seen'] and checks['recorder_stayed_off'] and checks['zero_fps_seen']
    down = re.search(r'\breceiver[ \t:=-]+(?:down|(?:is )?not running)\b',text,re.I)
    pending = re.search(r'\b(?:SIGNAL_UNFILLED|being checked|DR mode:?\s+not requested)\b',text,re.I)
    if (down or pending) and (checks['recorder_request_seen'] or checks['recorder_stayed_off'] or rates):
        verdict,reason='AMBIGUOUS_STATUS','Incomplete or mixed observations. Check each receiver snapshot separately.'
    elif down:
        verdict,reason='RECEIVER_DOWN','Recorder receiver is down. No inference about Turn View or camera hardware.'
    elif pending:
        verdict,reason='STATUS_INCOMPLETE','Camera status incomplete or recorder mode not requested. No hardware diagnosis.'
    elif len(rates)>1 and any(float(v.replace(',','.'))>0 for v in rates) and any(float(v.replace(',','.'))==0 for v in rates):
        verdict,reason='MIXED_FPS','Both stopped and positive frame rates reported. Compare a single receiver session.'
    elif rejected and oem_camera_working is True:
        verdict = 'RECORDER_MODE_NOT_APPLIED'
        reason = ('The OEM view works, but the reported recorder request leaves the ECU OFF at 0 fps. '
                  'This matches issue #43; exact camera hardware and root cause still require read-only confirmation.')
    elif rejected:
        verdict = 'RECORDER_FAILURE'
        reason = 'Recorder request, OFF state and 0 fps observed; OEM camera function is not confirmed.'
    elif checks['no_camera_seen']:
        verdict = 'CAMERA_UNAVAILABLE'
        reason = 'No usable camera reported; evidence is insufficient to identify the cause.'
    else:
        verdict = 'INSUFFICIENT_EVIDENCE'
        reason = 'No conclusive recorder fault pattern; this does not establish compatibility.'
    return Report(firmware, family, oem_camera_working=oem_camera_working,
                  verdict=verdict, rationale=reason,
                  native_surface='Unverified: requires separate bench capture of compositor metadata.',
                  **checks)

def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('file', help='Local plain-text export or transcription, not a live device')
    p.add_argument('--oem-camera', choices=['working','not-working','unknown'], default='unknown')
    p.add_argument('--camera-hwel', help='Optional camera ECU HWEL from read-only diagnostic report')
    args=p.parse_args()
    path=Path(args.file)
    # Reject device files, sockets and unexpectedly large inputs.
    if not path.is_file() or path.stat().st_size>MAX_INPUT:
        p.error('Only ordinary local files up to 1 MiB are supported.')
    with path.open('rb') as f:
        raw=f.read(MAX_INPUT+1)
    if len(raw)>MAX_INPUT:
        p.error('Input too large.')
    status={'working':True,'not-working':False,'unknown':None}[args.oem_camera]
    print(json.dumps(asdict(inspect_text(raw.decode('utf-8',errors='replace'),
        oem_camera_working=status,camera_hwel=args.camera_hwel)),indent=2))
    return 0
if __name__=='__main__':
    sys.exit(main())
