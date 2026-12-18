# ZX279201 → GM232 上下行业务与发布候选 RC2 验证报告（v3.0.5-fttr-rc2，未最终封板）

> **发布状态：Release Candidate 2（候选版本，已验证主体功能与新增可配置 BWmap/共享 LOID 策略，未最终封板）。** 公开 tag `v3.0.5-fttr-rc2` 指向包含本报告的 RC2 提交（精确 tag object/commit 见交付根 `RELEASE-TAG.txt`）。通过项仅限已执行验证范围，未测/待测项见 §7，不构成最终发布/全量认证；RC1 tag 与归档保持不变，不被覆盖。

## 1. RC2 摘要与结论边界

**RC2（`v3.0.5-fttr-rc2`）在 RC1 基础上纳入 t14 可配置 GPON 上行 BWmap 授权（默认 1024B 不变）和可选共享 LOID 策略（默认关闭、安全回退），已完成构建并刷入主猫验证冷启动、新 daemon/status 字段、配置保留与多 ONU 初步共存；仍为候选。**

- 最终部署 RC2：主猫 `FerroOS 3.0.5 / r0+90-0f77866ad8`，`/usr/sbin/zte-core`（stripped，含 t14 + shared-LOID）md5 **`81dbdec010efd433a96db4fb2a6b1812`**（构建树未剥离 `f7e7f7d3833591a80f11aa2063f1f7cd`）；`/lib/modules/7.3.8/npu.ko` md5 `ec93250d263682163126509d48361d06`、kallsyms `zx279133_fttr_rx_lookup_gem` 在、npu coresize581632。
- 冷启动：daemon 自动运行（启动后 pid7892；后续现场策略试验重启为新 pid，仍 running）、无 fault；原 `auth_me=auto` 配置（md5 `08a6357d50e88484cda15815a4480f5f`）经 sysupgrade 自动恢复保留。旧配置缺新项时 init 安全默认：`auth.conf allow_shared_loid=0`，`zwrt-olt policy` 输出 `配置上行BWmap授权字节:0`。
- 新状态字段实际核对（默认单/多 ONU）：`status.上行BWmap = {配置字节:0, 默认字节:1024, 请求字节:1024, 有效字节:1024, 单帧字节:19440, 数据ONU数:1→2, 占用时隙数:1→2, 已裁剪:false, 业务上行上限kbps:65536, 业务上行上限Mbps:65.54, 多ONU单台上限字节:19120→9432}`；双在线 ONU 时默认 1024B 在预算内不裁剪，显示每台上限9432B。`/etc/init.d/zwrt-olt` md5 `99a9448f5e348b39ed573832b1aa32e3`，镜像默认 config `data_grant_bytes='0'`、`allow_shared_loid='0'`。
- 真实多 ONU 初步观察：默认 allow_shared_loid=0 时同 LOID 后续 ONU 被 status4 保护拒绝；现场设 `allow_shared_loid='1'`（auth_me=auto）后先后观察到 **GM232(ZTEGD293AF5C,GEM256)+FTTC(FTTC20250926,GEM258)** 同时 authenticated/桥接（online2/bridged2），以及 **FTTC(GEM258)+STAR(STAR0290A998,GEM259)** 同时 authenticated/桥接（online2/bridged2），均为 `ctc_65530/loid=subGateway`；证明共享 LOID 可选策略在真机多厂商组合生效。无 LOID ME 的 ZTEGD1F0E231 在 `loid_pw` 下仍 rejected（auth_status2/auth_me=itu_256，安全预期）；现场曾试 `auth_mode=accept_any`（auto/shared1）但四只均未认证（GM232/FTTC/STAR rejected0、H3C仍rejected0），已回滚 `loid_pw`；`accept_any` 仅单元 mock 覆盖，真机未成功，需 OpenWrt/H3C 侧补 LOID/CTC 或后续适配。**最终UCI：`auth_mode=loid_pw,auth_me=auto,allow_shared_loid=1,data_grant_bytes未设(默认0)`，config md5 `fab40e47a73f05a5b39d16f3bf704ffb`；末次只读state：online2/bridged2/alarm0 = FTTC20250926(GEM258,ctc_65530,bridge2)+STAR0290A998(GEM259,ctc_65530,bridge5)，GM232当前离线(O2)，H3C ZTEGD1F0E231 rejected2。** 多ONU现场光路存在 O5/O4/O2 波动，长时间稳定性未封板。
- 离线验证：`cargo test -p zwrt-olt` **117 passed / 0 failed / 1 ignored**（RC1为110，新增 t14 3 项+共享LOID 4 项）；`RUSTFLAGS="-D warnings" cargo check -p zwrt-olt --all-targets`、production applet type check、root workspace tests RC=0；`verify_751_transport_matrix.py` py_compile/self-test(8例)/dry-run通过；sh -n/diff-check通过。候选三板固件与270 kmod 已签名打包校验。
- **非最终封板声明**：SFP Combo 真机、多拨真实PPPoE、固件槽位切换、真实多厂商多ONU长稳/共享LOID默认策略复核、UDP/IPv6/满MTU/长稳实际发包、WAN转发、data_grant_bytes放大实测等未最终通过，见 §7。t14 transport matrix `--execute` 因当前GM232/拓扑窗口未实跑，脚本在物理离线时返回 `BLOCKED_PRECONDITION/exit2`，绝不伪造 PASS。

