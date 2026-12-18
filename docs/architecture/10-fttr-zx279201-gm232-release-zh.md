# ZX279201 → GM232 上下行业务与发布候选 RC1 验证报告（v3.0.5-fttr-rc1，未最终封板）

> **发布状态：Release Candidate 1（候选版本，已验证主体功能，未最终封板）。** 标记 `v3.0.5-fttr-rc1` 指向当前候选提交；通过项仅为已执行验证的范围，未测/待测项见 §7/§10，不构成最终发布或全量认证。后续 t14 等新增代码须重新构建/验证并另出下一 RC。

## 1. RC1 摘要与结论边界

**本轮候选 RC1（`v3.0.5-fttr-rc1`）已完成主猫 ZX201→GM232 上下行业务、GM232 LAN 接入/路由、通用 ONU 适配（t10）与前端页面改动的构建及代表性真机验证；仍为候选，不是最终封板。**

- 本轮候选从主猫原 3.0.2 经 sysupgrade 部署为 **FerroOS 3.0.5（r0+90-0f77866ad8）**；RC1 镜像 `/usr/sbin/zte-core` md5 `b3b9639fe5a0f0871c7f5ad4e58c0a04`（stripped，来自 t10 Rust 构建；构建树未剥离文件 md5 `35cf5e420206405898f74b3b1eeb4561`），`/usr/sbin/zwrt-olt -> zte-core`。内核模块 `npu.ko` md5 `ec93250d263682163126509d48361d06` 已加载（`lsmod npu 581632`、`/proc/kallsyms` 含 `zx279133_fttr_rx_lookup_gem [npu]`）。
- `zwrt-olt` daemon（pid7675）冷启动自动运行，配置自动恢复为 `enabled=1 / gpon / transparent / loid_pw / ctc_65530 / custom / subGateway`。state：`running、故障=false、已登记2、在线1、已完成桥接下发1、活跃告警0`；ONU 列表：GM232 `ZTEGD293AF5C` onu1 `auth_state=authenticated, auth_status=1, auth_me=ctc_65530, loid=subGateway`、分配/GEM=256、已桥接网口5/5、光链路正常（收 -12.07dBm / 发 2.29dBm）；幽灵 ONU#2 `rejected` 不影响在线业务。
- **已验证代表性 E2E**：跳板机 netns macvlan `192.168.10.222/24`（默认网关 GM232）→ GM232 策略路由+NAT → GEM256 → 主猫：ICMP 3/3 ttl63、HTTP 200/664B、HTTPS 200、SSH banner；主猫 conntrack `.2↔.1` ICMP/TCP80/443/22 双向、`ftr_mac_table gem256`、`fttr0 rx_errors=0`、load≈0.60、无风暴。onu 独立复核同结果（ping3/3、curl HTTP200/664B、raw_tcp10）。
- **离线验证**：`cargo test -p zwrt-olt` **110 passed / 0 failed / 1 ignored**（含3项 t10 多厂商 e2e；ignored 项说明见 §3）；`RUSTFLAGS="-D warnings" cargo check -p zwrt-olt --all-targets` 通过；root `cargo test --workspace` RC=0；accel 50 tests OK、ui 16 tests OK；剩3项仓库基线 macOS 内核补丁重放环境失败（非本次引入）。候选三板固件与270 kmod 已签名打包校验；t9 吞吐与 t12 光口能力测量见 §8/§9。
- **非最终封板声明**：SFP Combo 真机插拔/2.5G链路、多拨真实 PPPoE 账号、固件槽位切换、真实多厂商/多ONU/真实拓扑、UDP/IPv6/满MTU/长稳、WAN/PPPoE转发、更大GPON上行授权等未完成验证，见 §7 矩阵。t14 后续源码也不包含在本 RC1 镜像中。

## 2. 交付改动（origin `fix/fttr-zx201-gpio`）

