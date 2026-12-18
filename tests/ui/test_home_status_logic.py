# SPDX-License-Identifier: GPL-2.0-only
"""Guard the homepage connectivity verdict against PON-only false positives.

PON O5 means the fiber link is registered; it does not mean PPPoE/WAN is
online.  When the backend reports a WAN interface, its `up` flag must decide
the "已联网/运行正常" verdict instead of OR-ing it with the PON state.
"""
from pathlib import Path
import unittest

REPO = Path(__file__).resolve().parents[2]
HOME_JS = REPO / "package/zte/luci-app-zte-home/htdocs/luci-static/resources/view/zte-home/index.js"


class HomeConnectivityLogic(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.text = HOME_JS.read_text(encoding="utf-8")

    def test_reported_wan_is_authoritative_for_connectivity(self):
        self.assertIn("var wanKnown = !!wan.ifname && typeof wan.up === 'boolean';", self.text)
        self.assertIn("var netOk = wanKnown ? wan.up === true : ponOnline;", self.text)
        # The old PON-OR-WAN expression made a disconnected PPPoE session look online.
        self.assertNotIn("var netOk = ponOnline || wan.up === true;", self.text)
        self.assertNotIn("if (ponOnline || wan.up === true)", self.text)

    def test_header_distinguishes_broadband_down_from_pon_offline(self):
        self.assertIn("refs.statusText.textContent = '宽带未连接';", self.text)
        self.assertIn("refs.statusText.textContent = '光口离线';", self.text)

    def test_netOk_defined_once_and_reused(self):
        self.assertEqual(self.text.count("var netOk = "), 1)
        self.assertIn("if (netOk) {", self.text)
        # The 3.0.5 dashboard has no 3.0.6 glance summary row; connectivity is shown in the header pill.
        self.assertNotIn('glanceNetVal', self.text)


if __name__ == "__main__":
    unittest.main()