## 2. 交付改动（origin `fix/fttr-zx201-gpio`）

| 提交 | 内容 |
|---|---|
| `3aa65eff16` | t1 Rust：GPON BWmap 去除 OMCI/业务 grant 16B 空洞；`create_gem_port_ctp` Attr4=0x8000；t2/t5/t7 前端/多拨；t6 SFP Combo DTS+750 补丁/front；测试修复。 |
| `2df5de0f50` / `fc1cffa67d` | 751 RX 修复初版→**v2**（md5 `cc239de31af848e62bde83325924a840`）：fttr 非 tag IPv4/IPv6 经 `zx279133_fttr_rx_lookup_gem()` 恢复 GEM；eth0 WAN 不变。 |
| `fd547e4536` / `2776f8f98d` / `c5baaa1f83` / `80d8795ab8` | t9 吞吐、t10 通用 ONU 适配（ONU-G TM选项/ME277/278动态选择/安全Create/attr4拒绝回退/auto ME回退）、t12光口能力、RC1报告。 |
| `6c9f1c499d` (tag `v3.0.5-fttr-rc1`) + docs erratum `107bfa894b`/`198f73b87c` | RC1发布规范整改/扁平归档/校验分类/验证矩阵；RC1 tag object `cd8bbddeed695cc6fd774b7c2daea0caa9b71ec2` 固定不改。 |
| **`3012584cac`** | **t14 可配置 GPON 上行 BWmap**：`PolicyConfig.data_grant_bytes:Option<u32>`（UCI `zwrt-olt.main.data_grant_bytes` 0=默认；256..19120合法；非法/旧配置安全回退0），`grant_size_bytes` 与旧 `upstream_rate_limit_kbps` 取较低交集；daemon `bwmap_grant_plan()`：GPON帧19440B、首保护128B、每active时隙OMCI192B、slot间guard64B；单ONU最大19120B（1223.68Mbps级理论上限但受硬件/对端）；多ONU等分安全裁剪（2数据ONU请求19120→有效9432B，stop=19439无重叠），保留OMCI→data连续0空洞；status `上行BWmap`、policy `配置上行BWmap授权字节`、CLI `--data-grant-bytes`、init sanitize并追加参数；新增 transport matrix 8例脚本与 raw probe/capture C 工具、文档 `11-upstream-bwmap-grant-and-rc-verification-zh.md`。 |
| **`469beb0c1d`** | **可选共享 LOID 策略**：`AuthPolicy.allow_shared_loid`（auth.conf可选第6字段，缺省false、旧5字段兼容、非法拒绝）；daemon重复LOID status4仅在 `!allow_shared_loid` 生效，开启后不同serial仍须各自ME凭证/密码/accept_any通过，错误凭证仍status2/3，通过后独立alloc/GEM/BWmap；init/config `zwrt-olt.main.allow_shared_loid='0'`默认安全；accept_any允许无LOID ME设备（auth_me=none/status1）与共享LOID ONU共存；新增4项 auth_tests；文档11补充。 |

