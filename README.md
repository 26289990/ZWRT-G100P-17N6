# iStoreOS 25.12.6 for ZTE ZXEN G100S-17N3 / G100P-17N3（`v1.2.2`）

> 基于官方 **[istoreos/istoreos](https://github.com/istoreos/istoreos)**（`25.12.6`）源码构建，深度适配中兴 **ZX279133 + Linux 7.3.8** 硬件平台（平台层随上游 **[fxfall/ZWRT](https://github.com/fxfall/ZWRT)** 演进），覆盖 **464 MiB（G100S-17N3）** 与 **256 MiB（G100P-17N3）** 两套 NAND 布局，配备**零 ABI 漂移签名在线 `kmod` 源**、**ZX279201 伴生 2.5G 口 NPU 硬件卸载**、**带 0x0703 tag 帧的 IDM 硬件校验和**、一机一码 **MT7993 射频校准**、**802.11r/k/v + `usteer` 漫游**与 **FTTR 下行光口遥测**。

### 快速入口

- 📦 **最新固件下载**：👉 **[Releases / v1.2.2](https://github.com/Heroicus/ZWRT-G100S-17N3/releases/tag/v1.2.2)**
- 🧩 **签名在线 `kmod` 源（零 ABI 漂移）**：`https://heroicus.github.io/ZWRT-G100S-17N3/kmods/v1.2.2/packages.adb`
- 🌱 **纯净上游 ImmortalWrt 最小补丁分支**：👉 **[Heroicus/ZWRT-G100S](https://github.com/Heroicus/ZWRT-G100S)**（基于 `fxfall/ZWRT`）
- 📖 **刷机、上网配置与救砖教程（Windows / macOS / Linux）**：👉 **[docs/INSTALL_GUIDE_ZH.md](docs/INSTALL_GUIDE_ZH.md)**
- 💾 **256M 缩水版（G100P-17N3）专用移植与刷机文档**：👉 **[docs/G100P_256M_PORT_ZH.md](docs/G100P_256M_PORT_ZH.md)**
- 📡 **Wi-Fi 7 MLO、802.11r/k/v 漫游与原生 802.11s Mesh 指南**：👉 **[docs/WIFI7_MLO_MESH_GUIDE_ZH.md](docs/WIFI7_MLO_MESH_GUIDE_ZH.md)**
- 🔬 **硬件逆向档案（FTTR Mini-OLT / VoIP / PCA9535 / 射频校准）与路线图**：👉 **[docs/HARDWARE_ROADMAP_ZH.md](docs/HARDWARE_ROADMAP_ZH.md)**
- 🛠️ **刷机与辅助工具源码**：[`tools/g100s-17n3/`](tools/g100s-17n3/)
- ⚙️ **源码编译默认配置**：[464M](configs/g100s-17n3-istoreos-25.12.defconfig) · [256M](configs/g100p-17n3-256m-istoreos-25.12.defconfig)
- 🤖 **GitHub Actions 自动构建与 kmod 签名模板**：[`tools/g100s-17n3/github-workflow-build-istoreos-g100s.yml`](tools/g100s-17n3/github-workflow-build-istoreos-g100s.yml)（需开启 Actions 时复制到 `.github/workflows/`）

---

## 机型与布局（**两套固件互不通用，严禁跨布局互刷**）

| 板型 | 识别 | 布局 | 关键偏移 | compat |
| --- | --- | --- | --- | --- |
| **G100S-17N3**（HW V3.0 / `vid=14`） | `zte,g100s-17n3` | 512 MiB NAND，464 MiB 单系统 UBI（`/overlay` ~385 MiB） | kernel 16 MiB @ `0x1c00000`，ubi @ `0x2c00000` | `2.0` |
| **G100P-17N3**（`vid=10`） | `zte,g100p-17n3-256m` | 256 MiB SPI-NAND（W25N02GV），213 MiB UBI（`/overlay` ~170 MiB） | kernel 16 MiB @ `0x1700000`，ubi @ `0x2700000`，env @ `0x280000` | `1.0` |

**严禁跨板直刷其他 ZX279133 机型**（如 `F7715TV3` / `G7615` / `F7005MV3`）。

## 版本沿革

| 版本 | 内容 |
| --- | --- |
| `v1.2.2`（当前） | 开启 `CONFIG_INET_DIAG` + `kmod-inet-diag`；**Wi-Fi D-15 快速路径 STA glue**（`zte_wltbl_sta_update` 接入 mt76 `sta_state`，修复 D-15 开启后客户端断网）；kmod 源指向 v1.2.2 |
| `v1.2.2` | 同步上游修复：IPsec kTLS 分片 SG/PD0 优化（`258` 补丁）、Wi-Fi WOE direct-TUN 快速路径、多口 WAN/伴生口微调、`zte-pon-mgr` PON 模式硬件能力限定；kmod 源默认激活 |
| `v1.2.0` | **平台升级 Linux 7.3.8**（并入 fxfall/ZWRT 平台层 + PR #2）：修复 2.5G 伴生口 NPU 卸载被 PPU 微码丢弃（SDT0 行缺 UNI57 成员 → drop reason 31），`companion_hw_offload`（默认 on）；带 0x0703 tag 帧走 IDM 硬件校验和；新增 256M 板型 |

更早版本（PON v4 遥测、首版 464M 布局）见 [Releases](https://github.com/Heroicus/ZWRT-G100S-17N3/releases)。

### 2.5G 伴生口 NPU 卸载（v1.2.0 起）

- 下行流向 lan1（ZX279201 / UNI57）此前在硬件里被静默丢弃：SDT0 VLAN 行的 VID 0 与 CPU 准入行未列 port 57，PPU 微码 PC 864 走 mode-0 丢弃（reason 31）。修复后硬件流卸载可达线速（上游 G100P-17N3 实测 **1.9–2.1 Gbit/s**，CPU ≥90% idle；此前软件 flowtable 仅 0.5–1.2 Gbit/s、softirq 78–90%）。
- 运行时开关：`/sys/module/npu/parameters/companion_hw_offload`（默认 `1`，写 `0` 回退软件 flowtable）。
- 带 0x0703 tag 的帧先插 tag 再交 IDM 引擎算校验和，不再逐包 `skb_checksum_help`。

## 核心特性

| 模块 | 规格与实测说明 |
| --- | --- |
| **系统底座** | 官方原版 **iStoreOS `25.12.6`** + **Linux `7.3.8`**（简体中文，Argon + QuickStart + iStore 应用商店） |
| **一机一码 MT7993 射频校准** | 开机通过 `11-mt76-caldata` 只读挂载原厂 `/dev/mtd4`（`wlan` JFFS2），提取每台机器独有的 `/caldata` 射频表与 `/paramtag` 原厂 Wi-Fi MAC，失败自动回退至内置 ROM 校准表 |
| **完整指示灯与按键映射** | 完整映射 `PCA9535 @ 0x21` 指示灯（`green:wlan` 采用 `phy0radio` 联控 2.4G+5G；暴露 `green:olt`/`vpn`/`usb`/`lan1/2/3/5`），为 `Reset`/`WLAN` 按键添加 60 ms 防抖；严格锁定 `PCA9535 @ 0x22`（保护 MT7993 供电轨） |
| **零 ABI 漂移签名 `kmod` 源** | 预编译固件内置 ECDSA P-256 信任公钥（签名身份 `56b9ce03`，所有版本一致）并默认接入 `gh-pages/kmods/<版本>/packages.adb`；248 个 `kmod`（含 Docker `veth`/`br-netfilter`/`ipvs`/cgroup、CAKE SQM、USB 4G/5G 网卡/串口、NFSv3/v4、XFS、L2TP/PPTP 等），直接支持 `apk update && apk add kmod-*` |
| **512 MiB 内存固化优化** | 固件默认集成 `nf_conntrack_max=32768`、`vm.vfs_cache_pressure=120`、`quickstart` Go 内存上限（`GOGC=35 GOMEMLIMIT=18MiB`）、192 MiB `zstd` ZRAM、`schedutil` 动态调频（`500–1000 MHz`），并在新装未配置时可逆停用空闲 NAS/WebTTY 守护进程 |
| **Wi-Fi 7 MLO / 漫游 / Mesh** | 修复 `wifi-scripts` 两处上游缺陷（MLO 建口错误返回 + 扩展特性掩码）；内置 `usteer` + `luci-app-usteer`（中文，默认安全被动模式）+ `hostapd-utils`；保留 `wpad-openssl` 原生支持 802.11s Mesh / Multi-AP / 802.11r/k/v |
| **FTTR 下行光口 Phase 1 遥测** | `zte-ponctl fttr-status` + LuCI 概览卡片识别板载 **`ZX279201` Mini-OLT** 与 **`UX3326S @ i2c-1 0x60`** 光模块；默认严格锁定 1490 nm 下行激光关闭（`npu.zx279201_fttr_ctrl_en=0`），支持按需读取本机 `mtd3/bob_ux3326s.bin` 校准 |
| **2.5G 网口 + 内置 XG-PON + FullCone** | 完整 `ZX279201` 2.5G 桥接驱动（`LAN1` 2.5G）+ 伴生口 NPU 硬件卸载（见上）、原生 XG-PON / GPON / XGS-PON / EPON 协议栈与 `GN28L95` 自动校准、Linux 原生 **FullCone NAT** + **NPU 硬件流表卸载** + 8 级硬件队列 SQM + 统一 RewampUI 风格「光猫模块」界面 |
| **原子防砖升级机制** | 内置 `zte_g100s_do_upgrade()`：升级时严格先写 UBI 根文件系统，确认成功后再以坏块安全方式擦写 `mtd7` 并做 SHA-256 逐字节回读校验 |

### 真机验收（G100S-17N3）

| 项目 | 实测结果 |
| --- | --- |
| 光路与上网 | XG-PON `O5` 稳态，RX `-11.6 dBm`；PPPoE IPv4 / IPv6 双栈恢复，`223.5.5.5` 平均约 `6 ms`、0 丢包 |
| 配置保留 | 全锥型 NAT、NPU 硬件卸载、Wi-Fi SSID / 密码、宽带拨号配置全部保留 |
| MT7993 射频校准 | 本机 `/caldata` 已提取为 `g100s-17n3-eeprom.bin`（7680 B），`phy0` MAC 由通用 `00:0c:43:26:60:10` 变为本机出厂 MAC；2.4G `EHT40` / 5G `EHT160` 正常 |
| 指示灯 | 13 路 LED 全部注册；`green:wlan` 绑定 `phy0radio`；旧版单频 `system.led_wlan` 已自动清理 |
| 内存 | 可用约 `243 MiB`（升级前约 `236 MiB`）；`nf_conntrack_max=32768`、`vfs_cache_pressure=120` 生效；空闲 NAS / WebTTY 服务默认关闭 |
| 漫游 | `usteerd` 运行并接管 2.4G / 5G 两个 AP |
| FTTR 下行光口 | `ZX279201` 与 `UX3326S @ i2c-1 0x60` 识别正常；`tx_disable=1`；写 `tx_disable=0` 被内核以 `EPERM` 拒绝 |
| 稳定性 | 内核日志无 Oops / Panic / Call Trace |

> 升级说明：由旧版通用 MAC 固件保留配置升级后，Wi-Fi 会改用本机出厂 MAC（BSSID 变化），终端重新连接一次即可；如曾在 `/etc/sysupgrade.conf` 手动保留 `mt7990_eeprom*.bin`，请先删除该行再升级，以免覆盖本机射频校准。

## `v1.2.2` 发布文件清单

**G100S-17N3（464M，compat 2.0）**

| 文件名 | 用途 |
| --- | --- |
| `istoreos-zte-zx279133-zte_g100s-17n3-squashfs-sysupgrade.bin` | 正式版固件（464M 单系统），日常 Web 升级或首次刷机阶段二写入 |
| `istoreos-zte-zx279133-zte_g100s-17n3-transit-464m-initramfs.itb` | 轻量内存过渡 / 救砖镜像（XZ 压缩，约 9–10 MiB） |
| `g100s-migrate-464m.sh` | 阶段一 & 阶段二引导刷机脚本 |
| `istoreos-zte-zx279133-zte_g100s-17n3.manifest` | 固件内置软件包完整清单 |
| `SHA256SUMS-464m.txt` | 本组文件 SHA-256 校验值 |

**G100P-17N3（256M，compat 1.0）**

| 文件名 | 用途 |
| --- | --- |
| `istoreos-zte-zx279133-zte_g100p-17n3-256m-squashfs-sysupgrade.bin` | 正式版固件（256M 单系统，ubi 213 MiB） |
| `istoreos-zte-zx279133-zte_g100p-17n3-256m-transit-initramfs.itb` | 内存过渡镜像（阶段一，原厂 Telnet 免拆刷入） |
| `g100p-migrate-256m.sh` | 256M 专用引导刷机脚本（含整片备份 / 阶段一 / 阶段二 / 校验） |
| `istoreos-zte-zx279133-zte_g100p-17n3-256m.manifest` | 固件内置软件包完整清单 |
| `SHA256SUMS-256m.txt` | 本组文件 SHA-256 校验值 |

**共用工具**

| 文件名 | 用途 |
| --- | --- |
| `mtd_write_strict` / `mtd_erase_strict` | 静态编译 ARM64 严格偏移擦写工具（原厂阶段一，仅允许 env 块操作） |
| `g100s_mk_env.py` | 生成带合法 CRC32 校验的单次自撤防 U-Boot 过渡环境 |
| `tftp_recv.py` | 只写 TFTP 服务器（接收原厂整片备份上传） |
| `SHA256SUMS.tools.txt` | 工具文件 SHA-256 校验值 |

## 刷机后快速上手

1. 首次进入 Web 管理：464M 版 `http://192.168.100.1/`（默认密码 `password`）；256M 版见 [G100P_256M_PORT_ZH.md](docs/G100P_256M_PORT_ZH.md)。
2. `kmod` 源已默认启用：`apk update && apk add kmod-<name>` 直接可用。
3. 2.5G 口 NPU 卸载默认开，验证：`cat /sys/module/npu/parameters/companion_hw_offload` → `1`；异常时写 `0` 回退。

## 从源码复现编译（Ubuntu 24.04 / Debian Linux）

```bash
git clone https://github.com/Heroicus/ZWRT-G100S-17N3.git
cd ZWRT-G100S-17N3
# 生成或放入持久化 ECDSA P-256 APK 签名密钥（勿提交私钥！）
openssl ecparam -name prime256v1 -genkey -noout -out private-key.pem && chmod 600 private-key.pem
openssl ec -in private-key.pem -pubout -out public-key.pem

./scripts/feeds update -a
./scripts/feeds install -a

# 464M（G100S-17N3）
cp configs/g100s-17n3-istoreos-25.12.defconfig .config
make defconfig
make download -j$(nproc)
make -j$(nproc)
./tools/g100s-17n3/build-rescue-itb.sh

# 256M（G100P-17N3），或直接用工具脚本
cp configs/g100p-17n3-256m-istoreos-25.12.defconfig .config
make defconfig
make -j$(nproc)
G100_VARIANT=256m ./tools/g100s-17n3/build-rescue-itb.sh
```

> **零 ABI 漂移编译注意事项**：切勿开启 `CONFIG_ALL_KMODS=y`（会改变 Linux `7.3.8` `struct net_device` 布局）。若调整任何内核或 `kmod` 选项，务必先清理 `build_dir/target-aarch64_cortex-a53_musl/linux-zte_zx279133` 与旧 `kmod-*.apk` 后再做单次完整编译，详见 `tools/g100s-17n3/github-workflow-build-istoreos-g100s.yml` 中的 5 道 ABI 门禁检查。
> 平台层随上游 `fxfall/ZWRT` 演进：`git remote add fxfall https://github.com/fxfall/ZWRT.git` 后按需 `git fetch fxfall` 并摘取功能补丁（历史被上游重写，不要直接 merge）。

---

## 致谢与许可

- 基于官方 [iStoreOS](https://github.com/istoreos/istoreos)（`istoreos-25.12`）与 [OpenWrt](https://openwrt.org/) 构建。
- ZTE ZX279133 平台硬件适配基础参考并源自 [fxfall/ZWRT](https://github.com/fxfall/ZWRT)；2.5G 伴生口 NPU 卸载与 256M 移植由 [Allen-1002](https://github.com/Allen-1002)（PR #2）贡献。
- 本项目遵循 `GPL-2.0-only` 及各上游开源组件对应的许可证发布。
