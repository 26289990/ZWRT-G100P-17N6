# FerroOS v3.3.1（铁核）· 中兴 G100 系列社区固件

[![Release v3.3.1](https://img.shields.io/badge/release-v3.3.1-2563eb)][release] [![iStoreOS 25.12.6](https://img.shields.io/badge/iStoreOS-25.12.6-0f766e)](https://github.com/istoreos/istoreos) [![Linux 7.3.8](https://img.shields.io/badge/Linux-7.3.8-334155)][kmods]

**FerroOS（铁核）** 是面向中兴 ZX279133 平台 G100 系列光猫的 Rust 驱动 Wi-Fi 7 & FTTR 光路由社区固件（前身为 ZWRT G100 系列），在 LuCI 中统一管理光纤接入、ZFP V4.0 硬件转发、自适应低延迟无线、无线漫游和下联光口。

> **发布状态：`v3.3.1` 正式版** · OTA 稳定频道序号 `331`。修复 3.3.0 下联 FTTR 光口控制路径、激光句柄保持与 NPU 数据通路开关；同步上游 Wi-Fi WOE 硬件表原地无断流更新与控制面加固；内核升级至 `Linux 7.3.8 r25`，新增 CO-RE eBPF/BTF/kprobes 与 `kmod-sched-bpf`、`kmod-netlink-diag`、`kmod-xdp-sockets-diag` 签名源模块。禾扬 256M 仍仅开放内存识别与只读备份。

**[下载 v3.3.1][release]** · [SHA-256 校验清单][sums] · [安装与迁移](docs/INSTALL_GUIDE_ZH.md) · [OTA 更新清单][ota] · [问题反馈](https://github.com/Heroicus/ZWRT-G100S-17N3/issues)

## 选择固件

**先分 17N3 / 17N6，再用 `cat /proc/mtd` 看闪存。** 原厂看 `whole flash`：`20000000` 为 512M，`10000000` 为 256M；已迁移看 `ubi`：`1d000000` 选 512M，`0d500000` 选 256M。原厂双系统、有 `rescue` 分区或布局不符的设备不要直接升级。

**256M 还要核对闪存型号**：Winbond W25N02GV（`ef,aa,22`）继续使用下表流程。禾扬 HYF2GQ4UTACAE（`01,25,01,25`）仅限[只读备份和临时内存启动](docs/G100P_256M_PORT_ZH.md)，请勿写入过渡包、启动环境或正式固件。

### 适用机型与布局

| 版本 | 适用机型与布局 | 同布局升级 | 首次迁移 |
| --- | --- | --- | --- |
| **G100S/P-17N3 512M 版本**<br>`zte,g100s-17n3` | G100S-17N3 及 512M 版 G100P-17N3<br>464M 可用单区 · compat 2.0 | [G100SP-17N3-512M-sysupgrade.bin][n3-512-bin] | [RAM 过渡包][n3-512-ram] · [指南](docs/INSTALL_GUIDE_ZH.md) |
| **G100S/P-17N3 256M 版本**<br>`zte,g100p-17n3-256m` | 256M 闪存版 G100P-17N3<br>213M 可用单区 · compat 1.0 | [G100SP-17N3-256M-sysupgrade.bin][n3-256-bin] | [RAM 过渡包][n3-256-ram] · [指南](docs/G100P_256M_PORT_ZH.md) |
| **G100S/P-17N6 512M 版本**<br>`zte,g100p-17n6` | G100P-17N6，`vid=11`，512M 闪存 / 464M 可用单区，compat 2.0。GN28L96 按对称 10G-EPON、XGS-PON、XG-PON 分别校准。 | [G100SP-17N6-512M-sysupgrade.bin][n6-bin] | [RAM 过渡包][n6-ram] · [指南](docs/INSTALL_GUIDE_ZH.md#n6-transit) |

### 其他 ZX279133 机型

同一主控不代表分区、网口和光模块相同：仅用本机专用的 RAM 镜像验证，不要套用上表固件。

17N6 与 17N3 即使容量相同也不能互刷；过渡包 `.itb` 只用于启动内存系统，不要上传到日常升级页面，日常升级请用对应的 `sysupgrade.bin`。

本固件专注于光路由/Wi-Fi 7/硬件转发与下联光口，**不支持也不计划适配模拟电话口（FXS/VoIP/RJ11）**。

### v3.3.1 更新

- **下联 FTTR 控制面与激光修复**：适配 3.3.0+ 内核将 `fttr_client_isolate`、`fttr_gem_list` 等属性迁移至 `/sys/class/net/fttr0/device/` 的路径（并保留旧路径回退）；`zwrt-olt` 保持持久 `/dev/peripheral` 文件句柄，避免每次 SPI 调用结束后被内核释放回调强制关光；启动/停止 `zwrt-olt` 与 `zte-miniolt` 时同步切换 `fttr_enable` 门控开关。感谢 [mayipashu](https://github.com/mayipashu) 定位并验证三处根因。
- **eBPF / BTF 与签名源模块增强**：内核启用 `CONFIG_DEBUG_INFO_BTF`、`CONFIG_KPROBES`、`CONFIG_KPROBE_EVENTS`、`CONFIG_BPF_EVENTS` 与 `CONFIG_XDP_SOCKETS`，并在 `v3.3.1` 签名内核源补充 `kmod-sched-bpf`、`kmod-netlink-diag`、`kmod-xdp-sockets-diag`（面向 `dae`/`daed` 等现代 eBPF 透明代理，不增加默认固件体积；FullCone NAT 已由固件内核原生 `fw4` 实现并与 NPU UDP 卸载协同，无需旧版 `kmod-ipt-fullconenat`）。
- **同步上游 Wi-Fi WOE 控制面与 Linux 7.3 队列加固**：合入上游 `fxfall/ZWRT` Wi-Fi WOE 控制面加固（兼容现有 Wi-Fi 7 MLO 与休眠门控）：同 MAC 终端属性刷新改为 Make-Before-Break 原地覆写 ZCAM（0 ns 断流，写失败自动退避重试），站点查找升级为 256 桶 O(1) 哈希索引并消除 `sta_on_vport` 路径堆分配，补充 WOE 队列卡死遥测与 Linux 7.3 工作队列接口适配。
- **保留配置与内核模块**：沿用现有单 UBI 分区布局和兼容版本；稳定频道序号 `331`，内核升级至 `Linux 7.3.8 r25`，请使用对应的 `v3.3.1` 签名内核软件源。

### 此前更新摘要（v3.3.0）

- **下联 FTTR 光口硬件转发修复**：修复下联光口（`fttr0`）上行流量固定上送 CPU 的标签映射配置，使其在 NPU 中完成解标并直接参与二三层流表硬件转发；修正首包上送 CPU 路径的 GEM 通道号提取，确保 FDB 学习、隔离校验和连接跟踪正常建立；修正下行硬件查表响应的 GEM 字段位偏移，使下联单播流量可直接由 NPU 封装转发。
- **保留配置与内核模块**：沿用现有单 UBI 分区布局和兼容版本；稳定频道序号 `330`，内核升级至 `Linux 7.3.8 r24`，请使用对应的 `v3.3.0` 签名内核软件源。

### 此前更新摘要（v3.2.2）

- **下联从猫**：缩短 GPON 从猫断电、断纤后的离线识别时间。限制每轮探测开销，区分对端超时和本机故障，避免本机发送失败造成误下线。感谢 [mayipashu](https://github.com/mayipashu) 贡献探测功能。
- **网桥和光口地址**：网桥默认使用出厂基础地址，光口使用标签上的 PON 地址。清空克隆后立即恢复标签地址；默认值不再作为手动覆盖显示，保留真正的自定义地址。
- **256M 闪存**：同一份过渡镜像增加禾扬只读识别，保留 Winbond 流程、213 MiB UBI 和兼容版本 1.0。禾扬尚未实机验收，写入保持关闭。

### 此前更新摘要（v3.2.1）

- **保留配置升级**：开机校时前，备份文件的时间可能比设备时钟晚。现在解包时保留原文件时间，并避免大量时间提示阻塞控制台、误报恢复失败。
- **恢复校验**：压缩包校验失败、归档不完整或实际解包失败时，系统仍会报告失败。配置恢复、固件身份和管理服务的确认条件没有放宽。
- 本次修复在新固件首次启动时生效。使用匹配机型的升级包并保留配置，无需恢复出厂。若仍提示失败，请先检查实际配置和启动日志，不要手动更改确认状态。

### 此前更新摘要（v3.2.0）

- **下联 GPON 从猫接入**：使用 Mini-OLT 服务时，即使已有从猫在线，仍会定期发现新设备。遇到从猫暂时无响应，保留注册状态并延后重试；掉线时清理旧业务。桥接和隔离 VLAN 下发分别校验，失败不再沿用上一次的成功状态。感谢 [mayipashu](https://github.com/mayipashu) 贡献在线发现功能。
- **网络转发**：修正 Wi-Fi 硬件卸载的接收重排和组播发送时序。硬件统计资源用尽时允许继续卸载，未分配统计的流量不计入对应计数。IPv4、IPv6 邻居失效分别处理，为终端和组播表预留空间。更新智能流控队列和连接跟踪容量策略。
- **IPTV 和 IPv6**：修复防火墙没有自动加载组播规则的问题，改善网络重载、接口短暂断开时 DHCPv6 和路由通告的恢复。
- **管理界面**：Mesh 根据主机端口表核对有线终端归属。光口状态读取失败时自动重读一次；首页按接入制式区分标称上下行速率，实际流量单独显示。
- **验证范围**：采用三机型打包、离线协议仿真与镜像校验。此版本未做三机型实网回归，尤其未验证不同品牌从猫热接入和无线休眠唤醒时的丢包表现。

### 此前更新摘要（v3.1.10）

- **修复新建 WAN 接口漏写 proto**：新建 `network.wan` 时现在会同时写入 `proto=pppoe`，不再出现只有接口、账号、密码但 netifd 不拨号（O5 在线仍无网）的情况；旧版已填写宽带账号且缺少 `proto` 的 WAN 会在升级后自动补成 `pppoe`。

- **FTTR 拓扑页只保留实测信息**：移除未实测的 `1:4 分光器`、`0-CPU ZFP+0x0c`、`SDT 0x0c 硬件加速` 和“端到端”文案；显示在线从猫数量、`fttr0` 实际桥接状态以及“尚无 FTTR 从光猫接入”。

- **修复 PON / br-lan 默认 MAC 与光口克隆 MAC 持久化**：默认 PON MAC 使用 `factory_mac + 8`，br-lan 使用标签 `factory_mac`，并迁移旧版固化的 `LA(factory_mac + 8)`；`zte-pon-mgr` 不再删除 `pon.main.macaddr`，能从 `network` 的 PON device 恢复已迁移的自定义值。实测 G100S 冷启动 `pon=factory+8`、`br-lan=factory`，自定义 PON MAC 经 `zte-pon-mgr apply` 后与实际接口、network device 一致，重启后保持。
- **修复 G100S-17N3 下联 FTTR/UX3326S**：`zte-fttrd` 新增 UX3326S 后端，读取 parameter tags 里的 5744 字节 `bob_ux3326s.bin`，按原厂解锁序列、页面布局和 LUT 打包上传校准；DDM 使用 UX3326S 的 `0x6D..0x76` 寄存器。激光控制不再写被内核 allowlist 拒绝的 `0x004400`，改走 `fttr_ctrl enable=1` + `tx_disable=0` 许可后再写真实 PONDIS 位。实测 `calibrated=true`、`laser_on=true`、CRC `0xc04e7e50`、DDM 读数正常。

- **G100S-17N3 SFP/RJ45 通道（自 3.1.7）**：此前误把 PCA9535 @0x22 P1_1 当作 G100S 的 SEL，实际 G100S 的 SEL 是 **P1_2**（`gpio_tbl + 0xff0 = 0xba`），P1_1（`0xb9`）是低有效的 SERDES_EN。现在驱动在切换前先把 P1_1 拉低，再控制 G100S 的 P1_2；G100P-17N3 仍使用 P1_1（由 live `vid=10` 或 G100P model 选择 `zte,sfp-mux-bit-g100p`）。实测 G100S 接 2.5G SFP 模块 `sfp_combo=auto` 时 `2500BASE-X` 起链 2500Mbps/Full、DHCP 正常；`sfp_combo=eth` 保持 LAN1 电口。此前 3.1.6 的极性/引脚描述已作废。
- **继承 3.1.6 的恢复出厂修复**：移除 `istoreos-files` 对 `/sbin/jffs2reset` 的符号链接覆盖，安装 fstools 原生 `factoryreset` 为 `/sbin/jffs2reset`；网页恢复出厂和复位键长按都会真正清空 overlay 并重启。
- 其余继承 3.1.5：SFP 主机模式扩展（HSGMII/USXGMII/2500BASE-X/1G）、多拨每线路 MAC/LOID/SN 上游身份、首页 Combo 提示优化等。

### 此前更新摘要（v3.1.5）

- **2.5G SFP/RJ45 Combo 主机侧扩展**：新增原厂 HSGMII 2.5G force/auto、2500BASE-X/AN、USXGMII 2.5G/2.5GBASE-R 与 1000BASE-X/SGMII 1G 主机模式；`sfp_combo` 支持 `hsgmii`、`hsgmii_an`、`usxgmii`、`usxgmii_noan`、`sfp1g`、`sgmii1g`、`sgmii1g_an`、`1000x_an`、`2500x_an`。
- **修正主机侧配置**：1G SerDes profile（`0x08007c`）、1000BASE-X 的 PCS_MODE=0、1G/HSGMII PCS 重启、MII_CTRL bit5、MAC_FRAME_CFG=0x80000001，以及 SFP 轮询的诊断日志（XMAC3 PCS、`0x0800e4` RX_LOS/CDR）。
- **多拨上游身份扩展**：每条多拨线路新增 MAC、LOID、SN 字段；MAC 建立独立 macvlan 源 MAC，LOID 写入 PPPoE Service-Name，SN 文本自动转十六进制写入 Host-Uniq（也支持 `0x` 十六进制），用于局端按不同身份识别多拨线路。
- SFP 默认模式仍为 `eth`，以保留 LAN1 电口；需要 SFP 时执行 `echo auto > /sys/bus/spi/devices/spi1.0/sfp_combo`。1G SFP 模块可选用 `sfp1g` / `sgmii1g`；2.5G 模块仍需与 2.5G 对端连接。
- 其余继承 3.1.4（G100 镜像内置 strongSwan + jq、Mesh 组网等）。

### 此前更新摘要（v3.1.4）

- **G100S 镜像内置 strongSwan + jq**：`strongswan`、`strongswan-charon`、`strongswan-swanctl`、17 个 `strongswan-mod-*` 与 `jq` 直接打进 G100S-17N3 / G100P-17N3-256M / G100P-17N6 镜像（ROM）；升级后不再依赖 `restore-user-packages` 从官方 packages feed 重装，避免索引不可达时全局 IPsec 隧道失效。`/etc/swanctl/conf.d/vps.conf`、`/etc/ipsec-gw` 等配置与密钥仍走 /etc 备份（不进入公开镜像）。
- 其余同 v3.1.3（Mesh 组网、完整 FTTR 下联光口、上游 444b536c 内核对齐、mcast offload、GPON L2 bridge、OMCI 对时、peers 普查、单一入口首页等）。

### 此前更新摘要（v3.1.3）

- **新增 Mesh 组网（下联 PON 从猫）**：内置上游 `zte-meshd 3.0.0-r18` 与 `luci-app-zte-mesh 3.0.0-r11`（含 `/usr/sbin/zte-meshd`、1905/LLDP/传输/升级后端、`luci-app-zte-mesh` 菜单与 rpcd/ucode 接口），三块 G100 板型镜像均默认包含，支持下联 PON 从猫 Mesh 组网；相关配置见 LuCI 的 Mesh 页面。
- **3 项 zte-pon 上游移植修复**：① `luci-app-zte-pon` 的 `lan_pool` 计算排除 `fttr*` / `mini-olt` 接口，避免把下联光口/从猫网段误计入 LAN 池；② `zte-pon-tools` 在 OMCI MIB reset 时清理 OLT identity；③ `luci-app-zte-pon` 状态页 `pond backend_state` 直接使用中文文案（不依赖 `_()` 翻译）。
- **继承 v3.1.2**：首页联网状态改为后端单一判定（`internet.up`/`reason`=ok/wan_down/pon_offline、`wan.default_route`/`has_default` 要求默认路由，`rpc_pon_is_online()`），前端不再重复推导。
- **继承 v3.1.1**：升级自动保留并重装 overlay 用户插件（sysupgrade 不再依赖 `-k`；`apk update` best-effort；3.0.x / 3.1.0 旧版升级前请先执行一次 [“升级前保留”命令](docs/architecture/15-user-packages-preserve-zh.md)）。

### 此前更新摘要（v3.1.2）


- **首页联网状态改为后端单一判定**：后端新增 `internet` 对象（`up`、`reason` 取值 `ok`/`wan_down`/`pon_offline`、`wan_known`、`wan_up`、`pon_online`），首页 JS 优先读取 `internet.up` 与 `internet.reason`，仅在旧 rpcd 无该字段时回退原逻辑；前端不再重复推导联网状态，避免多源状态互相矛盾。
- **PON 在线判定后端化**：`home_network.inc` 新增 `rpc_pon_is_online()`，由后端统一结合 WAN 与 PON 状态给出联网结论。
- **继承 v3.1.1**：升级自动保留并重装 overlay 用户插件（`sysupgrade` 不再依赖 `-k`，`apk update` 个别源不可达采用 best-effort 不中断重装；`/etc/init.d/restore-user-packages` START=99 + `/usr/sbin/restore-user-packages`）。**从 3.0.x / 3.1.0 旧版升级前仍请先执行一次 [“升级前保留”命令](docs/architecture/15-user-packages-preserve-zh.md)**；3.1.1 起后续升级不再需要。

### 此前更新摘要（v3.1.1）


- **升级自动保留用户插件**：`sysupgrade` 现在总是把 overlay 已安装软件包清单写入备份（不再依赖 `-k`）。新增 `/etc/init.d/restore-user-packages`（START=99，procd）与 `/usr/sbin/restore-user-packages`：首次开机等待 WAN/DNS 就绪后执行 `apk update` 并逐个 `apk add` 重装 overlay 包；完成后写 `/etc/backup/restore-user-packages.done`，失败项记录到 `/etc/backup/restore-user-packages.failed`，日志在 `/tmp/restore-user-packages.log` 与 syslog。
- **3.0.x / 3.1.0 旧版升级前特例**：旧版 sysupgrade 仍只有 `-k` 才保存清单。从旧版升 3.1.1 前请先在旧固件 ssh 执行一次 [“升级前保留”命令](docs/architecture/15-user-packages-preserve-zh.md)（`sysupgrade -k -b /tmp/pre.tgz` 并把 `etc/backup/installed_packages.txt` 写入 `/etc/sysupgrade.conf`），再升级；3.1.1 首次开机会自动重装全部 overlay 包。**3.1.1 起之后的每次升级不再需要这条命令**。
- **限制**：清单中的包须仍存在于当前软件源；已下架/旧版独有的包会列入 `.failed`。手工放到 `/etc` 以外的非 apk 文件不在机制内，请加入 `/etc/sysupgrade.conf`（如 `/etc/ipsec-gw`、`/etc/swanctl`、`/etc/strongswan.d` 等已加入）。新镜像自带 rom 包不会重装。
- **继承 v3.1.0 更新**：恢复 3.0.5 风格界面并清理冗长文案/去重菜单入口、Wi-Fi 状态误报修复、多拨页面白屏修复、3.0.6 游戏体验回退修复与一键游戏优先预设、发版前独立审计修复，以及官方 APK 签名 key 沿用等。

### 此前更新摘要（v3.1.0）


- **Wi-Fi 射频状态检测修复**：rpcd 的首页遥测不再只检查不存在的 `phy0.*-ap0` 接口，而是按实际无线设备（`zte-mld0` 等 MLO/MLD 接口及普通单频接口）动态判断；Wi-Fi 正常开启时首页不再误报“无线未开启”。
- **多拨上网页面修复**：补全 LuCI 视图缺失的模块依赖，修复访问多拨页面时的 `ReferenceError: rpc is not defined` 白屏问题，并复核其他 LuCI 视图的模块依赖与运行时错误。
- **修复 3.0.6 后的游戏体验回退**：根据真机复现与源码对比，修正 SQM/NPU/加速相关配置默认值及回退点（详见 Release Notes）。
- **发版前独立审计修复**：合入对 rpcd、前端、OTA 与默认配置的额外修复，更新三块板型的版本元数据为 `3.1.0` / `release_sequence=310`。
- **继承 v3.0.5 / v3.0.6 更新**：三板 `transit.itb` 内置 OTA 验签公钥与 `usign`、迁移脚本 `--auto` 全自动模式、`ota.heroicus.cn` 主镜像与两阶段限速保护、SFP/RJ45 Combo 默认网口模式、通用 GPON 从猫适配与上行 BWmap 续期等。

### 此前更新摘要（v3.0.5）

- **关闭非 WOE 默认 `wifi_d15_en` 防下行黑洞（上游 `1c72222bd4` / `61cfdbbf08`）**：默认设 `wifi_d15_en=0` 并对齐 `TUN` offload 门控，避免关闭 WOE 且开启 `flow_offloading_hw=1` 时 Wi-Fi 单播下行进入空硬件流表黑洞（默认开启 WOE 不受影响）。
- **三板 `transit.itb` 统一内置 OTA 验签公钥与 `usign` + 修复 `zwrt-*` 执行权限**：修复 `v3.0.4` 17N3 过渡包缺失 `/rom/usr/share/zte-ota/keys/release-current.pub` 导致 `sysupgrade -T` 报错 `rc=74` 的问题，并在 Git 与打包脚本中将 `zwrt-env-init-cfg`、`zwrt-boot-{main,rescue,stock}`、`g100s-boot-confirm` 修正为 `0755`，`verify-dual-images.py` 改为三板强制门禁校验。
- **迁移脚本全自动增强**：17N6 `--stock-proof` 与 17N3 256M 备份/阶段一脚本改为按 `name + size + offset` 自动定位原厂 MTD 分区；三板迁移脚本均新增 `--auto` 一键串联模式。
- **核对上游 `050376d6e5`（`dev_queue_xmit` UAF）**：本仓库 `745` 补丁此前已通过 `xmit_rc` 修复该问题，无需重复引入。
- **继承 v3.0.4 更新**：`ota.heroicus.cn` 默认主镜像、两阶段限速保护与并行竞速、`zte-pond` 启动拉起 `pon` 口修复。

### 此前更新摘要（v3.0.3）

- **回收 32 MiB 真实物理内存（移除已证伪 `se-ddr`）**：同步上游 `fxfall/ZWRT` (`c8b2548a5f` / `0fb786356c`)，移除 `325-net-zx279133-npu-seddr.patch` 与 `se_ddr_reserved` 预留（严格保留 16 MiB `se-hash` 与 32 MiB `WOE DDR`），三板可用 `MemTotal` 增加 **32 MiB**（~364 MiB → ~396 MiB），并新增 `ZTE_NPU_CTL_IOC_GET_QOS_TELEMETRY` (`0x0d`) QoS 遥测接口。
- **Linux 7.3 开启 `CONFIG_NF_CONNTRACK_CHAIN_EVENTS`**：同步上游 `06cb70fe5e`（#290），支持多 conntrack 事件订阅者共存。*(注：FerroOS 使用内核 BCM FullCone NAT，不含受 `fullconenat-nft` #277 泄漏影响的模块。)*
- **IPTV 组播体验优化**：同步上游 `32dadc24d2`（`zte-iptv-msd` 4ms 批处理定时器平滑组播 RX 与 `wmem_max` 同步）及 `f189010c38`（`zte-iptv` 一键路由器单线复用预设、默认 IGMPv2）。
- **PON OPSD 极性与显示修复**：同步上游 `5300a814d5`，未接 OPSD 引脚的板型上报 `0xff` 并在 `zte-ponctl` 中显示 `N/A`，不再误报 `OFF`。

### 同布局升级

v2.2.0 / v2.2.1 / v2.3.0 / v2.3.1 / v3.0.0 / v3.0.1 / v3.0.2 / v3.0.3 / v3.0.4 / v3.0.5 / v3.0.6 / v3.1.0 / v3.1.1 / v3.1.2 的 17N3 设备可继续从首页发起 OTA。手动升级请先备份配置，再核对同板型 `.bin` 的 [SHA-256][sums]。

## 开源源码核心目录与文档索引

| 主题 | 源码与文档 |
| --- | --- |
| 平台与硬件 | [设备树与内核](target/linux/zte/) · [硬件档案](docs/HARDWARE_ROADMAP_ZH.md) · [01 NPU、流控与调频](docs/architecture/01-zx279133-npu-sqm-cpufreq.md) · [IPsec SEC 硬件加速指南](docs/IPSEC_SEC_OFFLOAD_GUIDE_ZH.md) |
| 无线与漫游 | [mt76 驱动](package/kernel/mt76/) · [Wi-Fi 7 开关](docs/WIFI7_SWITCHES_ZH.md) · [MLO 与 Mesh](docs/WIFI7_MLO_MESH_GUIDE_ZH.md) · [无线实测](docs/G100_WIFI_VALIDATION_ZH.md) · [02 无线卸载](docs/architecture/02-mt7993-woe-ps-and-wifi7-mlo.md) · [04 FTTR 漫游](docs/architecture/04-fttr-roaming.md) |
| 光口与管理 | [Rust 核心](package/zte/zte-rs/) · [光猫功能验证](docs/PON_VALIDATION_ZH.md) · [03 Mini-OLT 与 10G-EPON](docs/architecture/03-zx279201-miniolt-and-10gepon.md) · [05 LuCI 界面](docs/architecture/05-luci-single-entry-and-quickstart-card.md) · [09 多拨上网与页面审计](docs/architecture/09-multidial-and-ui-audit-zh.md) · [10 FTTR 正式发布报告](docs/architecture/10-fttr-zx279201-gm232-release-zh.md) · [11 上行 BWmap 授权与 RC 验证](docs/architecture/11-upstream-bwmap-grant-and-rc-verification-zh.md) · [12 前端/rpcd 发版前 Review](docs/architecture/12-frontend-rpcd-release-review-zh.md) |
| 安装与升级 | [512M 安装指南](docs/INSTALL_GUIDE_ZH.md) · [256M 移植指南](docs/G100P_256M_PORT_ZH.md) · [07 OTA 接口](docs/architecture/07-zte-ota-api.md) · [08 升级、签名与遥测](docs/architecture/08-upgrade-and-telemetry-contracts.md) |
| 开发与验证 | [构建与迁移工具](tools/g100s-17n3/) · [自动化测试](tests/) · [补丁与软件包索引](docs/architecture/PATCH-INDEX.md) · [3.1.6 发版 Runbook](docs/RELEASE_3.1.6_RUNBOOK_ZH.md) · [3.1.5 发版 Runbook](docs/RELEASE_3.1.5_RUNBOOK_ZH.md) · [3.1.4 发版 Runbook](docs/RELEASE_3.1.4_RUNBOOK_ZH.md) · [3.1.3 发版 Runbook](docs/RELEASE_3.1.3_RUNBOOK_ZH.md) · [3.1.2 发版 Runbook](docs/RELEASE_3.1.2_RUNBOOK_ZH.md) · [3.1.1 发版 Runbook](docs/RELEASE_3.1.1_RUNBOOK_ZH.md) · [3.1.0 发版 Runbook](docs/RELEASE_3.1.0_RUNBOOK_ZH.md) · [升级保留用户插件](docs/architecture/15-user-packages-preserve-zh.md) · [3.1.0 独立审计报告](docs/architecture/13-3.1.0-audit-zh.md) · [社区技术文章](docs/COMMUNITY-POST.md) |

<details>
<summary>历史发布与开发资料</summary>

- [FerroOS 3.1.10](docs/RELEASE_3.1.10_RUNBOOK_ZH.md)
- [FerroOS 3.1.7](docs/RELEASE_3.1.7_RUNBOOK_ZH.md)
- [FerroOS 3.1.8](docs/RELEASE_3.1.8_RUNBOOK_ZH.md)
- [FerroOS 3.1.9](docs/RELEASE_3.1.9_RUNBOOK_ZH.md)

</details>

## 软件源与构建

- **内核模块**：[v3.3.1 签名软件源][kmods] 仅用于匹配的固件构建。旧版设备请保留原软件源，不要混装内核模块。
- **OTA**：[更新清单][ota]与[签名][ota-sig]沿用固定地址。三种板型共用[构建流程](.github/workflows/build-istoreos-g100s.yml)，分别提供软件包清单：[17N3 512M][n3-512-pkgs] · [17N3 256M][n3-256-pkgs] · [17N6 512M][n6-pkgs]。

项目基于 [iStoreOS](https://github.com/istoreos/istoreos)、[OpenWrt](https://openwrt.org/) 和 [ZWRT](https://github.com/fxfall/ZWRT)。感谢 [Allen-1002](https://github.com/Allen-1002) 对平台、G100P 和 Wi-Fi 转发的贡献。项目按 [GPL-2.0-only](COPYING) 发布，各组件遵循各自许可。

[release]: https://github.com/Heroicus/ZWRT-G100S-17N3/releases/tag/v3.3.1
[sums]: https://github.com/Heroicus/ZWRT-G100S-17N3/releases/download/v3.3.1/SHA256SUMS.txt
[n3-512-bin]: https://github.com/Heroicus/ZWRT-G100S-17N3/releases/download/v3.3.1/G100SP-17N3-512M-sysupgrade.bin
[n3-512-ram]: https://github.com/Heroicus/ZWRT-G100S-17N3/releases/download/v3.3.1/G100SP-17N3-512M-transit.itb
[n3-512-pkgs]: https://github.com/Heroicus/ZWRT-G100S-17N3/releases/download/v3.3.1/G100SP-17N3-512M.manifest
[n3-256-bin]: https://github.com/Heroicus/ZWRT-G100S-17N3/releases/download/v3.3.1/G100SP-17N3-256M-sysupgrade.bin
[n3-256-ram]: https://github.com/Heroicus/ZWRT-G100S-17N3/releases/download/v3.3.1/G100SP-17N3-256M-transit.itb
[n3-256-pkgs]: https://github.com/Heroicus/ZWRT-G100S-17N3/releases/download/v3.3.1/G100SP-17N3-256M.manifest
[n6-ram]: https://github.com/Heroicus/ZWRT-G100S-17N3/releases/download/v3.3.1/G100SP-17N6-512M-transit.itb
[n6-bin]: https://github.com/Heroicus/ZWRT-G100S-17N3/releases/download/v3.3.1/G100SP-17N6-512M-sysupgrade.bin
[n6-pkgs]: https://github.com/Heroicus/ZWRT-G100S-17N3/releases/download/v3.3.1/G100SP-17N6-512M.manifest
[kmods]: https://heroicus.github.io/ZWRT-G100S-17N3/kmods/v3.3.1/packages.adb
[ota]: https://heroicus.github.io/ZWRT-G100S-17N3/ota/latest.json
[ota-sig]: https://heroicus.github.io/ZWRT-G100S-17N3/ota/latest.json.sig