`fttr-gm232-nbif3/`（团队工作区，不入git，避免凭据）：t3脚本/README/evidence（v2/v3 E2E、t9日志、t12/t16报告等）。t14工具/脚本在仓库 `tests/dataplane/verify_751_transport_matrix.py`、`tests/dataplane/tools/{raw_matrix_probe.c,fttr_cap_matrix.c}`。

## 3. 离线与构建验证

| 项目 | 命令 | 结果 |
|---|---|---|
| t14 Rust tests | VM `cargo test --offline --locked -p zwrt-olt`（commit3012584cac） | **113 passed / 0 failed / 1 ignored**；新增 data_grant边界/单ONU ladder/双ONU裁剪等。 |
| shared-LOID tests | 同上（commit469beb0c1d最终源码） | **117 passed / 0 failed / 1 ignored**；新增 `duplicate_loid_protection_remains_default`、`allow_shared_loid_accepts_distinct_serials_on_their_verified_me`、`allow_shared_loid_still_rejects_wrong_credentials`、`accept_any_allows_openwrt_without_loid_me_alongside_shared_loid_onus` 全 ok。 |
| warnings/类型检查 | `RUSTFLAGS="-D warnings" cargo check ... -p zwrt-olt --all-targets`；production zte-core-bin aarch64 check | 均 RC=0（0 warning）。 |
| workspace | root `cargo test --offline --locked --workspace` | ROOT_WORKSPACE_RC=0（65个 test-result ok 块）。 |
| host脚本/工具 | `py_compile`、`--self-test`、`--dry-run`、`sh -n init`、`git diff --check` | SELF_TEST_OK cases=8；dry-run 8例；sh_n_rc=0；pycache已清理不入库；diffcheck=0。transport `--execute` 未在最终GM232窗口实跑，脚本对物理离线返回BLOCKED exit2。 |
| 构建 | VM `make package/zte/luci-app-zte-pon/clean package/zte/zte-core/clean && make -j4`；`stage-dual-release.sh ~/release-fttr-20261218-rc2` | MAKE_RC2B_RC=0、STAGE_RC2_RC=0；三板/270kmod/签名/SHA256校验过；`/usr/sbin/zte-core` stripped `81dbdec0…`、未剥离 `f7e7f7d3…`；镜像内 `npu.ko` ec9325… rootfs/transit/full initrd一致；init `99a9448f…`、默认cfg `33ac4e1e…`含 data_grant_bytes/allow_shared_loid。 |
| ignored 测试 | `ux3326::tests::real_factory_mtd_extracts_and_verifies_500_bytes`（`ux3326.rs:2872`起，t14后行号随文件） | `#[ignore="requires ZWRT_OLT_FACTORY_MTD=/path/to/2-MiB read-only factory MTD dump (real-image extraction test, not skipped protocol coverage)"]`；需真实只读2MiB factory dump，当前无fixture跳过；唯一ignored项，不是失败。 |

## 4. 真机验证时间线（2026-12-18）