| 提交 | 内容 |
|---|---|
| `3aa65eff16` | t1 Rust `zwrt-olt`：GPON BWmap 去掉 OMCI/业务 grant 间 16B 空洞（`cursor += omci_size`）；`create_gem_port_ctp` Attr4=0x8000；mock 回归。t2/t5/t7 前端与跨包页面简化、新增多拨 `multidial.js`/rpcd/UCI；t6 SFP Combo DTS + **750** 内核补丁 + `home_rpc.inc` + 首页端口联动；测试更新（含 `tests/accel/test_upstream_g100.py` 的 `sfp_active/READ_ONCE` 桩）。 |
| `2df5de0f50` | 新增 **751** RX 修复初版与本报告初版（随后被 v2 替换）。 |
| `fc1cffa67d` | 751 **v2**（md5 `cc239de31af848e62bde83325924a840`）：删除 metadata 签名条件，fttr 非 tag 分支对 `!is_fttr` 的 IPv4/IPv6 帧调用 `zx279133_fttr_rx_lookup_gem()`，由 helper 严格按“已学 FTTR SA→active GEM”或“唯一 active GEM+DA=fttr0/上层桥 MAC”恢复 gem_id；普通 eth0 WAN 不变。 |
| `fd547e4536` | t9 吞吐实测结果并入报告（§8）。 |
| `2776f8f98d` | t10 通用 ONU 适配（3 文件，+852/-34）：`omci.rs` 解析 ONU-G attr4 `Traffic management option`、ME277 Priority queue/ME278 Traffic scheduler 能力（MIB Upload Next 任意属性子集/截断安全），`select_upstream_priority_queue` 动态选有效上游 PQ（RelatedPort/T-Scheduler 匹配、优先 T-CONT 对应、0x8000/queue0、排除 queue_config>1/错关联），无可用 PQ 时安全尝试 Create ME277 到首个空闲上游实例并在显式拒绝/旧 ONU 时回退；GEM CTP attr4 被拒时 primary→0x8000→0x0000 安全重试并记录 `us_tm_pointer/us_tm_source`；`mock_ont.rs` 新增多厂商变体（ZTE 动态 MIB、Huawei alt PQ 0x8042、FiberHome FHTT PQ 0x8123 经 TS278、Nokia ALCL rate-controlled option1→T-CONT、generic 需 Create 0x8001、Huawei attr4拒绝回退等）；`daemon.rs` auth_me=auto 在某 ME 返回有效负状态后继续尝试另一标准 ME（ITU ONU-G），保留首个负状态；强制 ctc_65530/GM232 路径不变。测试修复：`tests/accel/test_fttr_miniolt.py` 精确匹配 751 新增 helper 定义（避开前向声明），README 加入本报告链接。 |
| **RC1 规范整改（tag `v3.0.5-fttr-rc1`）** | 报告口径降级 RC1/未封板、添加已验证/待验矩阵与 ignored 说明；产出扁平 `v3.0.5-fttr-rc1/` 目录与 tar.gz；精简 `MD5SUMS.txt`/`SHA256SUMS.txt` + 完整 `MD5SUMS.full.txt`；标注 main 为祖先/可 fast-forward（相对main ahead 12，不擅自合并）；创建 annotated tag `v3.0.5-fttr-rc1`。 |


`fttr-gm232-nbif3/` 交付目录（团队工作区，不入 git，避免含跳板机凭据）：`gm232_nbif3_attach.sh`（md5 `4859a2240ae1b209627e2d4591fd0b2b`）、`gm232_nbif3_push.py`、`test_gm232_nbif3_attach.sh`（mock `PASS=69 FAIL=0`）、README、`evidence/`（真机 preflight/apply/verify/snapshot/rollback、TCP 根因、v2/v3候选 E2E 与 t9 原始日志）。

## 3. 离线验证

| 项目 | 命令 | 结果 |
|---|---|---|
| Rust 目标 crate（t10/RC1） | VM `cargo test --offline --locked -p zwrt-olt` | **110 passed / 0 failed / 1 ignored**（TEST_RC=0）；新增 t10：`t10_dynamic_me277_selection_parses_mib_and_onu_g_tm_option`、`t10_create_me277_when_no_usable_upstream_pq`、`t10_gem_ctp_attr4_rejection_retries_safe_fallback` 全 ok；旧 `test_omci_mib_upload_fallback_legacy_ont` 保持 attr4=0x8000/无Create断言。 |
| warnings 检查 | VM `RUSTFLAGS="-D warnings" cargo check --offline --locked -p zwrt-olt --all-targets` | CHECK_RC=0（0 warning）。 |
| Rust 全 workspace | VM root `cargo test --offline --locked --workspace` | **ROOT_WORKSPACE_RC=0 全部通过**（非 root 下 zte-ota root-only 权限测试需 uid0，属测试环境限制）。 |
| host 验收套件（初跑） | `python3 -B tools/g100s-17n3/run-host-tests.py` | 81 命令；修复前5失败：3项基线 macOS `patch` 重放失败 + accel t766 受751前向声明影响 + ui public_copy 需README链接本报告；后两项已修复。 |
| 修复后专项 | `python3 -B -m unittest discover -s tests/accel -p 'test*.py'` / `tests/ui` | accel **50 tests OK（1 skipped）**；ui **16 tests OK**；t9/t4既有前端 Node/Python/PON/多拨/简化页均保持通过；`git diff --check` 通过。 |
| 内核补丁 751 v2 | VM 7.3.8 真实编译 | 交付镜像内 stripped `npu.ko` 910504B md5 `ec93250d263682163126509d48361d06`，含 `zx279133_fttr_rx_lookup_gem`，vermagic `7.3.8 SMP preempt mod_unload aarch64`；rootfs、transit/full initrd 一致。 |
| ignored 测试说明 | `ux3326::tests::real_factory_mtd_extracts_and_verifies_500_bytes`（`package/zte/zte-rs/crates/zwrt-olt/src/ux3326.rs:2872-2874`） | `#[ignore = "requires a local read-only ZWRT_OLT_FACTORY_MTD image"]`：需要环境变量 `ZWRT_OLT_FACTORY_MTD` 指向真实只读 factory-mtd 镜像，普通离线/CI无该 fixture 时跳过；不伪造该硬件数据，故计入 1 ignored，不是失败。 |
| t10 生产 applet | VM `make -j4`（清理 zte-core 包后） | MAKE_V3_RC=0；`stage-dual-release.sh` STAGE_V3_RC=0；新 `/usr/sbin/zte-core` stripped `b3b9639f…` 与 v2旧 `d5b7a220…` 不同。`cargo fmt/clippy` 因 VM 未装 rustup 组件未运行（dataplane说明）。 |

