# ZX279201 → GM232 上下行业务、从猫 LAN 接入与发布验证报告（2026-12-18）

## 1. 最终结论

**主猫 ZX201→GM232 上下行业务与 GM232 LAN 接入/路由已实际打通并通过真机验证。**

- 主猫已从 3.0.2 升级到本次构建的 **FerroOS 3.0.5（r0+90-0f77866ad8）**，当前运行新内核模块 `npu.ko` md5 `ec93250d263682163126509d48361d06`（已加载：`lsmod npu 581632`、`/proc/kallsyms` 含 `zx279133_fttr_rx_lookup_gem [npu]`）。
- 主猫 `zwrt-olt` v17（`/usr/sbin/zwrt-olt -> zte-core`）冷启动自动运行，配置恢复为 `enabled=1 / gpon / transparent / loid_pw / ctc_65530 / custom / subGateway`，认证成功，GM232 重新注册（ONU#2/GEM257），`state running、故障=false、已登记2、在线1、已桥接下发1、活跃告警0`，`fttr0 rx` 与 `ftr_mac_table → gem257` 正常。
- 真机 LAN 客户端（跳板机新建 netns macvlan `192.168.10.222/24`/`.223`，默认网关 GM232 `192.168.10.1`）经 GM232 策略路由 + OEM wansrcnat MASQUERADE → nbif3/GEM257 → 主猫：**ICMP 5/5（ttl=63）、HTTP `200` 664B、HTTPS `200`、SSH banner 均成功**；GM232 conntrack 显示 `192.168.10.222/223 → NAT 192.168.100.2 → 主猫`，主猫 conntrack 显示 ICMP/TCP 80/443/22 与 .2↔.1 双向会话，`eth0` 无 TCP 泄漏。
- 离线测试、Rust workspace 全测、含补丁 750/751 的三板固件与 270 kmod 已签名打包并校验。

## 2. 交付改动（origin `fix/fttr-zx201-gpio`）

| 提交 | 内容 |
|---|---|
| `3aa65eff16` | t1 Rust `zwrt-olt`：GPON BWmap 去掉 OMCI/业务 grant 间 16B 空洞（`cursor += omci_size`）；`create_gem_port_ctp` Attr4=0x8000；mock 回归。t2/t5/t7 前端与跨包页面简化、新增多拨 `multidial.js`/rpcd/UCI；t6 SFP Combo DTS + **750** 内核补丁 + `home_rpc.inc` + 首页端口联动；测试更新（含补 `tests/accel/test_upstream_g100.py` 的 `sfp_active/READ_ONCE` 桩）。 |
| `2df5de0f50` | 新增 **751** RX 修复（初版，后被下方 v2 修订替换）与本报告初版。 |
| 最终报告提交 | 751 **v2**（md5 `cc239de31af848e62bde83325924a840`）：删除错误的 metadata 签名判定；对 fttr 非 tag 分支中 `!is_fttr` 的 IPv4/IPv6 帧一律调用 `zx279133_fttr_rx_lookup_gem()`，由 helper 严格按“已学 FTTR SA→active GEM”或“唯一 active GEM 且 DA 为 fttr0/上层桥 MAC”恢复 gem_id，普通 eth0 WAN 帧不变。本报告定稿。 |

`fttr-gm232-nbif3/` 交付目录（团队工作区，不入 git，避免含跳板机凭据）：`gm232_nbif3_attach.sh`（md5 `4859a2240ae1b209627e2d4591fd0b2b`）、`gm232_nbif3_push.py`、`test_gm232_nbif3_attach.sh`（mock `PASS=69 FAIL=0`）、README、`evidence/`（真机 preflight/apply/verify/snapshot/rollback、TCP 根因与最终 E2E 原始日志）。

## 3. 离线验证

