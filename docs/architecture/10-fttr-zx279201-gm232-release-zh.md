# ZX279201 → GM232 上下行业务、从猫 LAN 接入与发布验证报告（2026-12-18）

## 1. 结论摘要

- **主猫上行已打通（t1）**：修复 `zwrt-olt` GPON BWmap 中 OMCI grant 与业务 T-CONT grant 之间的 16B 空洞（`cursor += omci_size`），并把 `create_gem_port_ctp` 的 Attr4 指向默认上游优先级队列 ME 实例 `0x8000`；实机 v17（md5 `a339196105458ae991fc2fbcd3dec0f6`）验证 GM232 GEM256 上行 100 帧 → 主猫 `fttr0 rx +100 / +14200B`、`inner xmac0 tx_frames_lo` 增长、无风暴。
- **GM232 nbif3 安全接入（t3）**：保持 nbif3 独立三层接口（不入桥），以 `192.168.100.2/24` + table100/fwmark 前 `pref 1` + MASQUERADE 把从猫 LAN 路由到主猫；脚本真机 apply/verify/extend/TTL watchdog 自动回滚均实测通过，桥成员全程未变。脚本与离线证据在团队交付目录 `fttr-gm232-nbif3/`（不入仓库，避免携带跳板机凭据）。
- **前端与跨包简化（t2/t5/t7）**：下联光口页/概览 FTTR/诊断页接入真实 `zwrt-olt` 状态；新增多拨向导与后端 rpcd/UCI；跨包简化首页、NPU 加速、应用流量、漫游、IPTV、固件槽位等页面并保留高级项。
- **G100P-17N3 2.5G SFP Combo（t6）**：DTS + 新内核补丁 750 + `home_rpc.inc` + 首页端口联动完整落地。
- **结束状态（须如实看待）**：离线测试、Rust 构建、含内核补丁 751 的三板固件与 270 个 kmod 已全部构建/签名/校验通过并产出 md5。真机窗口内已验证 **ICMP（LAN→GM232 路由/NAT→主猫）双向通**；TCP/UDP 未通的根因已定位在主猫 RX 分流（PPU L4 解析改写 `metadata[0][31:16]`，TCP/UDP 被送到 eth0），修复补丁 751 已并入构建。**截至本报告撰写时，最终 TCP/HTTP E2E 尚未完成**：主猫重启后虽然新 `npu.ko` 与 v17、认证配置已持久化到 overlay，但运行中的 `npu` 仍表现为旧模块（见 §5/§6），且 ONU 尚未重新注册，故不能声称“最终全目标已通过”。

## 2. 改动清单（分支 `fix/fttr-zx201-gpio`）

首个提交 `3aa65eff16`（已推送 origin）：

- Rust `package/zte/zte-rs/crates/zwrt-olt/src/{daemon.rs,omci.rs,mock_ont.rs}`：BWmap 连续授权、GEM CTP Attr4=0x8000 与 mock 回归。
- 前端 `luci-app-zte-pon`（`olt.js/status.js/diagnostics.js/api.js/config.js/multidial.js`、menu/acl/rpcd、po、`etc/config/multidial`）。
- 跨包：`luci-app-zte-home`、`luci-app-zte-sqm`、`luci-app-zte-roam`、`luci-app-zte-iptv`、`luci-app-zte-fwslot`（fwslot 未在本次 `.config` 选中，无对应 APK 产物，但源码/文案改动与静态检查在仓库内）。
- SFP Combo：`zx279133-zte-g100s-17n3.dts`、`patches-7.3/750-mfd-zx279201-sfp-combo.patch`、`zte-pon-tools/rpcd/home_rpc.inc`、`luci-app-zte-home` 首页。
- 测试：`tests/accel/test_upstream_g100.py`（补 `bool sfp_active` 与 `READ_ONCE` 桩，修复 750 后既有内联编译测试）、`tests/pon/*`、`tests/ui/*`、`tests/home/*`、`tests/accel/*`、新增 `tests/pon/multidial_ui.cjs`、`tests/ui/test_simplified_pages.cjs` 等；文档 `docs/architecture/09-multidial-and-ui-audit-zh.md`。