## 4. 真机验证时间线（release 执行，2026-12-18）

1. **GM232 t3 初测（旧主猫 3.0.2）**：preflight PASS；apply TTL180 → extend600 → VERIFY_OK；watchdog 到期自动 `ROLLBACK_OK reason=watchdog`；真实 LAN 客户端 ICMP 通（4/4、3/3 ttl=63），TCP/HTTP 不通。GM232 上 t1 后 OEM cspd 自动生成的 `.105/table13/wansrcnat` 等非 t3 对象保持不动；t3 只增 `.2/24 + pref1 table100 + main default + GM232NBIF3`，回滚只清自己对象。
2. **TCP/UDP 根因（dataplane）**：TCP SYN 已由 GM232 发出（GM232 AF_PACKET 抓到合法 74B SYN，GEM TX/Q8 计数增长），主猫上却被 `eth0` 收走、`fttr0` 0 个；根因为补丁 744 RX 分流用被 PPU L4 解析改写的 `metadata[0]` 高位当 gem_id → `is_fttr=false`。
3. **受控重启与持久化**：captain 批准热替换 `npu.ko`，因 nft flowtable 持有 `fnoffload` 引用 EBUSY 失败并自动回滚旧模块；随后用户批准重启。dataplane 将 v17/UCI/新 npu 持久化到 overlay，重启后旧 initramfs 旧 npu 被加载，证明需整固件升级。
4. **首次 sysupgrade（v1 751）**：备份配置（`/tmp/fttr-pre-backup.tar.gz` 等，已拷存主机安全目录）→ 上传并核对 512M 镜像 md5/sha256 → `sysupgrade -T -F` 预演 → `sysupgrade -F`。主猫重启至 **3.0.5**（`/etc/zwrt_version=3.0.5`、revision r0+90-0f77866ad8，uptime reset），`npu.ko` 7c2089… 已加载且 kallsyms 新符号在；配置自动恢复 `46e4edafe9d304f909131cd1b4817e7c`（enabled=1/loid_pw/ctc_65530/custom/subGateway）；daemon 自动启动，state 已登记2/在线1/桥接1，fttr0 rx/tx 增长 → **证明新固件冷启动可完成 PON 初始化**。但 v1 751 的 metadata 签名条件实际不匹配，TCP 仍进 eth0（dataplane raw_tcp 10 SYN 均在 eth0，wget 仍超时）。
5. **二次 sysupgrade（v2 751修复）**：重新制作/校验候选 v2（512M md5 `0d4ce8a52c593cd99940037c0c8e06ba`）；再次 `sysupgrade -b` 备份、`sysupgrade -T -F` 预演、`sysupgrade -F`（约 22:35 CST 发起，22:37 上线）。新系统 uptime reset~48s，version 3.0.5、`npu.ko` md5 **ec9325…**、kallsyms 新符号、npu coresize581632、daemon pid7657 auto running、配置46e4恢复、state running/在线1/桥接1、fttr0 计数增长。
6. **v2 E2E（751 v2 上线后）**：GM232 重启后重注册为 ONU#2/GEM257，cspd 曾误把 nbif3 配成 LAN 同网段 `192.168.10.3/24` 导致 t3 apply 网关探测失败并自动回滚（ROLLBACK_OK reason=abort）；手动 `ip addr del 192.168.10.3/24 dev nbif3` 清掉该 OEM 误配地址后重新 apply TTL300 → extend900 → VERIFY_OK。真实 netns LAN client：
   - `ping 192.168.100.1` 5/5，`ttl=63`，RTT 1.86–3.13ms；另一轮 3/3 中 2/3（首包 ARP 冷启动丢1）；
   - `curl http://192.168.100.1/` → **HTTP 200**，size=664B，time≈1.04s；`https` → **200**；TCP22 返回 `SSH-2.0-dropbear`；
   - GM232 conntrack：`192.168.10.222/223 → 192.168.100.1:80/443/22` 已 ASSURED/TIME_WAIT，回程源 `192.168.100.2`；`wansrcnat` MASQUERADE 命中 6 包（`! -s 192.168.10.3` OEM 排除项因 .3 已删不匹配 `.2` 流量）；`GM232NBIF3` 链仍为后备 0 命中。
   - 主猫：`fttr0 rx=97 tx=554 rx_errors=0`（上线时 rx≈4），`eth0 rx=662` 无异常增幅；`ftr_mac_table=2c:33:41:17:02:8a gem=257`；conntrack 有 .2↔.1 的 ICMP/TCP80/443/22 双向记录；loadavg 0.69；state 故障=false、告警0。GM232 loadavg ~7.5（基线水平），`dmesg own address` 累计 170（限速基线现象），br0 成员 `eth0 eth1 eth2 eth3 nbif0` 未变，nbif3 未入桥。证据见 `fttr-gm232-nbif3/evidence/main_after_lan_e2e_v2_20261218.txt`、`gm232_after_lan_e2e_v2_20261218.txt`、`jump_lan_client_final_v2_e2e_20261218.txt`、`jump_lan_client_ping5_e2e_v2_20261218.txt`。