1–6. v1 751签名错误→v2 751 v2 修复成功→v3/t10 RC1：见历史提交与RC1报告；RC1 tag/归档保持。
7. **RC1 v3 刷写与验证**：t10通用适配、GM232 ONU#1/GEM256 authenticated、t9/t12、t16 FFE实验等。**t16（onu，FFE）**：OEM table12+wansrcnat路径命中硬件快切 `/proc/ffe/l3_entry_list`（双向NAT tuple，per-entry计数非零）；大流下载94.07Mbps/GM232 CPU busy11.5%、上传约63.7Mbps/CPU busy6.8%→FFE显著释放CPU，上限仍为eth3 100M FDX（下行）与当前BWmap grant65.5Mbps（上行）；实验后全部rollback、netns/uhttpd/tmp清除。证据 `fttr-gm232-nbif3/T16-FFE-REPORT.md`。
8. **四次 sysupgrade（最终 RC2）**：提交 t14 `3012584cac` + shared-LOID `469beb0c1d` → 清理并重编 `zte-core`/`luci-app-zte-pon` → stage RC2 → 复制扁平归档。刷前现网配置已由 captain 切 `auth_me=auto`；sysupgrade备份 `/tmp/fttr-pre-rc2-backup.tar.gz` md5 `f7b9f1242ee450573cbcd522df93ea83`（含 auth_me=auto，存 `pre-rc2-upgrade-backup-20261218/`，600权限）。上传主猫新管理IP `192.168.1.248`（lan5，经跳板），校验镜像 md5/sha、`sysupgrade -T -F`通过；23:29:26 CST `sysupgrade -F /tmp/fttr-512m-rc2.bin`，约2min后上线（uptime reset）。刷后只读核对见 `evidence/t17_main_after_rc2_flash_20261218.txt`、`t17_main_after_rc2_state_20261218.json`：core81dbdec…、npu ec9325…、init99a944…、config08a6…恢复`auth_me=auto`，auth.conf第6行`allow_shared_loid=0`，policy配置授权字节0，state新`上行BWmap`默认1024/有效1024/业务上限65.54Mbps。初次注册FTTC在线；随后GM232恢复O5、状态online2（GM232#1 GEM256认证ctc_65530+bridge5，FTTC#3 GEM258认证ctc_65530+bridge2），GM232本机 `ping -I nbif3 192.168.100.1` **3/3 ttl64 RTT1.03–1.57ms**成功（`evidence/t17_gm232_rc2_e2e_20261218.txt`）。
9. **多厂商共享LOID现场观察（captain执行策略试验，release只读留证）**：默认`allow_shared_loid=0`时STAR与已有同LOID ONU冲突被status4拒绝；captain设`allow_shared_loid=1`并重启daemon后，release捕获 `t17_main_rc2_shared_loid_live_20261218.txt`：GM232(ZTEGD293AF5C,GEM256,bridge5)+FTTC(FTTC20250926,GEM258,bridge2)均authenticated/auth_status1/auth_me=ctc_65530/loid=subGateway，online2/bridged2，BWmap数据ONU2/有效1024/多ONU单台上限9432；随后另一次daemon重启后捕获：FTTC(GEM258,bridge2)+STAR(STAR0290A998,GEM259,bridge5)同LOID同时authenticated/online2/bridged2，GM232当时光路O2离线。ZTEGD1F0E231（无LOID ME）在loid_pw下rejected，accept_any真机放行待验证（mock已过）。现场GM232在多ONU/重启期间出现O5→O4/O2波动；captain随后尝试`auth_mode=accept_any`（auto/shared1）时四只ONU均未认证（GM232/FTTC/STAR rejected0，H3C仍rejected0），已立即回滚`loid_pw`。最终UCI `auth_mode=loid_pw,auth_me=auto,allow_shared_loid=1`；末次状态（`evidence/t17_main_rc2_final_live_20261218.txt`）：online2/bridged2/alarm0，FTTC20250926(GEM258/ctc_65530/bridge2)+STAR0290A998(GEM259/ctc_65530/bridge5)在线，GM232 ZTEGD293AF5C当前离线(光路O2，本机sigpon O2/id255)，H3C ZTEGD1F0E231 rejected(auth_status2/auth_me=itu_256)，BWmap数据ONU2/有效1024/多ONU单台上限9432。GM232的RC2 HTTP/TCP完整成功响应受重启窗口/光路离线干扰未取得完整一组；uHTTPD本机HTTP200/664B与GM232 ICMP3/3为分段证据，不冒充完整HTTP/TCP E2E。RC2默认仍保持`allow_shared_loid=0`，现场最终设1为显式多ONU配置，不属于默认安全基线。

## 5. RC2 候选固件与产物（已部署验证；非最终封板）