后续提交包含：

- `patches-7.3/751-net-zx279133-fttr-rx-l4-gem-recovery.patch`（md5 `51e315b9c4b429be71ab5a016d663ce5`）：在 `zx279133-idm.c` 识别 PPU 覆盖后的 `0x45xx/0x60xx` L3 头签名，经 `zx279133_fttr_rx_lookup_gem()` 从源 MAC 学习表（或唯一活跃 GEM 时按 fttr0/桥 MAC 目的地址）恢复真实 GEM，使 TCP/UDP 回到 fttr0；普通 eth0 WAN 帧路径不变。
- 本报告。

## 3. 离线验证

| 项目 | 命令/范围 | 结果 |
|---|---|---|
| 离线主机套件 | `python3 -B tools/g100s-17n3/run-host-tests.py` | 81 条命令，78 通过；3 条失败均为仓库基线已有的 macOS `patch` 无法无 fuzz 重放既有 749 内核补丁（`tests/dataplane`、`tests/woe`、`tests/dataplane/replay.py`；在 git HEAD 的干净 archive 上同样失败，与本次改动无关）。所有前端 Node/JS/UI/多拨/简化页/Python PON/accel 测试均通过；`git diff --check` 通过。 |
| accel 回归修复 | `python3 -B -m unittest tests.accel.test_upstream_g100 -v` | 5 tests OK（1 skipped），修复了 t6 结构体扩展后测试桩缺少 `sfp_active/READ_ONCE` 的失败。 |
| Rust 针对 crate | VM 中 `cargo test -p zwrt-olt --offline --locked` | **107 passed, 0 failed, 1 ignored**（ZWRT_OLT_TEST_RC=0）。 |
| Rust workspace 检查 | `cargo check --workspace --offline --locked` | RC=0。 |
| Rust workspace 全测 | root 下 `cargo test --workspace --offline --locked` | **全部通过 ROOT_CARGO_RC=0**；非 root 运行时 `zte-ota` 的 18 项因 `lock(None)` 要求目录属主 uid=0 报“升级目录权限不安全”，属测试环境权限要求，非代码回归。 |
| GM232 attach 离线 mock | `sh test_gm232_nbif3_attach.sh` | `RESULT: PASS=69 FAIL=0`（含 T3 网关失败回滚、T8 TTL、T9 中途失败 trap 回滚）。 |
| 内核补丁 751 | 在 VM 7.3.8 树真实编译 `npu.o/npu.ko` | 成功；`npu.ko`（未剥离）979728B，md5 `ed32d61f7507ac8e9f6a6334c44be61c`，`nm` 含 `T zx279133_fttr_rx_lookup_gem`。dataplane 隔离构建同源模块 md5 `71b2b3339f112974a83420962db5ec66`（980640B，仅构建元数据/剥离差异）。 |

## 4. 真机验证（2026-12-18，release 执行）

详细证据：`fttr-gm232-nbif3/evidence/release_e2e_summary_20261218.md` 及同目录原始日志/快照。