7. **三次 sysupgrade（RC1 候选 v3 = t10 通用适配）**：完整 Rust 测试后打包 `~/release-fttr-20261218-v3` → 工作区 `fttr-release-20261218-v3`；备份 `/tmp/fttr-pre-v3-backup.tar.gz`（md5 `7153e7fc519c09023cb5eb259cd81bcd`，含 zwrt-olt/network/pon/wireless/dropbear/firewall）已存 `pre-v3-upgrade-backup-20261218/`；上传核对哈希并 `sysupgrade -T -F` 预演通过；22:55:58 CST `sysupgrade -F /tmp/fttr-512m-v3.bin`，22:58 上线，uptime reset。核对：`/etc/zwrt_version=3.0.5`、`/usr/sbin/zte-core` md5 **b3b9639fe5a0f0871c7f5ad4e58c0a04**（v3）；`npu.ko` ec9325…、kallsyms lookup_gem在、npu coresize581632；daemon pid7675 自动 running、无fault；配置46e4恢复；state online1/bridged1、ONU#1 GM232 authenticated/ctc_65530/bridged5/5/GEM256、alarm0。GM232 OEM cspd 重启后又误配 nbif3 `192.168.10.3/24`，手动删除（可回滚，删除后可立即 apply）→ `run apply --ttl 300` APPLY_OK → `extend 600` → VERIFY_OK。真实 netns LAN客户端 E2E：ping3/3 ttl63（RTT2.06–3.05ms）、HTTP200/664B/time1.105s、HTTPS200、SSH banner；主猫 conntrack .2↔.1 ICMP/TCP80/443/22双向、fttr0 rx41 tx301 rxe0、load0.60、ftr_mac_table gem256。onu独立复测 ping3/3+curl200/664B+raw_tcp10（fttr0 rx43→109含dataplane测试）。RC1 v3 E2E证据：`evidence/main_after_v3_flash_20261218.txt`、`main_after_v3_e2e_20261218.txt`、`gm232_apply_v3_20261218.txt`、`gm232_verify_v3_20261218.txt`、`jump_lan_client_final_v3_e2e_20261218.txt`。

## 5. RC1 候选固件与产物（v3 构建，已部署验证；非最终封板）

**清理后的扁平 RC1 交付目录**：`/Users/heroicus/测试/fttr-release-20261218/v3.0.5-fttr-rc1/`（`release/`、`kmods/`270、`packages/`8、`zte-core-bin/`1、报告、校验清单与说明）；压缩包：`/Users/heroicus/测试/fttr-release-20261218/v3.0.5-fttr-rc1.tar.gz`（旁附 `.md5`/`.sha256`）。原始嵌套归档 `/Users/heroicus/测试/fttr-release-20261218/release-fttr-20261218-v3/release-fttr-20261218-v3/` **仅作为原始构建归档保留、不再作为交付根**；v2 回退镜像（`0d4ce8a5…`）与 v1 对照、刷前配置备份 `pre-upgrade-backup-20261218/`/`pre-v2-*`/`pre-v3-*` 均保留（含凭据，600权限，不入库）。

