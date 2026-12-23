import unittest
from pathlib import Path
from preflight import inspect_text
class PreflightTests(unittest.TestCase):
    def setUp(self):
        self.text=Path(__file__).with_name('g30-observations.txt').read_text()
    def test_down(self):
        r=inspect_text('Receiver down\nCamera ECU SIGNAL_UNFILLED/SIGNAL_UNFILLED/255\nDR mode: not requested\nCamera views being checked...')
        self.assertEqual(r.verdict,'RECEIVER_DOWN')
        self.assertFalse(r.recorder_stayed_off)
    def test_pending(self):
        self.assertEqual(inspect_text('SIGNAL_UNFILLED').verdict,'STATUS_INCOMPLETE')
    def test_multiple_snapshots(self):
        self.assertEqual(inspect_text(self.text+'\nReceiver down',oem_camera_working=True).verdict,'AMBIGUOUS_STATUS')
    def test_turn_independent(self):
        r=inspect_text('Receiver is not running\nFront view not given, asking view 5')
        self.assertTrue(r.front_request_denied_seen)
        self.assertEqual(r.verdict,'RECEIVER_DOWN')
    def test_case(self):
        r=inspect_text(self.text, oem_camera_working=True)
        self.assertEqual(r.verdict,'RECORDER_MODE_NOT_APPLIED')
        self.assertEqual(r.firmware,'P18_23w44.2-1-3')
        self.assertEqual(r.hw_family,'Unknown; not confirmed')
        self.assertTrue(r.release_blocked)
    def test_unknown_oem(self):
        self.assertEqual(inspect_text(self.text).verdict,'RECORDER_FAILURE')
    def test_confirmed_v1(self):
        self.assertIn('V1',inspect_text(self.text,camera_hwel='0000207D_004_007_001').hw_family)
    def test_v2_still_block(self):
        self.assertTrue(inspect_text(self.text,camera_hwel='0000807D').release_blocked)
    def test_mentions_not_hardware(self):
        self.assertEqual(inspect_text('Known example 0000207D').hw_family,'Unknown; not confirmed')
    def test_nonzero(self):
        self.assertFalse(inspect_text('receiver 10 fps').zero_fps_seen)
    def test_incomplete(self):
        self.assertEqual(inspect_text('No camera').verdict,'CAMERA_UNAVAILABLE')
    def test_empty(self):
        self.assertEqual(inspect_text('').verdict,'INSUFFICIENT_EVIDENCE')
    def test_oversize(self):
        with self.assertRaises(ValueError): inspect_text('a'*(1024*1024+1))
    def test_visible_renderer_not_permission(self):
        self.assertTrue(inspect_text('Cluster renderer Connected').release_blocked)
    def test_negated(self):
        self.assertFalse(inspect_text('Cluster renderer not connected').renderer_connected)
    def test_lost(self):
        self.assertFalse(inspect_text('Cluster renderer Connected\nCluster renderer: disconnected').renderer_connected)
    def test_decimal(self):
        self.assertFalse(inspect_text('10,0 fps').zero_fps_seen)
        self.assertTrue(inspect_text('0,0 fps').zero_fps_seen)
    def test_recovery(self):
        self.assertEqual(inspect_text(self.text+'\n15 fps').verdict,'MIXED_FPS')
if __name__=='__main__': unittest.main()