**清理后的扁平 RC2 交付目录**：`/Users/heroicus/测试/fttr-release-20261218/v3.0.5-fttr-rc2/`（`release/`25、`kmods/`270、`packages/`8、`zte-core-bin/`1 + 报告/说明/校验）；压缩包 `.../v3.0.5-fttr-rc2.tar.gz` 旁附 `.md5`/`.sha256`。原始 staged 归档 `.../release-fttr-20261218-rc2/release-fttr-20261218-rc2/` 保留用于溯源；RC1目录/tar/tag保留不动；回退候选 v2/v3 RC1 保留；配置备份 pre-upgrade/pre-v2/pre-v3/pre-rc2 共4套保留（含凭据，600，不入库）。

| RC2 产物 | 大小 (B) | MD5 |
|---|---:|---|
| `release/G100SP-17N3-512M-sysupgrade.bin`（本次RC2实际刷入 `192.168.1.248`） | 29399711 | **`43c3212be36e424ed5cac4c2be1bf14c`** |
| ↳ SHA256 | — | **`972ae3d453b691b948f961fbdd8348db4b041e5fb33c195b7c4bd74aec66defd`** |
| `release/G100SP-17N3-256M-sysupgrade.bin` | 29399445 | `8ae76e4c20e682baec8b181b261f4d22`（未刷） |
| `release/G100SP-17N6-512M-sysupgrade.bin` | 29399669 | `5c2b23898caac0d13f90aaead4142762`（未刷） |
| `release/G100SP-17N3-512M-transit.itb` | — | `09dd6b8a8699e763002399c0676720e4` |
| `packages/zte-core-3.0.5-r36.apk`（含t14+sharedLOID） | 1167972 | `45f3881ce9f80813b0ae4f99dbfb6a69` |
| `packages/luci-app-zte-pon-4.0.0-r11.apk`（含init/config新字段） | 87521 | `4415f449513d442f662f11bf3c03a88e` |
| `kmods/kmod-zte-npu-7.3.8-r21.apk` | — | `30575cdcfaa91ebcecfea45015bfb683` |
| `kmods/kmod-zte-npu-pon-7.3.8-r21.apk` | — | `7b73e39367c8923d2213bf764baa459c` |
| 镜像内 `/lib/modules/7.3.8/npu.ko`（stripped，rootfs/transit/full initrd一致） | 910504 | `ec93250d263682163126509d48361d06` |
| 镜像内 `/usr/sbin/zte-core`（stripped） | 2165427 | **`81dbdec010efd433a96db4fb2a6b1812`** |
| 构建树未剥离 `zte-core`（`zte-core-bin/zte-core`） | 2167640 | `f7e7f7d3833591a80f11aa2063f1f7cd` |
| 镜像内 `/etc/init.d/zwrt-olt` | — | `99a9448f5e348b39ed573832b1aa32e3` |
| 刷后恢复的现网 `/etc/config/zwrt-olt`（含auth_me=auto，旧配置缺新项安全默认） | — | `08a6357d50e88484cda15815a4480f5f` |

**校验清单分类（RC2交付根）**：`MD5SUMS.txt`/`SHA256SUMS.txt` 为精简交付清单（38项：镜像/transit/manifest/stage校验/8 packages APK/关键ZTE/NPU kmod与feed元数据/zte-core-bin/报告/README/TAG/校验说明），均逐项验证bad=0；`MD5SUMS.full.txt`为原构建完整304项=release25+kmods270+packages8+ztec-core1，逐项bad=0，供开发/整包审计；`CHECKSUMS-README-zh.md`说明用途和平台验法；`release/SHA256SUMS*.txt`为stage子集。
**版本标识**：RC1/RC2/v2固件内version均3.0.5、revision均r0+90-0f77866ad8（未bump），以二进制md5/tag识别：RC2 512M `43c3212b…`、stripped core `81dbdec0…`、zte-core APK `45f3881c…`；RC1为`46e24789…`/`b3b9639f…`；不可仅看version字符串。

## 6. 部署/升级记录与回滚