| 项目 | 命令 | 结果 |
|---|---|---|
| host 验收套件 | `python3 -B tools/g100s-17n3/run-host-tests.py` | 81 条命令：78 通过；3 条为基线既有 macOS `patch` 无法无 fuzz 重放仓库已有 749 内核补丁（dataplane/woe/replay；对 git HEAD 干净 archive 同样失败，与本次改动无关）。其余前端 Node/Python/PON/accel/UI/多拨/简化页均通过；`git diff --check` 通过。 |
| accel 回归修复 | `python3 -B -m unittest tests.accel.test_upstream_g100 -v` | 5 tests OK（1 skipped） |
| Rust 全 workspace | VM root `cargo test --workspace --offline --locked` | **ROOT_CARGO_RC=0 全部通过**（非 root 下 zte-ota 的 root-only 权限测试会因 uid 非 0 报已知环境限制） |
| Rust 目标 crate | `cargo test -p zwrt-olt --offline --locked` | **107 passed / 0 failed / 1 ignored** |
| cargo check | `cargo check --workspace --offline --locked` | RC=0 |
| 内核补丁 751 v2 | VM 真实编译 `npu.ko` | 未剥离 979696B md5 `a70c41551cec88fd9d5e8660c2435bd6`；交付固件 squashfs/initramfs 内 stripped `npu.ko` 910504B md5 `ec93250d263682163126509d48361d06`（含 `zx279133_fttr_rx_lookup_gem`，vermagic `7.3.8 SMP preempt mod_unload aarch64`）。 |

## 4. 真机验证时间线（release 执行，2026-12-18）

1. **GM232 t3 初测（旧主猫 3.0.2）**：preflight PASS；apply TTL180 → extend600 → VERIFY_OK；watchdog 到期自动 `ROLLBACK_OK reason=watchdog`；真实 LAN 客户端 ICMP 通（4/4、3/3 ttl=63），TCP/HTTP 不通。GM232 上 t1 后 OEM cspd 自动生成的 `.105/table13/wansrcnat` 等非 t3 对象保持不动；t3 只增 `.2/24 + pref1 table100 + main default + GM232NBIF3`，回滚只清自己对象。
2. **TCP/UDP 根因（dataplane）**：TCP SYN 已由 GM232 发出（GM232 AF_PACKET 抓到合法 74B SYN，GEM TX/Q8 计数增长），主猫上却被 `eth0` 收走、`fttr0` 0 个；根因为补丁 744 RX 分流用被 PPU L4 解析改写的 `metadata[0]` 高位当 gem_id → `is_fttr=false`。
3. **受控重启与持久化**：captain 批准热替换 `npu.ko`，因 nft flowtable 持有 `fnoffload` 引用 EBUSY 失败并自动回滚旧模块；随后用户批准重启。dataplane 将 v17/UCI/新 npu 持久化到 overlay，重启后旧 initramfs 旧 npu 被加载，证明需整固件升级。
4. **首次 sysupgrade（v1 751）**：备份配置（`/tmp/fttr-pre-backup.tar.gz` 等，已拷存主机安全目录）→ 上传并核对 512M 镜像 md5/sha256 → `sysupgrade -T -F` 预演 → `sysupgrade -F`。主猫重启至 **3.0.5**（`/etc/zwrt_version=3.0.5`、revision r0+90-0f77866ad8，uptime reset），`npu.ko` 7c2089… 已加载且 kallsyms 新符号在；配置自动恢复 `46e4edafe9d304f909131cd1b4817e7c`（enabled=1/loid_pw/ctc_65530/custom/subGateway）；daemon 自动启动，state 已登记2/在线1/桥接1，fttr0 rx/tx 增长 → **证明新固件冷启动可完成 PON 初始化**。但 v1 751 的 metadata 签名条件实际不匹配，TCP 仍进 eth0（dataplane raw_tcp 10 SYN 均在 eth0，wget 仍超时）。
5. **二次 sysupgrade（最终 v2 751）**：重新制作/校验候选 v2（512M md5 `0d4ce8a52c593cd99940037c0c8e06ba`）；再次 `sysupgrade -b` 备份、`sysupgrade -T -F` 预演、`sysupgrade -F`（约 22:35 CST 发起，22:37 上线）。新系统 uptime reset~48s，version 3.0.5、`npu.ko` md5 **ec9325…**、kallsyms 新符号、npu coresize581632、daemon pid7657 auto running、配置46e4恢复、state running/在线1/桥接1、fttr0 计数增长。
6. **最终 E2E（v2 上线后）**：GM232 重启后重注册为 ONU#2/GEM257，cspd 曾误把 nbif3 配成 LAN 同网段 `192.168.10.3/24` 导致 t3 apply 网关探测失败并自动回滚（ROLLBACK_OK reason=abort）；手动 `ip addr del 192.168.10.3/24 dev nbif3` 清掉该 OEM 误配地址后重新 apply TTL300 → extend900 → VERIFY_OK。真实 netns LAN client：
   - `ping 192.168.100.1` 5/5，`ttl=63`，RTT 1.86–3.13ms；另一轮 3/3 中 2/3（首包 ARP 冷启动丢1）；
   - `curl http://192.168.100.1/` → **HTTP 200**，size=664B，time≈1.04s；`https` → **200**；TCP22 返回 `SSH-2.0-dropbear`；
   - GM232 conntrack：`192.168.10.222/223 → 192.168.100.1:80/443/22` 已 ASSURED/TIME_WAIT，回程源 `192.168.100.2`；`wansrcnat` MASQUERADE 命中 6 包（`! -s 192.168.10.3` OEM 排除项因 .3 已删不匹配 `.2` 流量）；`GM232NBIF3` 链仍为后备 0 命中。
   - 主猫：`fttr0 rx=97 tx=554 rx_errors=0`（上线时 rx≈4），`eth0 rx=662` 无异常增幅；`ftr_mac_table=2c:33:41:17:02:8a gem=257`；conntrack 有 .2↔.1 的 ICMP/TCP80/443/22 双向记录；loadavg 0.69；state 故障=false、告警0。GM232 loadavg ~7.5（基线水平），`dmesg own address` 累计 170（限速基线现象），br0 成员 `eth0 eth1 eth2 eth3 nbif0` 未变，nbif3 未入桥。证据见 `fttr-gm232-nbif3/evidence/main_after_lan_e2e_v2_20261218.txt`、`gm232_after_lan_e2e_v2_20261218.txt`、`jump_lan_client_final_v2_e2e_20261218.txt`、`jump_lan_client_ping5_e2e_v2_20261218.txt`。