- **环境变化**：t1 打通上行后 GM232 原厂 cspd 自动在 nbif3 上 DHCP 获得 `192.168.100.105/24` 并生成 rule 20021/table13/252/`wansrcnat` MASQUERADE；这些不是 t3 所建，t3 rollback 不会删除。
- **t3 apply**：上传 md5 `4859a2240ae1b209627e2d4591fd0b2b`；`run preflight`=`PREFLIGHT_OK`；`run apply --ttl 180`=`APPLY_OK addr=192.168.100.2/24 gw=192.168.100.1 table=100 pref=1 chain=GM232NBIF3 ttl=180`；`extend 600`；`run verify`=`VERIFY_OK`（ip_forward=1、send_redirects=0、rule/table100/main default/nat 均在、`route get 192.168.10.22→192.168.100.1` 出 nbif3、ping 网关通、nbif3 不在桥、br0 成员仍 `eth0 eth1 eth2 eth3 nbif0`）。
- **TTL 自动回滚**：未再续期后 watchdog 于 uptime 4856.59s 触发，日志 `ROLLBACK_OK reason=watchdog`，所有 t3 对象撤销、sysctl 恢复原值（ip_forward=0/send_redirects=1），OEM 对象保持；验证了脚本自愈。
- **转发窗口**：
  - 跳板机临时 /32 路由 `via 192.168.10.1 src 192.168.10.250`：`ping 192.168.100.1` 4/4、`ttl=63`；新建 netns+macvlan 客户端 `192.168.10.222/24 default via 192.168.10.1`：ping 3/3、ttl=63。GM232 conntrack 显示 ICMP 被 MASQUERADE 为 `.105` 并收回（OEM `wansrcnat` 先命中，`GM232NBIF3` 计数 0 作后备；策略路由确由 t3 的 pref1/table100 生效）。
  - 主猫 loadavg 0.01–0.12，fttr0 仅随测试帧小幅增长、rx_errors=0；GM232 loadavg ~7.1–7.9 与基线 ~7.7 持平，无风暴；dmesg 仍有既有 nbif0 own-address 限速告警（重启前）。
  - HTTP/80、HTTPS/443、GM232 本机 wget 均超时；TCP/UDP 帧在 GM232 侧出站正常但主猫 `fttr0` 抓不到。
- **根因定位（dataplane）**：可控 10×74B raw TCP SYN 显示主猫 eth0 rx +16、eth0 AF_PACKET 抓到 10 个 proto=6 SYN，fttr0 为 0；ICMP/ARP 仍进 fttr0。结论为补丁 744 RX 分流误用被 PPU L4 解析覆盖的 metadata[0] 高位作 gem_id，`is_fttr=false` → `eth0`。修复为补丁 751。
- **热替换尝试**：captain 批准带 25s watchdog 的 `npu.ko` 热替换；`rmmod fnoffload` 因 nft flowtable 引用（refcnt 7→5）EBUSY 失败，按门禁回滚：旧 `npu.ko` md5 `830a79a84511d19b955b919de6d89219` 保持/恢复，v17 重新拉起，无重启。随后用户批准受控重启，dataplane 持久化到 overlay 后执行 reboot。

## 5. 重启后主猫状态与持久化素材（release 只读核对，uptime≈60–120s）

- 可达；`/usr/sbin/zwrt-olt` md5 `a339196105458ae991fc2fbcd3dec0f6`（v17，594576B，已非 tmpfs 挂载）；`/etc/config/zwrt-olt` md5 `46e4edafe9d304f909131cd1b4817e7c`（239B）；`/lib/modules/7.3.8/npu.ko` md5 `71b2b3339f112974a83420962db5ec66`（980640B）；daemon 自动起为 pid6999，state `运行状态=running、故障状态=false`。
- overlay 备份（dataplane 部署）：`/overlay/npu-old.ko`（旧830a…）、`/overlay/zwrt-olt-old`（6524…）、`/overlay/zwrt-olt-uci-old`（025f…）、恢复脚本 `/overlay/zwrt-olt-rollback.sh`；`S97zwrt-olt` rc.d 存在。
- **异常/未完成**：`lsmod` 显示 `npu 585728 3 mt7996e,fnoffload,npu_pon`（旧 coresize），`/proc/kallsyms` 只有旧 `zx279133_fttr_rx_isolate_learn`、`zx279133_fttr_learn_sa [npu]`，**没有新导出的 `zx279133_fttr_rx_lookup_gem`**；dmesg `NPU probe` 在 10.34s，早于用户态。怀疑 iStoreOS boot 使用内核 FIT 内置 initramfs 的旧 `npu.ko`，仅替换 overlay 文件未改变本次已加载模块。同时 `state.json` 显示 `已登记从光猫总数=0、在线从光猫数=0、已完成桥接下发数=0`，fttr0 rx/tx=0，GM232 未重新注册。已同步 dataplane/captain；未擅自刷写、卸载模块或再次重启。