| RC1 v3 产物 | 大小 (B) | MD5 |
|---|---:|---|
| `release/G100SP-17N3-512M-sysupgrade.bin`（本机 RC1 候选部署） | 29399711 | `46e247893dae65cff4a33d24a431931d` |
| ↳ SHA256 | — | `0011f77dc412363e5797570db3ba08728362148c54161a714013486462706a80` |
| `release/G100SP-17N3-256M-sysupgrade.bin` | 29399445 | `bd0c3a50ecc47be160dd35e4cc6a5806`（构建校验通过，未用于本机） |
| `release/G100SP-17N6-512M-sysupgrade.bin` | 29399669 | `f630f5f07ccfa3fadc4872b8ff5fd011`（同上） |
| `release/G100SP-17N3-512M-transit.itb` | — | `d9ba00a87881415eb32e33419e4807b3` |
| `packages/zte-core-3.0.5-r36.apk` | — | `c6fcb6bb6cbf892b1734c39ab619656e` |
| `kmods/kmod-zte-npu-7.3.8-r21.apk` | — | `f6bf7c2aa114ddb0507b410e766379d5` |
| `kmods/kmod-zte-npu-pon-7.3.8-r21.apk` | — | `4cfc3c459bc734b91d6155f9e5b489cb` |
| 镜像内 `/lib/modules/7.3.8/npu.ko`（stripped，rootfs+transit/full initrd一致） | 910504 | `ec93250d263682163126509d48361d06` |
| 镜像内 `/usr/sbin/zte-core`（stripped） | 2165427 | `b3b9639fe5a0f0871c7f5ad4e58c0a04` |
| 构建树未剥离 `zte-core`（`zte-core-bin/zte-core`） | 2167640 | `35cf5e420206405898f74b3b1eeb4561` |
| 主猫持久化 `/etc/config/zwrt-olt`（备份恢复） | 239 | `46e4edafe9d304f909131cd1b4817e7c` |
| `/etc/init.d/zwrt-olt` | 17254 | `7b4402114d31b2373ac839a77253a5db` |

**校验清单分类（RC1 交付根）**
- `MD5SUMS.txt`：**精简交付校验（MD5）**，覆盖核心镜像/关键 APK/`zte-core-bin/zte-core`/`RELEASE-REPORT-zh.md` 等最终交付物（见 `CHECKSUMS-README-zh.md` 完整分类）。
- `SHA256SUMS.txt`：与精简 MD5 相同范围的 SHA256 校验。
- `MD5SUMS.full.txt`：原完整归档 `MD5SUMS.txt` 的只读副本/全量 MD5，**304 项 = release 25 + kmods 270 + packages 8 + zte-core-bin 1**；用于开发/整包归档逐文件完整性核对（范围是三级构建产物，不含后加的报告/清单）；普通使用者验精简清单即可。
- `release/SHA256SUMS*.txt`：OpenWrt stage 原始镜像/迁移工具校验；`CHECKSUMS-README-zh.md` 解释各清单用途，避免混用。
配置保留注意：候选镜像默认 `/etc/config/zwrt-olt` 为 `enabled=0/legacy`（遵守仓库默认不自启不变量）；sysupgrade均由平台自动备份/恢复保留设备上的 `enabled=1/loid_pw/ctc_65530/custom/subGateway` 配置。若清配置重刷，必须显式恢复该文件（及 network/pon/wireless/dropbear/firewall 等）后再启用。
**版本标识**：v3/RC1 与 v2 的 `/etc/zwrt_version=3.0.5`、`DISTRIB_REVISION=r0+90-0f77866ad8` 字符串相同（构建基点/版本号未 bump，RC1 是发布候选标签而非固件内版本号）；识别 RC1 应核对镜像 md5 `46e24789…`、stripped zte-core md5 `b3b9639f…` 与 APK `c6fcb6bb…`，不能只看 version/revision 字符串。后续若重新构建新 RC 将另发产物/标签，不覆盖本 RC1。

## 6. 部署/升级记录与回滚

- 适用镜像判定：主猫 `/tmp/sysinfo/model=ZTE ZXEN G100S-17N3`、compatible `zte,g100s-17n3`、MemTotal 372488k、mtd7 kernel 16MiB + mtd8 ubi 464MiB（UBI rootfs 20.8MiB + rootfs_data 418MiB）、U-Boot V2.0.0P1N5 → 仅 512M 变体，fwtool metadata compat 2.0 与板型匹配；256M/17N6 禁用。
- sysupgrade 因本地构建镜像无发行签名需 `-F`（`sysupgrade -T -F` 预演通过后 `sysupgrade -F /tmp/fttr-512m-v2.bin`；v3 同理 `sysupgrade -F /tmp/fttr-512m-v3.bin`）；平台写入前校验 tar/FIT/rootfs，写 rootfs 回读 SHA256 再写 kernel 回读，失败不自动重启。单 UBI 无 A/B 回滚分区，恢复依赖串口/U-Boot/TFTP/恢复镜像；旧 overlay 备份脚本仅适用于旧 3.0.2，刷后不假设直接回滚旧模块。
- 本轮候选 v3 已成功上线验证；回退镜像 v2（`0d4ce8a5…`，TCP已修、无t10通用适配）保留工作区；如需回退可在确认后再次 sysupgrade v2；v1（751签名错误）仅作对照。

## 7. RC1 验证矩阵、未测项声明与评审整改状态

**A. 已验证（本轮 RC1 证据范围）**

