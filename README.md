# iStoreOS 25.12.6 for ZTE ZXEN G100S-17N3 / G100P-17N3（`v1.0.0`）

> 基于官方 **[istoreos/istoreos](https://github.com/istoreos/istoreos)**（`25.12.6`）源码构建，深度适配中兴 **ZX279133 + Linux 7.3.6** 硬件平台，统一采用 **464 MiB 单系统 UBI 分区布局**（可写 `/overlay` 约 **385 MiB**），配备**零 ABI 漂移签名在线 `kmod` 源**、一机一码 **MT7993 射频校准**、**802.11r/k/v + `usteer` 漫游**与 **FTTR 下行光口遥测**。

### 快速入口
- 📦 **`v1.0.0` 正式版固件下载**：👉 **[Releases / v1.0.0](https://github.com/Heroicus/ZWRT-G100S-17N3/releases/tag/v1.0.0)**
- 🧩 **官方签名在线 `kmod` 源（零 ABI 漂移）**：`https://heroicus.github.io/ZWRT-G100S-17N3/kmods/v1.0.0/packages.adb`
- 🌱 **纯净上游 ImmortalWrt 最小补丁分支**：👉 **[Heroicus/ZWRT-G100S](https://github.com/Heroicus/ZWRT-G100S)**（基于 `fxfall/ZWRT` + Linux `7.3.7`，保持官方稳定软件源零改动，同样提供 `v1.0.0` 固件）
- 📖 **完整刷机、上网配置与救砖教程（Windows / macOS / Linux）**：👉 **[docs/INSTALL_GUIDE_ZH.md](docs/INSTALL_GUIDE_ZH.md)**
- 📡 **Wi-Fi 7 MLO、802.11r/k/v 漫游与原生 802.11s Mesh 指南**：👉 **[docs/WIFI7_MLO_MESH_GUIDE_ZH.md](docs/WIFI7_MLO_MESH_GUIDE_ZH.md)**
- 🔬 **硬件逆向档案（FTTR Mini-OLT / VoIP / PCA9535 / 射频校准）与路线图**：👉 **[docs/HARDWARE_ROADMAP_ZH.md](docs/HARDWARE_ROADMAP_ZH.md)**
- 🛠️ **刷机与辅助工具源码**：[`tools/g100s-17n3/`](tools/g100s-17n3/)
- ⚙️ **源码编译默认配置**：[`configs/g100s-17n3-istoreos-25.12.defconfig`](configs/g100s-17n3-istoreos-25.12.defconfig)
- 🤖 **GitHub Actions 自动构建与 kmod 签名模板**：[`tools/g100s-17n3/github-workflow-build-istoreos-g100s.yml`](tools/g100s-17n3/github-workflow-build-istoreos-g100s.yml)（需开启 Actions 时复制到 `.github/workflows/`）

---

## 核心特性（`v1.0.0`）

| 模块 | 规格与实测说明 |
| --- | --- |
| **系统底座** | 官方原版 **iStoreOS `25.12.6`** + **Linux `7.3.6`**（简体中文，Argon + QuickStart + iStore 应用商店） |
| **适用机型** | **ZTE ZXEN G100S-17N3**（HW V3.0 / `vid=14`）、硬件一致的 **ZTE ZXEN G100P-17N3**（`vid=10`）<br>**严禁跨板直刷其他 ZX279133 机型**（如 `F7715TV3` / `G7615` / `F7005MV3`） |
| **统一分区布局** | **464 MiB 单系统布局**（`compat_version = 2.0`）：完整保留前 28 MiB 原厂引导/校准分区（`mtd0–mtd6`）与末尾 4 MiB BBT；`mtd7` 16 MiB `kernel` + `mtd8` **464 MiB `ubi`**（实测可写 `/overlay` 约 **385 MiB**） |
| **一机一码 MT7993 射频校准** | 开机通过 `11-mt76-caldata` 只读挂载原厂 `/dev/mtd4`（`wlan` JFFS2），提取每台机器独有的 `/caldata` 射频表与 `/paramtag` 原厂 Wi-Fi MAC，失败自动回退至内置 ROM 校准表 |
| **完整指示灯与按键映射** | 完整映射 `PCA9535 @ 0x21` 指示灯（`green:wlan` 采用 `phy0radio` 联控 2.4G+5G；暴露 `green:olt`/`vpn`/`usb`/`lan1/2/3/5`），为 `Reset`/`WLAN` 按键添加 60 ms 防抖；严格锁定 `PCA9535 @ 0x22`（保护 MT7993 供电轨） |
| **零 ABI 漂移签名 `kmod` 源** | 预编译固件内置 ECDSA P-256 信任公钥并自动接入 `gh-pages/kmods/v1.0.0/packages.adb`；单次同构编译 245 个 `kmod`（含 Docker `veth`/`br-netfilter`/`ipvs`/cgroup、CAKE SQM、USB 4G/5G 网卡/串口、NFSv3/v4、XFS、L2TP/PPTP 等），通过 5 道 ABI/签名门禁，直接支持 `apk update && apk add kmod-*` |
| **512 MiB 内存固化优化** | 固件默认集成 `nf_conntrack_max=32768`、`vm.vfs_cache_pressure=120`、`quickstart` Go 内存上限（`GOGC=35 GOMEMLIMIT=18MiB`）、192 MiB `zstd` ZRAM、`schedutil` 动态调频（`500–1000 MHz`），并在新装未配置时可逆停用空闲 NAS/WebTTY 守护进程 |
| **Wi-Fi 7 MLO / 漫游 / Mesh** | 修复 `wifi-scripts` 两处上游缺陷（MLO 建口错误返回 + 扩展特性掩码）；内置 `usteer` + `luci-app-usteer`（中文，默认安全被动模式）+ `hostapd-utils`；保留 `wpad-openssl` 原生支持 802.11s Mesh / Multi-AP / 802.11r/k/v |
| **FTTR 下行光口 Phase 1 遥测** | 内核补丁 `431` + `zte-ponctl fttr-status` + LuCI 概览卡片识别板载 **`ZX279201` Mini-OLT** 与 **`UX3326S @ i2c-1 0x60`** 光模块；默认严格锁定 1490 nm 下行激光关闭（`npu.zx279201_fttr_ctrl_en=0`），支持按需读取本机 `mtd3/bob_ux3326s.bin` 校准 |
| **2.5G 网口 + 内置 XG-PON + FullCone** | 完整 `ZX279201` 2.5G 桥接驱动（`LAN1` 2.5G）、原生 XG-PON / GPON / XGS-PON / EPON 协议栈与 `GN28L95` 自动校准、Linux `7.3.6` 原生 **FullCone NAT** + **NPU 硬件流表卸载** + 8 级硬件队列 SQM + 统一 RewampUI 风格「光猫模块」界面 |
| **原子防砖升级机制** | 内置 `zte_g100s_do_upgrade()`：升级时严格先写 UBI 根文件系统，确认成功后再以坏块安全方式擦写 `mtd7` 并做 SHA-256 逐字节回读校验 |

### `v1.0.0` 真机验收（G100S-17N3）

| 项目 | 实测结果 |
| --- | --- |
| 光路与上网 | XG-PON `O5` 稳态，RX `-11.6 dBm`；PPPoE IPv4 / IPv6 双栈恢复，`223.5.5.5` 平均约 `6 ms`、0 丢包 |
| 配置保留 | 全锥型 NAT、NPU 硬件卸载、Wi-Fi SSID / 密码、宽带拨号配置全部保留 |
| MT7993 射频校准 | 本机 `/caldata` 已提取为 `g100s-17n3-eeprom.bin`（7680 B），`phy0` MAC 由通用 `00:0c:43:26:60:10` 变为本机出厂 MAC；2.4G `EHT40` / 5G `EHT160` 正常 |
| 指示灯 | 13 路 LED 全部注册；`green:wlan` 绑定 `phy0radio`；旧版单频 `system.led_wlan` 已自动清理 |
| 内存 | 可用约 `243 MiB`（升级前约 `236 MiB`）；`nf_conntrack_max=32768`、`vfs_cache_pressure=120` 生效；空闲 NAS / WebTTY 服务默认关闭 |
| 漫游 | `usteerd` 运行并接管 2.4G / 5G 两个 AP |
| FTTR 下行光口 | `ZX279201` 与 `UX3326S @ i2c-1 0x60` 识别正常；`tx_disable=1`；写 `tx_disable=0` 被内核以 `EPERM` 拒绝 |
| 签名 `kmod` 源 | `apk update` 接入 `kmods/v1.0.0`，通过 5 道 ABI 与离线签名验证（`vermagic 7.3.6 SMP preempt mod_unload aarch64`） |
| 稳定性 | 内核日志无 Oops / Panic / Call Trace |

> 升级说明：由旧版通用 MAC 固件保留配置升级后，Wi-Fi 会改用本机出厂 MAC（BSSID 变化），终端重新连接一次即可；如曾在 `/etc/sysupgrade.conf` 手动保留 `mt7990_eeprom*.bin`，请先删除该行再升级，以免覆盖本机射频校准。物理按键与面板指示灯外观需在实机上自行按压 / 目视确认。

---

## `v1.0.0` 发布文件清单

| 文件名 | 用途 |
| --- | --- |
| `istoreos-zte-zx279133-zte_g100s-17n3-squashfs-sysupgrade.bin` | **正式版固件（464M 单系统）**，用于日常 Web 升级或首次刷机阶段二写入 |
| `istoreos-zte-zx279133-zte_g100s-17n3-transit-464m-initramfs.itb` | **轻量内存过渡 / 救砖镜像（XZ 压缩，约 9–10 MiB）**，用于原厂免拆机直刷阶段一或 U-Boot TTL 救砖 |
| `g100s-migrate-464m.sh` | macOS / Linux / Git Bash 阶段一 & 阶段二引导刷机脚本 |
| `g100s_mk_env.py` | 生成带合法 CRC32 校验的单次自撤防 U-Boot 过渡环境脚本 |
| `mtd_erase_strict` | 静态编译 ARM64 严格偏移擦除工具（供原厂 Telnet 阶段一使用） |
| `istoreos-zte-zx279133-zte_g100s-17n3.manifest` | 固件内置软件包完整清单 |
| `SHA256SUMS.txt` | 全部发布文件的 SHA-256 校验值 |

---

## 刷机后快速上手

1. **已有 464 MiB 单系统用户**：直接在后台 **系统 → 备份与升级** 上传 `v1.0.0` 的 `squashfs-sysupgrade.bin` 即可保留配置一键升级（升级脚本会自动清理旧版单频 `system.led_wlan` 覆盖项并接入 `v1.0.0` 签名 `kmod` 源，不会改动已配置的 Wi-Fi SSID/密码）。
2. **首次刷机用户**：刷入完成重启约 **60–90 秒** 后，电脑网线接光猫任意 LAN 口并设为自动获取 IP（DHCP），访问 **`http://192.168.100.1/`**（默认密码 `password`）。
3. **打开左侧菜单「光猫模块」**：
   - **概览状态**：查看上行光路（`O5`）、RX/TX 光功率、6 个物理网口（含 `LAN1 2.5G`）、NPU 加速与 **FTTR 下行光口（ZX279201 / UX3326S）** 遥测状态。
   - **光猫配置**：填写宽带制式、LOID/SN、拨号接口（如 `pon.41`）与 PPPoE 账密，开启 **全锥型 NAT** 与 **NPU 硬件卸载**。
   - **硬件加速 / 诊断维护**：管理 NPU 流表卸载、FullCone NAT、BBR、CPU 调频、8 级硬件队列 SQM、光模块校准与分区备份。
4. **在线安装扩展内核模块（Docker / CAKE / USB 网卡等）**：
   ```sh
   apk update
   apk add kmod-veth kmod-br-netfilter kmod-sched-cake
   ```

> 详细的原厂免拆机直刷步骤、Web 升级方法与 USB-TTL 救砖指引，请参阅 **[完整刷机与使用教程](docs/INSTALL_GUIDE_ZH.md)**。

---

## 从源码复现编译（Ubuntu 24.04 / Debian Linux）

```bash
git clone https://github.com/Heroicus/ZWRT-G100S-17N3.git
cd ZWRT-G100S-17N3
# 生成或放入持久化 ECDSA P-256 APK 签名密钥（勿提交私钥！）
openssl ecparam -name prime256v1 -genkey -noout -out private-key.pem && chmod 600 private-key.pem
openssl ec -in private-key.pem -pubout -out public-key.pem

./scripts/feeds update -a
./scripts/feeds install -a
cp configs/g100s-17n3-istoreos-25.12.defconfig .config
make defconfig
make download -j$(nproc)
make -j$(nproc)
./tools/g100s-17n3/build-rescue-itb.sh
```

> **零 ABI 漂移编译注意事项**：切勿开启 `CONFIG_ALL_KMODS=y`（会改变 Linux 7.3.6 `struct net_device` 布局）。若调整任何内核或 `kmod` 选项，务必先清理 `build_dir/target-aarch64_cortex-a53_musl/linux-zte_zx279133` 与旧 `kmod-*.apk` 后再做单次完整编译，详见 [`tools/g100s-17n3/github-workflow-build-istoreos-g100s.yml`](tools/g100s-17n3/github-workflow-build-istoreos-g100s.yml) 中的 5 道 ABI 门禁检查。

---

## 致谢与许可

- 基于官方 [iStoreOS](https://github.com/istoreos/istoreos)（`istoreos-25.12`）与 [OpenWrt](https://openwrt.org/) 构建。
- ZTE ZX279133 平台硬件适配基础参考并源自 [fxfall/ZWRT](https://github.com/fxfall/ZWRT)。
- 本项目遵循 `GPL-2.0-only` 及各上游开源组件对应的许可证发布。