## 6. 构建与产物（最终候选，含 751）

构建环境：lima VM `zwrt-build` 的 OpenWrt 树 `~/build/iStoreOS-G100S-17N3`，通过 rsync 同步本地工作树（含 751 patch 与 t1 Rust/前端/SFP/t7 全部改动），清理受影响包与 target/linux 后 `make -j4`（APK 签发使用已有 `keys/istoreos`，公钥指纹 `56b9ce0342b6c975d5223b160d7a9ec4b76953600908d3a165b1a2b680f12f2c`）。临时清理过 `package/zte/luci-app-zte-sqm/root/usr/share/quickstart` 空目录（git 不跟踪的空目录被 OpenWrt 打包进 rootfs 触发 release 合约 “Obsolete homepage backend”；非源码改动，重建 APK 后消失）。`make -j4` 最终 `MAKE7_RC=0`；`stage-dual-release.sh` 最终 `STAGE_FINAL_RC=0`（三板 sysupgrade/transit+fwtool 元数据+SHA256SUMS+kmod feed 全部校验通过）。

注：VM 构建树的 git `HEAD` 元数据为旧基点 `0f77866ad8`，其工作树内容已与本地功能分支工作树同步；嵌入 `/etc/zwrt_build` 的 build id 来自 VM 树 HEAD，正式推送的仓库 commit 见 `git log`。

产物目录（工作区）：`/Users/heroicus/测试/fttr-release-20261218/release-fttr-20261218-final/`（`release/` 固件与校验文件、`kmods/` 270 个 kmod/feed APK、`packages/` 本次相关基础 APK、`zte-core-bin/zte-core`）。

| 产物 | 大小 (B) | MD5 |
|---|---:|---|
| `release/G100SP-17N3-512M-sysupgrade.bin` | 29389471 | `e205588c7d534c9b36db42c06505f411` |
| `release/G100SP-17N3-256M-sysupgrade.bin` | 29389205 | `06fb63cc6d3b9ee6862e4b5408667483` |
| `release/G100SP-17N6-512M-sysupgrade.bin` | 29389429 | `477257487ff4b77aa230e504f166e03e` |
| `kmods/kmod-zte-npu-7.3.8-r21.apk` | 326724 | `64f97ccd9068c3482fdffc7678044f12` |
| `kmods/kmod-zte-zx279201-7.3.8-r21.apk` | — | `3bd65f4b64aec85b4edddf3beb4a0e10` |
| `packages/zte-core-3.0.5-r36.apk` | 1156982 | `5776cb2381f10e1dac4a035700decd6a` |
| `packages/zte-pon-tools-2.1-r17.apk` | 36944 | `78eca5513b0156099a8ab4cba1b0eb58` |
| `packages/luci-app-zte-pon-4.0.0-r11.apk` | 87194 | `703bbcd3d1d1ee8711d25a37ce000e7f` |
| `packages/luci-app-zte-home-3.0.5-r11.apk` | 42223 | `a7dd9982353f9e840432169c06aa7007` |
| `packages/luci-app-zte-sqm-3.0.5-r22.apk` | 144423 | `a861011529e70f736298508e5f0b3452` |
| `packages/luci-app-zte-roam-1.0.0-r5.apk` | 9260 | `b034db01459ec0bcddfea23c829bdf3d` |
| `packages/luci-app-zte-iptv-2.0.0-r13.apk` | 31916 | `8463a86ee6fed859ccaa25df61025818` |
| `packages/zte-miniolt-1.0.0-r4.apk` | 8496 | `662d87efca2bbaf66e398c8a83047948` |
| `zte-core-bin/zte-core`（含 zwrt-olt applet，未剥离） | 2167640 | `0b55d9c8594f1820c10d084b90397f22` |