| 项目 | 状态 | 证据/说明 |
|---|---|---|
| 主猫 GPON 上行 BWmap/OMCI Attr4 修复（t1） | 已验证 | v2/v3 固件上线后 GM232 authenticated/GEM256，原始100帧实测，fttr0 RX增长、TCP/HTTP E2E成功；`cargo test` 回归。 |
| 751 v2 RX 分流修复 | 已验证 | 新 npu ec9325…加载、kallsyms lookup_gem；v2/v3 TCP/HTTP/HTTPS/SSH经LAN E2E成功，eth0无TCP泄漏（dataplane抓包）。 |
| GM232 nbif3 L3+策略路由+NAT（t3） | 已验证/已回滚 | preflight/apply/verify/TTL watchdog自动回滚/手动rollback、真实LAN ICMP/TCP。注意OEM cspd重启后可能误配nbif3 LAN地址需手工删除；OEM wansrcnat优先命中。 |
| t10 通用ONU适配 | 单元/模拟+GM232真机已验证；其他厂商未测 | ME277/278/ONU-G选项动态选择、安全Create/回退、attr4拒绝重试、auto认证回退；mock6类厂商变体，cargo 110 passed；GM232真机走既有ctc_65530路径正常。 |
| 前端/多拨/跨包页面 | 静态/Node/Python测试通过；真机交互未全面验证 | accel/ui suites、multidial_ui/pages/verify.py等；无本轮真实浏览器逐页验收证据。 |
| t9 LAN TCP吞吐 | 已测 | 单流U62.19/D94.12Mbps；多流/双向数据§8。 |
| t12 光口raw能力 | 短测 | GPON US授权65.536Mbps硬上限；下行raw≈1.057Gbps discard0、GM232 CPU97.9%；§9。 |
| 配置回滚/持久化/健康 | 已验证 | 三次sysupgrade备份恢复、rollback脚本、最终回滚后健康。 |

**B. 待验证/不在 RC1 通过范围（最终封板前必须补验或明确免责）**

| 项目 | 当前状态 | 待办/风险 |
|---|---|---|
| SFP Combo 真机 | 仅内核编译/DTS/DTB/静态前端测试 | 插拔debounce、PCA9535 mux电压、2.5G/1G link/ethtool、回切RJ45、Wi-Fi不掉电、首页真实状态展示均需真机验证。 |
| 多拨真实PPPoE | 单测/配置生成/静态前端通过 | 无真实多账号、未验证并发/主备/掉线切换、VLAN/优先级/流量统计与现网WAN共存。 |
| 固件槽位（fwslot） | 仅静态/diff review | 双槽真实读写、切换回退、断电/签名场景未测。 |
| 真实拓扑/多从猫/多厂商ONU | 仅GM232单在线+幽灵rejected；其余mock | Huawei/FiberHome/Nokia/unknown ONU真实MIB、ME277属性差异、Create拒绝/回退、OLT互操作/长稳未测。 |
| UDP / IPv6 / 满MTU / 分片 / 小包 | 未系统验证 | 本轮主测ICMP+TCP；UDP吞吐/丢包、IPv6 RA/转发、1500/满包/分片/64B小包性能未测。t10 e2e mock不算真机。 |
| WAN/PPPoE转发/NAT回程 | 实验环境仅LAN | 无真实WAN/PPPoE，主猫对GM232 LAN流量的WAN NAT/并发/回程未验证。 |
| 更大GPON上行授权/性能 | 仅当前grant测量 | t12确认1024B/125µs=65.5Mbps；更大BWmap授权（>131Mbps）需设计/验证，本次未改；GM232单核CPU与eth3百兆为已知上限。 |
| 长时间稳定性/环路风险 | 短时测试 | GM232 nbif0在br0的own-address既有告警/L2半环风险未根治；长时高负载、异常回滚、多次重启冷启动一致性待长稳。 |
| 全板型真机 | 仅G100S-17N3 512M实际刷入 | 256M/17N6仅构建校验通过，未真机验证。 |
| t14 及后续新代码 | 未包含在RC1 | t14完成后必须重新构建、测试、出新RC；不得把本RC1当最终封板。 |

**C. 评审问题整改状态**

