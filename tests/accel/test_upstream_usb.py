# SPDX-License-Identifier: GPL-2.0-only
"""Verify G100 xHCI device-tree and DMA agreement using the patched driver."""
from pathlib import Path
import os
import re
import subprocess
import tempfile
import unittest


ZTE = Path(__file__).resolve().parents[2] / "target/linux/zte"
DTS = ZTE / "files/arch/arm64/boot/dts/zte"
PATCH = ZTE / "patches-7.3/230-usb-xhci-zx279133.patch"


def node(dts, name):
    begin = dts.index(name + " {")
    depth = 0
    for idx in range(begin, len(dts)):
        if dts[idx] == "{":
            depth += 1
        if dts[idx] == "}":
            depth -= 1
            if depth == 0:
                return dts[begin:idx]
    raise AssertionError(name)


class USBPlatformTests(unittest.TestCase):
    def test_port_profile(self):
        soc = (DTS / "zx279133.dtsi").read_text()
        self.assertIn('status = "okay";', node((DTS / "zx279133-xgpon-onu.dtsi").read_text(), "&usb3"))
        self.assertIn('status = "okay";', node((DTS / "zx279133-zte-g100s-17n3.dts").read_text(), "&usb2"))
        for idx, name in enumerate(("usb2: usb@15008000", "usb3: usb3@15010000")):
            usb = node(soc, name)
            self.assertNotIn("dma-coherent;", usb)
            self.assertIn(f"zte,usb-port = <{idx}>;", usb)
            self.assertIn("zte,usb-cci = <&usb_cci>;", usb)
        # Do not change the MT7993 PCIe DMA domain when fixing xHCI.
        self.assertIn("dma-coherent;", node(soc, "pcie0: pcie@15200000"))
        patch = PATCH.read_text()
        self.assertEqual(patch.count("XHCI_SG_TRB_CACHE_SIZE_QUIRK"), 1)
        self.assertIn("XHCI_SG_TRB_CACHE_SIZE_QUIRK",
                      patch.split("struct xhci_plat_priv xhci_plat_zx279133 = {")[1].split("};")[0])
        self.assertEqual(patch.count("xhci_zx279133_ensure_coherency(dev, hcd,"), 2)

    def test_xhci_axi_and_cci(self):
        code = "\n".join(line[1:] for line in PATCH.read_text().splitlines()
                         if line.startswith("+") and not line.startswith("+++"))
        defines = "\n".join(re.findall(r"^#define ZX_USB_.*$", code, re.M))
        start = code.index("static void xhci_zx279133_ensure_coherency(")
        hook = code[start:code.index("\n}", start) + 2]
        program = r"""
#include <assert.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
typedef uint32_t u32;
#define BIT(n) (1U << (n))
#define dev_info(d,fmt,...) ((void)port)
struct device { bool coherent, skip_sync; };
struct usb_hcd { struct { struct device *sysdev; } self; };
struct regmap { u32 word[16]; unsigned writes; bool locked; };
#define dev_dma_coherent(d) ((d)->coherent)
#define dev_clear_dma_coherent(d) ((d)->coherent = false)
#define dev_clear_dma_skip_sync(d) ((d)->skip_sync = false)
static unsigned wrapper;
static void xhci_zx279133_set_wrapper_bit(struct usb_hcd *h) {assert(h); wrapper++;}
static void regmap_update_bits(struct regmap *m, u32 r, u32 mask, u32 val)
{
    assert(r == 0x14 && mask == (1U << 6));
    m->word[r/4] = (m->word[r/4] & ~mask) | (val & mask);
}
static void regmap_write(struct regmap *m, u32 r, u32 v)
{
    assert(r == 0 || r == 0x1c || r == 0x20);
    m->writes++;
    if (!m->locked)
        m->word[r/4] = v;
}
static void regmap_read(struct regmap *m, u32 r, u32 *v)
{
    assert(r == 0 || r == 0x1c || r == 0x20);
    *v = m->word[r/4];
}
""" + defines + "\n" + hook + r"""
int main(void)
{
    struct device dev = {0}, dma = {0};
    struct usb_hcd h = {.self.sysdev = &dma};
    struct regmap top = {0}, phy = {0}, cci = {.locked = true};
    /* Both newly compiled DT ports skip the locked CCI register. A
     * second initialization must leave an already correct AXI untouched. */
    for (int port = 0; port < 2; port++) {
        u32 offset = port ? ZX_USB_TOP_AXI1 : ZX_USB_TOP_AXI0;
        assert(offset == (port ? 0x20U : 0x1cU));
        top.word[offset/4] = 0x20022002;
        unsigned writes = top.writes;
        for (int attempt = 0; attempt < 2; attempt++) {
            xhci_zx279133_ensure_coherency(&dev,&h,&top,&phy,&cci,port,offset,false);
            assert(top.word[offset/4] == 0x00020002);
            assert(top.writes == writes + 1 && cci.writes == 0);
        }
    }
    assert(wrapper == 4 && phy.word[5] == BIT(6));
    /* Old coherent DT plus a locked S2: both DMA device flags must fall back. */
    dev = dma = (struct device){true,true};
    xhci_zx279133_ensure_coherency(&dev,&h,&top,&phy,&cci,0,0x1c,false);
    assert(!dev.coherent && !dev.skip_sync && !dma.coherent && !dma.skip_sync);
    assert(cci.writes == 1 && cci.word[0] == 0 && top.word[7] == 0x00020002);
    /* A working, initially disabled S2 may be enabled and verified. */
    cci.locked = false;
    dev = dma = (struct device){true,true};
    xhci_zx279133_ensure_coherency(&dev,&h,&top,&phy,&cci,0,0x1c,false);
    assert(cci.writes == 2 && cci.word[0] == 0x40000001);
    assert(dev.coherent && dma.coherent && top.word[7] == 0x20022002);
    assert(top.word[8] == 0x00020002);
    xhci_zx279133_ensure_coherency(&dev,&h,&top,&phy,&cci,1,0x20,false);
    assert(cci.writes == 2 && top.word[8] == 0x20022002);
    /* 132 has a different slave map. Never touch CCI or trim there. */
    cci = (struct regmap){0}; phy = (struct regmap){0};
    xhci_zx279133_ensure_coherency(&dev,&h,&top,&phy,&cci,0,0x1c,true);
    assert(!cci.writes && !phy.word[5] && top.word[7] == 0x20022002);
}
"""
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / "usb"
            subprocess.run([os.environ.get("CC", "cc"), "-std=c11", "-Wall", "-Wextra",
                            "-Werror", "-x", "c", "-", "-o", str(target)],
                           text=True, input=program, check=True, timeout=20)
            subprocess.run([target], check=True, cwd=directory, timeout=8)


if __name__ == "__main__":
    unittest.main()