- 主猫现管理IP `192.168.1.248/24`（lan5，br-lan仍 `192.168.100.1/24`），经跳板 `user@223.73.47.131:22276` 内 `ssh root@192.168.1.248`；sysupgrade因本地镜像无发行签名需`-F`（`-T -F`预演通过后实刷），平台校验tar/FIT/rootfs+回读SHA256，写失败不自动重启；单UBI无A/B，恢复依赖串口/U-Boot/TFTP。RC2刷前备份md5 f7b9f124…已保留；回退镜像RC1（`46e24789…`）和v2（`0d4ce8a5…`）保留工作区，需回退可再sysupgrade旧镜像。
- RC2现场共享LOID：默认UCI `allow_shared_loid='0'`；captain显式测试设1后最终保留为 `auth_mode=loid_pw,auth_me=auto,allow_shared_loid=1`（config md5 fab40e47…，旧备份 `/tmp/zwrt-olt.before-shared.uci` 等为临时），回滚设0/restart或恢复 pre-rc2 备份。`data_grant_bytes`默认0(1024B)；放大用 `uci set zwrt-olt.main.data_grant_bytes='4096'; uci commit zwrt-olt; /etc/init.d/zwrt-olt restart`（或CLI `zwrt-olt policy --data-grant-bytes ...`），回滚0/restart。放大实测尚未完成，现场配置状态/结果以 captain 最终交接为准。

## 7. RC2 验证矩阵、未测项与评审整改状态

**A. 已验证/本轮新增证据**
- t14 Rust逻辑：数据授权边界256..19120、单ONU ladder 256/1024/2048/4096/8192/16384/19120连续OMCI→data无空洞、双ONU请求19120自动裁剪9432B且末grant stop=19439、CLI/policy/status字段；`cargo test`113项 t14独立提交验证；117项最终含sharedLOID。
- shared-LOID：默认allow0仍status4阻断；allow1不同serial分别ME校验通过后同时online、独立GEM/alloc/BWmap；错密仍拒；accept_any+allow1允许无LOID ME mock第三台online。现场allow1观测到两组同LOID双ONU同时authenticated/桥接（GM232+FTTC；FTTC+STAR），默认0安全保留。
- RC2刷入/冷启动/配置保留/new status字段/新UCI默认回退已真机验证；GM232 ICMP3/3经GEM成功；主猫本机HTTP服务200/664B；t16 FFE命中/Cpu收益作为诊断证据记录，但不能替代RC2 E2E。
- 既有 t9/t12结论仍适用（见§8/§9及历史RC1报告）；751 v2/t10在RC2继续启用（npu/kallsyms/新core）。

**B. 待验证/不在RC2最终通过范围**
| 项目 | 状态/待办 |
|---|---|
| data_grant_bytes 放大真机 | 默认1024 policy/state已核对；4096等放大后的raw/TCP吞吐、多ONU自动裁剪及回滚默认**未完成实测**；需GM232稳定窗口与脚本`verify_751_transport_matrix.py --execute`补跑（离线exit2 BLOCKED，不伪造PASS）。 |
| UDP/IPv6/满MTU/分片 | t14脚本8例self-test/dry-run通过，真机 `--execute` 未跑；不宣称通过。 |
| 多厂商/多ONU长稳 | 现场已接4只不同ONU，allow1观察到双在线/桥接；GM232有O5/O4/O2波动且末次O2离线；最终在线FTTC+STAR、H3C rejected2；`auth_mode=accept_any`现场尝试失败（四只均未认证）已回滚loid_pw；H3C/OpenWrt需适配，长稳/并发/多ONU带宽需复测。 |
| GM232 RC2 HTTP/TCP E2E完整组 | ICMP3/3成功；HTTP/TCP成功响应受daemon重启/光路离线窗口影响未完整取得，待稳定后补验（RC1/v2已有成功历史，不等同RC2回归结果）。 |
| SFP Combo真机 | 仅编译/DTS/DTB/静态UI测试；插拔/2.5G链路/回切等未测。 |
| 多拨真实PPPoE | 单测/配置/静态UI过，真实账号并发/切换未测。 |
| 固件槽位 fwslot | 仅静态/方案；真实读写回退未测。 |
| WAN/PPPoE转发、真实拓扑 | 实验LAN/GM232；无真实WAN/PPPoE转发验证。 |
| 大BWmap/性能上限 | 当前grant65.5Mbps、eth3百兆、GM232单核为已知上限；放大授权后的实际可达上限、其他ONU能力、UDP/小包等未测。 |
| 长时间稳定性/多次重启 | 短时窗口；多ONU现场已见光路波动，不作长稳背书。 |

