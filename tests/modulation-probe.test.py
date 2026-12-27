import unittest
import numpy as np
from importlib import util
from pathlib import Path

spec = util.spec_from_file_location("modulation_probe", Path(__file__).with_name("modulation-probe.py"))
module = util.module_from_spec(spec)
spec.loader.exec_module(module)


class ModulationProbeTests(unittest.TestCase):
    def test_drift_and_full_extent(self):
        t = np.arange(0, 1.5, .01)
        z = 100*t + 50*np.sin(2*np.pi*5.5*t)
        r2, rate, extent = module.sinusoid_fit(t,z)
        self.assertGreater(r2, .999)
        self.assertAlmostEqual(rate,5.5,places=6)
        self.assertAlmostEqual(extent,100,places=6)

    def test_periodicity_not_label(self):
        t = np.arange(0, 1.5, .01)
        h = 220*2**(50*np.sin(2*np.pi*5.5*t)/1200)
        no_candidate = module.probe(t,h,1.5,[])
        self.assertGreater(no_candidate["periodic_windows"],0)
        self.assertEqual(no_candidate["window_centers_in_app_vibrato_candidates"],0)
        self.assertEqual(no_candidate["window_centers_outside_app_vibrato_candidates"],no_candidate["periodic_windows"])
        all_candidate = module.probe(t,h,1.5,[{"type":"ビブラート","start_s":0,"end_s":1.5}])
        self.assertEqual(all_candidate["window_centers_in_app_vibrato_candidates"],all_candidate["periodic_windows"])

    def test_long_window_slow_shallow(self):
        t = np.arange(0, 2, .01)
        h = 220*2**((30*t + 20*np.sin(2*np.pi*3.2*t))/1200)
        self.assertEqual(module.probe(t,h,2,[])["periodic_windows"],0)
        long = module.probe(t,h,2,[],window_seconds=1.25)
        self.assertGreater(long["periodic_windows"],0)
        self.assertAlmostEqual(long["rate_hz"]["median"],3.2,places=5)
        self.assertAlmostEqual(long["full_extent_cent"]["median"],40,places=5)
        self.assertEqual(long["rate_distribution_hz"][0]["windows"],long["periodic_windows"])
        self.assertEqual(long["full_extent_distribution_cent"][0]["windows"],long["periodic_windows"])
        with self.assertRaises(ValueError):
            module.probe(t,h,2,[],window_seconds=0)

    def test_flat_and_missing(self):
        t = np.arange(0, 1.5, .01)
        self.assertEqual(module.probe(t,np.full(len(t),220.),1.5,[])["periodic_windows"],0)
        self.assertEqual(module.probe(t,np.zeros(len(t)),1.5,[])["eligible_windows"],0)
        self.assertIsNone(module.sinusoid_fit(t[:10],np.zeros(10)))


if __name__ == "__main__":
    unittest.main()