最终 512M 固件 squashfs 中提取的 `/lib/modules/7.3.8/npu.ko`（已 strip）md5 `7c2089a6520b352f7228752cd9c6471f`，`strings` 含 `zx279133_fttr_rx_lookup_gem`，vermagic `7.3.8 SMP preempt mod_unload aarch64`，确认新补丁已进入交付镜像（与 dataplane 隔离构建的 71b2… 文件 md5 不同，属不同构建/剥离产物；两者均含修复符号）。另外从候选 `transit.itb` 的 initrd（XZ+cpio）解出同一 `lib/modules/7.3.8/npu.ko`（910536B、md5 7c20…），候选 `initramfs.itb` 的 initrd 亦为同一新模块并含 `etc/rc.d/S97zwrt-olt`、`K12zwrt-olt`；sysupgrade kernel FIT 本身仅 kernel+fdt（vmlinux 内置 initramfs 仅 dev/console/root，不含 npu），故新模块来自新 rootfs/新 initramfs，不含当前启动所用旧模块。

**配置默认值提醒**：候选 rootfs 自带默认 `/etc/config/zwrt-olt` 为 173B `enabled='0' mode='gpon' auth_mode='legacy' auth_me='auto' auth_profile='ct_fttr'`（遵守仓库“zwrt-olt 默认禁用、按需启动”不变量）。主猫 overlay 上运行态持久化的是 239B `enabled=1 / loid_pw / ctc_65530 / custom / subGateway`（md5 46e4…）。因此 sysupgrade 不能以“配置全清空+镜像默认”方式直接启动 v17；必须通过 sysupgrade 备份/显式 `-f` 恢复或等价流程保留/写回 `/etc/config/zwrt-olt` 等配置。当前设备 `/etc/zwrt_version=3.0.2`（r0-ed347e4），候选 fwtool metadata 为 compat 2.0（设备端旧 metadata 1.0，fwtool 提示需 wipe/force），执行前需 `sysupgrade -T` 与备份校验。

**冷启动待确认点**：init 脚本在 `enabled=1` 时会执行 `fttr_ctrl` 安全开光、`companion_miniolt_enable=1`、等待 SerDes PLL、清 `fttr_gem_list`、拉起 mini-olt/fttr0；Rust `try_start→hal.init_link` 会运行 `fabric init_stage_a..e`。但本次旧 initramfs 旧 npu 环境下冷启动后观测到关键寄存器/发现仍为 0，尚不能证明新固件冷启动一定能拉起 PON 数据面；刷写前应进一步确认或准备好恢复路径。

## 7. 重启前检查清单 / 重启后验证 / 失败恢复（供后续窗口使用）