**C. 评审整改状态（延续t15）**：R-01 RC候选口径保持（本报告明确RC2未封板）；R-02扁平RC2目录/tar已产、原件保留；R-03精简MD5/SHA+完整304分类保持；R-04 RC1 tag不可变保留、新增RC2 tag另发、main未改；R-05 ignored说明更新为2MiB `ZWRT_OLT_FACTORY_MTD`；R-06矩阵更新；R-07版本字符串同需看md5；**R-08 t14/sharedLOID已纳入RC2提交/镜像/报告，R-09 data_grant放大与UDP/IPv6真机--execute、R-10 RC2端到端HTTP/TCP与多ONU长稳仍待补验，不封板。**

## 8. 吞吐/极限性能测试（t9/t12/t16摘要）

- 工具/拓扑：跳板机netns macvlan客户端经GM232 NAT→GEM257→主猫→LAN host Python TCP；跳板host回环U37.95/D43.21Gbps排除工具。原始见`t9_perf_summary_20261218.md`/`perf_*.log`。
- 结果：单流U30 62.19Mbps/7.773MB/s(233.3MB)、D30 94.12Mbps(356.8MB)；4×U合计67.30Mbps、4×D合计94.83Mbps；双向同时4U+4D20s U56.08+D91.66=147.73Mbps。主猫CPU busy19.5–27.9%；GM232单核多流U均51.3%(峰值80–100)、D33%、双向35%，无丢包/风暴。
- t12：GPON DS2.48832/US1.24416Gbps；业务alloc/GEM grant1024B/125µs=65.536Mbps硬上限（raw-bulk GEM tx+239475≈62Mbps vs offered1.964M帧）；raw下行主猫fttr0 TX/GM232 GEM RX≈1.057Gbps、discard0、GM232 CPU≈97.9%→下行光/GEM≥1Gbps但GM232单核/eth3 100M限LAN TCP≈94Mbps。
- t16 FFE：OEM table12+wansrcnat命中硬件FFE；D94.07Mbps CPU11.5%、U≈63.7Mbps CPU6.8%，释放CPU但物理/授权上限不变。

## 9. RC2 Git/Tag/主流关系

- 基线main/origin main `9b51fd9be43863d4ff378d0305a1347f4b57eb57` 是祖先；RC1 tag `v3.0.5-fttr-rc1`→`6c9f1c499d…`保持不动/不复用；main未修改/未强推，仍可FF待封板批准。
- RC2新提交：`3012584cac`（t14）、`469beb0c1d`（shared-LOID）及本报告/校验文档提交；新 annotated tag `v3.0.5-fttr-rc2` 指向最终RC2提交并push origin；精确 tag object、target commit、相对main ahead数记录于交付根 `RELEASE-TAG.txt`，tag不复用。RC2归档与tag对应二进制哈希：512M `43c3212b…`、core `81dbdec0…`、APK `45f3881c…`。

## 11. RC2 现场补充实测 Addendum（tag 后 docs-only，2026-12-18）

> 本节为 RC2 tag `v3.0.5-fttr-rc2` / 归档发布后的现场补充观测，仅追加文档（不改镜像、二进制、RC2 tar 或 tag；tag仍指向 `4829c71d1d…`，归档内报告为tag时快照）。现场最终 UCI：`auth_mode=loid_pw`、`auth_me=auto`、`allow_shared_loid=1`、`data_grant_bytes=4096`（config md5 `3b853a3a69a4c337d774dc6c30f6285e`；grant试验前备份 `/tmp/zwrt-olt.before-grant-test.uci`；镜像默认仍0/0不变）。