## 5. 最终固件与产物（v2，已刷入）

工作区产物：`/Users/heroicus/测试/fttr-release-20261218/release-fttr-20261218-v2/release-fttr-20261218-v2/`（`release/`、`kmods/` 270 个、校验和）。上一版 v1 保留在 `.../release-fttr-20261218-v1-751-signature-broken/` 作对照/回退参考；配置备份在 `pre-upgrade-backup-20261218/` 与 `pre-v2-upgrade-backup-20261218/`（含凭据，权限600，不入库）。

| 最终产物 | 大小 (B) | MD5 |
|---|---:|---|
| `release/G100SP-17N3-512M-sysupgrade.bin`（本机实际刷入） | 29389471 | `0d4ce8a52c593cd99940037c0c8e06ba` |
| ↳ SHA256 | — | `586ac29d26cb84ab5bfa52fb53768130376a3f9ec98812615c1224e8e99338aa` |
| `release/G100SP-17N3-256M-sysupgrade.bin` | 29389205 | 暂见目录 SHA256SUMS（构建校验通过，未用于本机） |
| `release/G100SP-17N6-512M-sysupgrade.bin` | 29389429 | 同上（构建校验通过，未用于本机） |
| `kmods/kmod-zte-npu-7.3.8-r21.apk`（v2 构建） | — | `87df696b7c8402f7b1215b7254a15d56` |
| 镜像内 `/lib/modules/7.3.8/npu.ko`（stripped，rootfs+transit/full initramfs 一致） | 910504 | `ec93250d263682163126509d48361d06` |
| 主猫 `/etc/config/zwrt-olt`（备份恢复，持久化） | 239 | `46e4edafe9d304f909131cd1b4817e7c` |
| `/etc/init.d/zwrt-olt` | 17254 | `7b4402114d31b2373ac839a77253a5db` |