| 编号 | 评审问题 | 状态 | 处理 |
|---|---|---|---|
| R-01 | 报告/口径称“最终封板完成” | 已整改 | 全文降级为 RC1 候选/未最终封板；标题、§1、§5、本矩阵明确范围。 |
| R-02 | v3产物目录双层同名嵌套 | 已整改 | 原始归档保留不动；新建扁平 `v3.0.5-fttr-rc1/` 与 tar.gz 为交付；校验和旁附。 |
| R-03 | MD5SUMS 304项未分类，缺精简校验/报告未覆盖 | 已整改 | 分类说明270/25/8/1；保留完整 `MD5SUMS.full.txt`；新增精简 `MD5SUMS.txt`/`SHA256SUMS.txt`覆盖核心产物+报告。 |
| R-04 | 分支ahead main、未合并、无tag、merge方式不明 | 已整改 | 确认main为祖先；annotated tag `v3.0.5-fttr-rc1` 指向RC1整改初始提交 `6c9f1c499d9e1b10970e09ef59d8c3930cca3b4f`（tag object `cd8bbddeed695cc6fd774b7c2daea0caa9b71ec2`），该提交相对main ahead12/落后0、可fast-forward但未强改main；tag已push且不复用，后续docs-only勘误提交不改变二进制；方案见§10。 |
| R-05 | 1 ignored测试未说明 | 已整改 | §3记录 `ux3326::tests::real_factory_mtd_extracts_and_verifies_500_bytes` 与 `ZWRT_OLT_FACTORY_MTD` 原因。 |
| R-06 | 报告未列已验证/待验矩阵 | 已整改 | 本节A/B表。 |
| R-07 | v3/v2版本字符串相同易误认 | 已记录 | §1/§5说明版本字符串相同但core/image md5不同，以md5+tag识别RC1。 |
| R-08 | t14新代码未纳入 | 待后续RC | 本RC1不包含t14；t14完成后重建/验证并另打新RC。 |

## 8. 吞吐/极限性能测试（t9）

工具：跳板机 netns macvlan 客户端 `192.168.10.224/24`→GM232 路由/NAT→GEM257→主猫→跳板机 host `192.168.100.100:5203` 的 Python3 TCP 长流（256KiB chunk，SOCKBUF=4MB）；跳板机 host 回环基线 U37.95Gbps/D43.21Gbps 排除工具/CPU 瓶颈。原始日志与表见 `fttr-gm232-nbif3/evidence/t9_perf_summary_20261218.md` 及 `perf_*.log`、`main_perf_multi_1hz.log`、`gm232_perf_multi_1hz.log`。

| 场景 | 时长 | 字节 | goodput | 主猫 CPU busy | GM232 CPU busy |
|---|---:|---:|---:|---:|---:|
| 单流上行 LAN→GM232→主猫→LAN | 30s | 233.3MB | **62.19Mbps / 7.77MB/s** | 19.5% avg（dataplane） | ~基线+sys/softirq |
| 单流下行 主猫→GM232→LAN | 30s | 356.8MB | **94.12Mbps / 11.77MB/s** | 24.9% avg | — |
| 4 流并发上行 | 30s | 254.0MB | **合计67.30Mbps**（45.0+7.0+7.0+8.3） | 26.8% | 51.3%（sys25.7/softirq15） |
| 4 流并发下行 | 30s | 381.7MB | **合计94.83Mbps**（26.0+13.2+20.0+35.6） | 21.9% | 33.1%（≈基线） |
| 双向同时 4U+4D | 20s | U140.5MB+D254.8MB | **U56.08 + D91.66 = 147.73Mbps** | 27.9% | 35.1% |

- 主猫 `fttr0 rx_errors=0`、`tx_dropped=54`（基线不变），loadavg 0.1–0.18；GM232 loadavg 8.0–8.6（基线量级）、`own-address` 计数151–172无暴增、无风暴；主猫 URSM reg24/1e/1f 与 fttr0 字节一致（dataplane 1Hz）。
- **ONU 干净直连基准（不经 eth3/NAT，GM232 本机 nbif3→主猫→LAN）**：下载 128MiB/8.603s=**124.81Mbps**、GM232 CPU busy **100%**（user15.4/sys37.4/softirq47.2），gem257 rx_frames+93520/discard0；上传 98.72MB/15s=**52.65Mbps**、CPU busy **96.7%**（sys55.7/softirq31.1），gem257 tx_frames+68746/discard0；空闲 CPU busy25.2%。GM232 单核 Cortex-A9 ~994MHz（仅CPU0 online），eth3 活动口协商 100M full-duplex。
- **瓶颈结论**：① 下行 LAN ~94–95Mbps 为 **GM232 eth3 100BASE-TX 线速上限**（约100Mbps L2 的理论 TCP goodput≈94Mbps），单流/多流/双向D均封顶且主猫CPU仅22%、GM232 CPU33%≈基线；绕过 eth3 的直连下载可到124.8Mbps 但 GM232 CPU已100%，说明 LAN 客户端下行受 eth3 物理限制。② 上行 LAN ~62–67Mbps 主要受 **GM232 单核 CPU（sys+softirq）**限制：直连上传52.65Mbps 已 CPU96.7%，LAN NAT 多流不提升（GM232 busy均51%、峰值80–100%，主猫CPU~27%）；同时主猫当前 GPON 上行 T-CONT 授权约1024B/125µs≈**65.5Mbps L2 上限**与之叠加（t1 entry1 start320 stop1343）。③ 双向同时 U56.1+D91.7=147.7Mbps 聚合，各自受上述独立上限约束。④ **未达1GbE(~940Mbps)**：需 GM232 eth3 升至千兆并提升 GM232 单核CPU/硬件offload 能力、同时增大 GPON 上行授权；主猫CPU远未饱和，flow offload不能绕过 eth3 物理上限，本次未擅自修改。t9 测试后曾手动 rollback （ROLLBACK_OK reason=manual）并复核 GM232 preflight PASS/ip_forward0/无地址/br0成员不变、主猫3.0.5健康；证据 `gm232_rollback_after_t9_20261218.txt`、`main_health_after_t9_rollback_20261218.txt`、onu `T9-GM232-PERF-PROFILE.md`。t11 v3 验证后 t3 状态见 §6/§7。