1. **共享LOID在线3台**：设 `allow_shared_loid=1` 后稳定窗口达到 **online3 / bridged3**，均 `authenticated/auth_status=1/auth_me=ctc_65530/loid=subGateway`：STAR0290A998（#1，GEM256，桥接5口）、ZTEGD293AF5C GM232（#2，GEM257，桥接5口）、FTTC20250926（#3，GEM258，桥接2口）；H3C ZTEGD1F0E231（#4）`rejected/auth_status=0/auth_me=none/loid=""`。这实证共享LOID策略可在三只不同serial ONU上同时认证并各自分配GEM/桥接。release只读快照（`evidence/t17_main_rc2_posttag_grant4096_live_20261218.txt`）：`运行状态=running、故障状态=false、在线从光猫数=3、已完成桥接下发数=3`；同时存在1条活跃警告告警 `optical_rx_overload`（从光猫#2 GM232，接收光功率读数0.00dBm高于-7.0dBm阈值），提示多ONU/光路读数异常，需衰减/光路复核，不等同故障但属于待处理警告。
2. **data_grant_bytes=4096B 实设与状态回读**：现场设置 `zwrt-olt.main.data_grant_bytes='4096'` 并重启daemon后，`zwrt-olt policy`/state只读核对：`上行BWmap={配置字节:4096, 默认字节:1024, 请求字节:4096, 有效字节:4096, 单帧字节:19440, 数据ONU数:3, 占用时隙数:3, 已裁剪:false, 业务上行上限kbps:262144, 业务上行上限Mbps:262.14, 多ONU单台上限字节:6202}`，daemon running/故障false。说明配置放大与预算计算/状态上报在真机生效；262.14Mbps为当前分配的理论业务上限，不等于实测吞吐。**4096B下GM232 raw/FFE上传吞吐与UDP/IPv6 transport matrix尚未实测**；此时跳板机对GM232 LAN `192.168.10.1` ping/telnet不可达（主猫PON侧该GM232曾authenticated/桥接），缺稳定LAN窗口。回滚默认：`uci set zwrt-olt.main.data_grant_bytes='0'; uci commit zwrt-olt; /etc/init.d/zwrt-olt restart` 或恢复备份；未将未测得吞吐写成通过。
3. **SFP sysfs真机状态机（补充§7）**：现场实测 SFP mux sysfs 状态切换：`mode auto → sfp1g（present=0/active=sfp/speed=1000）→ eth → auto → sfp（speed=2500）→ auto` 全部成功；dmesg显示 `Combo port switched SFP 1000base-x`、`Combo port switched SFP 2500base-x`、`XMAC3 configured`、以及切回RJ45相关日志；写入非法值返回 `EINVAL`；最终恢复 `auto / active=eth / present=0`（当前无物理SFP模块）。因此 SFP 的软件状态机/串行器切换路径从仅静态验证提升为**sysfs真机状态机已验证**；但**物理模块插拔、DDM、真实1000/2500BASE-X link、光模块兼容与回切RJ45带业务仍待验**，不宣称SFP全通过。
4. **accept_any真机尝试**：captain在allow_shared=1下试 `auth_mode=accept_any`，四只ONU（GM232/FTTC/STAR/H3C）均未认证（前3 authenticated? 实际结果rejected0、H3C rejected0），已回滚 `loid_pw`；当前线上如上UCI。`accept_any`无LOID ME放行仅mock覆盖，真机未成功，H3C/OpenWrt设备仍需侧端补LOID/CTC或后续适配。
5. **边界**：GM232 PON侧authenticated/桥接与LAN侧192.168.10.1不可达可同时出现（多ONU/重启后光路或厂商LAN地址波动）；RC2窗口完整GM232 HTTP/TCP成功组、4096B吞吐与UDP/IPv6真机`--execute`仍列为待补验，不影响本节已核对的状态字段与多ONU认证/桥接事实；RC2仍为未封板候选。