配置保留注意：候选镜像默认 `/etc/config/zwrt-olt` 为 `enabled=0/legacy`（遵守仓库默认不自启不变量）；两次 sysupgrade 均由平台自动备份/恢复保留了设备上的 `enabled=1/loid_pw/ctc_65530/custom/subGateway` 配置。若未来清配置重刷，必须显式恢复该文件（及 network/pon/wireless/dropbear/firewall 等）后再启用服务。

## 6. 部署/升级记录与回滚

- 适用镜像判定：主猫 `/tmp/sysinfo/model=ZTE ZXEN G100S-17N3`、compatible `zte,g100s-17n3`、MemTotal 372488k、mtd7 kernel 16MiB + mtd8 ubi 464MiB（UBI rootfs 20.8MiB + rootfs_data 418MiB）、U-Boot V2.0.0P1N5 → 仅 512M 变体，fwtool metadata compat 2.0 与板型匹配；256M/17N6 禁用。
- sysupgrade 因本地构建镜像无发行签名需 `-F`（`sysupgrade -T -F` 预演通过后 `sysupgrade -F /tmp/fttr-512m-v2.bin`）；平台写入前校验 tar/FIT/rootfs，写 rootfs 回读 SHA256 再写 kernel 回读，失败不自动重启。单 UBI 无 A/B 回滚分区，恢复依赖串口/U-Boot/TFTP/恢复镜像；旧 overlay 备份脚本仅适用于旧 3.0.2，刷后不假设直接回滚旧模块。
- 本次成功上线后旧3.0.5 v1镜像保留工作区；如需回退可再次 sysupgrade v1（但 v1 TCP 仍坏，仅作启动/管理回退）。

## 7. 剩余声明/限制

- 主机套件 3 条 macOS 内核补丁重放失败为基线环境问题（§3）；Linux/GNU patch 已由 dataplane 对 751 v2 预751三文件 dry-run 通过。
- SFP Combo/多拨/跨包页面等已构建/静态验证；SFP 真机插拔/2.5G 链路、多拨真 PPPoE 账号上线仍需专门硬件/账号条件，不在本轮真机窗口内。
- gm232 t3 当前为 applied（TTL 已延长）；重启 GM232 或 watchdog 到期会自动回滚。GM232 OEM `wansrcnat` 排在自定义链前，目前由 OEM 链完成 MASQUERADE；t3 策略路由/接口/备用链已生效，后续若清除 OEM 地址规则则由 `GM232NBIF3` 接管。GM232 上 OEM cspd 给 nbif3 误配 LAN 同网段地址时需先删该地址（可回滚）再 apply。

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
- **瓶颈结论**：① 下行 LAN ~94–95Mbps 为 **GM232 eth3 100BASE-TX 线速上限**（约100Mbps L2 的理论 TCP goodput≈94Mbps），单流/多流/双向D均封顶且主猫CPU仅22%、GM232 CPU33%≈基线；绕过 eth3 的直连下载可到124.8Mbps 但 GM232 CPU已100%，说明 LAN 客户端下行受 eth3 物理限制。② 上行 LAN ~62–67Mbps 主要受 **GM232 单核 CPU（sys+softirq）**限制：直连上传52.65Mbps 已 CPU96.7%，LAN NAT 多流不提升（GM232 busy均51%、峰值80–100%，主猫CPU~27%）；同时主猫当前 GPON 上行 T-CONT 授权约1024B/125µs≈**65.5Mbps L2 上限**与之叠加（t1 entry1 start320 stop1343）。③ 双向同时 U56.1+D91.7=147.7Mbps 聚合，各自受上述独立上限约束。④ **未达1GbE(~940Mbps)**：需 GM232 eth3 升至千兆并提升 GM232 单核CPU/硬件offload 能力、同时增大 GPON 上行授权；主猫CPU远未饱和，flow offload不能绕过 eth3 物理上限，本次未擅自修改。测试后 t3 已手动 rollback（ROLLBACK_OK reason=manual）并复核 GM232 preflight PASS/ip_forward0/无地址/br0成员不变，主猫仍3.0.5 v2健康 online1/bridged1/无fault；证据 `gm232_rollback_after_t9_20261218.txt`、`main_health_after_t9_rollback_20261218.txt`、onu `T9-GM232-PERF-PROFILE.md`。