## 9. 光口硬件能力补测（t12，dataplane 只读/短时 raw，2026-12-18）

- 模式确认：主猫实际运行 `--mode gpon`，GPON 非对称 **DS 2.48832Gbps / US 1.24416Gbps**；dmesg `GPON-SYM SerDes PLL locked (2.488G US)` 仅指 2.488G 电口 PLL/2x oversampling，不代表上行对称速率。
- **上行 BWmap 硬上限**：业务 alloc/GEM256 grant = **1024B / 125µs = 65.536Mbps L2**。onu raw-bulk 实测 GEM tx 仅 +239,475 帧（≈62Mbps）而 offer 1,964,000 帧，证明发包受授权封顶而非 CPU/应用；与 t9 LAN 上行 62–67Mbps 一致，§8 中“GM232单核CPU”对直连 curl 的影响为辅因，主因是当前 GPON 业务授权硬上限。若需更高上行（t12 提到 >131Mbps 授权方案），必须重新设计/调整主猫 BWmap 授权，本次未改。
- **下行光/GEM 能力**：主猫 fttr0→GM232 raw custom ethertype 0x88b5、1514B、约8s：主猫 fttr0 TX **+1,057,315,439B / +696,592帧 ≈1.057Gbps**；GM232 GEM256 received **+696,551帧 / +1,057,298,157B ≈1.057Gbps**、discard_gem=0、CPU 采样6s busy≈**97.9%**（softirq≈93.9%）、pon0 rx +696,533 / rx_dropped +99,815。证明下行光/GEM 至少可跑到 **1.057Gbps**（不是124Mbps TCP 栈上限）；GM232 单核 CPU 在 raw 下行即接近饱和，实际 LAN 客户端还受 eth3 100M full-duplex 物理上限（§8），故 TCP 实测 D≈94Mbps。/etc 配置/BWmap 未被 t12 修改；测试后无 raw/perf 残留进程。
- 测试后 release 再次核对：主猫 v3 健康（uptime≈325s、load0.07、core b3b963…、npu ec9325…、config46e4、state running/故障false/在线1/桥接1/告警0、fttr0 rx_errors=0，tx_dropped=38 为 raw 洪泛后计数），GM232 `PHASE=rolled_back`、nbif3 无地址、ip_forward=0、无 raw/curl/perf 进程；t13 后续仅只读审计 NPU，不干扰线上。

## 10. RC1 Git 状态、Tag 与主流合并方案

- 当前分支：`fix/fttr-zx201-gpio`。**公开且不再移动的 annotated tag `v3.0.5-fttr-rc1`**：tag object `cd8bbddeed695cc6fd774b7c2daea0caa9b71ec2` → target commit `6c9f1c499d9e1b10970e09ef59d8c3930cca3b4f`（RC1整改初始提交，已push origin）。其后分支上仅有文档勘误提交（修正ahead计数与校验命令说明），**不修改任何固件/源码/二进制**；本报告所在HEAD为文档勘误后的分支HEAD，tag不复用、不移动（tag与目标commit完整hash另见交付根 `RELEASE-TAG.txt`）。
- `main` = `origin/main` = `9b51fd9be43863d4ff378d0305a1347f4b57eb57`；`git merge-base --is-ancestor main v3.0.5-fttr-rc1` 返回0 → **main 是 RC1 tag目标及当前分支祖先**；`git rev-list --left-right --count main...v3.0.5-fttr-rc1` = **`0 12`**（RC1 tag目标领先main 12提交、落后0；t15前HEAD 80d8795ab8领先11）。当前分支因后续doc-only提交再多1，准确值以 `git rev-list --left-right --count main...HEAD` 为准。
- **fast-forward评估**：因为 main 是祖先且 main 无独有提交，技术上 `git merge --ff-only fix/fttr-zx201-gpio` 可由main快进到分支HEAD（含tag后的docs勘误），无需merge commit/无冲突；但这是候选RC1，**本轮未合并/未推送main、未强推改写主流**。最终封板确认后才由队长在main执行FF或PR合并（建议走仓库CI并保留分支/标签）；若t14再增提交，则FF目标为新最终HEAD并另出下一RC。origin分支已推送RC1 tag目标及后续docs勘误（分支HEAD可能领先tag一个文档提交）；tag `v3.0.5-fttr-rc1` 保持指向 `6c9f1c499d…` 不变。