**重启前（本次已由 dataplane 执行并核对）**
1. 备份到 overlay（非 tmpfs）：旧 `npu.ko`→`/overlay/npu-old.ko`、旧 v17 底层文件→`/overlay/zwrt-olt-old`、旧 `zwrt-olt` UCI→`/overlay/zwrt-olt-uci-old`；确认 `/overlay` ubifs 剩余空间充足（≈382.9M 可用）。
2. 持久化 v17：将 `/tmp/zwrt-olt-v17`（md5 a339…）写入 overlay 的 `/overlay/upper/usr/sbin/zwrt-olt`（594576B、0755），避开运行中多层 tmpfs bind mount；持久化认证配置 `/etc/config/zwrt-olt`（239B、md5 46e4…）到 `/overlay/upper/etc/config/zwrt-olt`；核对 `/etc/config/{pon,network}` 已是 overlay upper 文件且 md5 未变。
3. 新模块：`/tmp/npu-fix.ko`（md5 71b2…、vermagic 匹配）复制到 `/overlay/upper/lib/modules/7.3.8/npu.ko`（0644）；确认 `S97zwrt-olt` rc.d 存在、`/overlay/zwrt-olt-rollback.sh` 可用；`sync` 后重启。
4. 注意：如果 boot 从 initramfs 预加载旧 `npu.ko`，仅 overlay 替换无法生效，需要安装/引导含 751 的新固件（本报告 §6 产物）才能加载修复内核模块。
5. 若走 sysupgrade：先 `sysupgrade -b /tmp/...` 做完整配置备份并单独保存 `/etc/config/zwrt-olt` 当前持久化副本（或制作自定义 `-f` 恢复包覆盖该文件），核对候选 512M 镜像 md5/board/metadata 与 `sysupgrade -T`；旧机 3.0.2 的 compat 1.0 与新镜像 2.0 不匹配，不能假定默认保留配置成功。写前二次 `sync`，保持供电；升级后核对 UCI enabled/auth 值、`S97zwrt-olt`、`npu.ko` 与 `kallsyms` 新符号。

**重启后验证（只读优先）**
```sh
cut -d' ' -f1 /proc/uptime
md5sum /lib/modules/7.3.8/npu.ko /usr/sbin/zwrt-olt /etc/config/zwrt-olt
lsmod | grep -E '^(npu|npu_pon|fnoffload|mt7996e) '
grep 'zx279133_fttr' /proc/kallsyms            # 应出现 zx279133_fttr_rx_lookup_gem [npu]
ps | grep zwrt-olt; tr ',' '\n' < /var/run/zwrt-olt/state.json | grep -E '运行状态|已登记从光猫总数|在线从光猫数|已完成桥接下发数'
cat /sys/class/net/fttr0/statistics/{rx_packets,tx_packets,rx_errors}
```
随后重新 `upload` t3 脚本到 GM232（重启后 `/var/tmp` 可能为空），`run preflight`、`run snapshot`、`run apply --ttl 180`、`run verify`；从跳板机/LAN 客户端经 GM232 测试 ICMP + `curl http://192.168.100.1/`，主猫侧同时看 `eth0`/`fttr0` 计数与 `loadavg`、GM232 `dmesg own address` 增量；稳定后 `run commit` 或验证完 `run rollback`。

**失败恢复**
- 模块加载失败/旧模块：`/overlay/npu-old.ko` 恢复 `/overlay/upper/lib/modules/7.3.8/npu.ko`，或使用 `/overlay/zwrt-olt-rollback.sh` 回退 v17/UCI；保留 `/rom/lib/modules/7.3.8/npu.ko` 原始旧模块只读副本。
- 网络/SSH 不可达：等待看门狗或串口/U-Boot 恢复路径；**禁止**在未获授权时刷写/清盘。GM232 侧 t3 由 watchdog TTL 自动回滚，手动 `run rollback` 幂等。

## 8. 尚未完成 / 限制

- 最终 TCP/HTTP 经 GM232→主猫的 E2E 未完成：主猫重启后运行模块仍为旧版（kallsyms 无新符号）、ONU 未重新注册；需按 §7 让新固件/新模块真正上线后再验证并更新本报告。
- 候选固件的 initramfs/rootfs 已确认均含 751 新 `npu.ko`（7c20…），但“新镜像冷启动能否完整初始化 PON 数据面”尚无实机冷启动证据；主猫现有 3.0.2 升级到 compat 2.0 还需显式配置备份/恢复策略。在队长/用户确认前未执行 sysupgrade 或任何刷写。
- 没有在主猫/从猫执行全量刷机；最终固件仅离线签发校验并在工作区留档。
- 仓库主机套件在 macOS 上有 3 条既有内核补丁重放环境失败（§3）；Linux 干净树可用 GNU patch 重放验证（dataplane 已对 751 在 744 后原始三文件 `patch -p1 --dry-run` rc=0 无 fuzz）。
