# ZX279133 双栈 IPsec（BTTL SEC 硬件加解密）分流网关方案

本文记录在 **FerroOS / ZWRT（中兴 ZX279133，如 G100S / G100P / F7015TV3）** 上，利用芯片内置的 **BTTL SEC 硬件加解密引擎（`12000000.crypto`）** 与 **内核态 IKEv2 / IPsec ESP（`xfrm0` 路由模式）** 搭建双栈分流网关的完整思路、实测数据、硬件边界与避坑指南。

> **适用前提**：你拥有一台**自建且可控制 `root` 权限**的双栈 VPS（需在服务端安装 `strongSwan` 并放行 `UDP 500/4500` 或 `ESP`）。普通第三方机场订阅无法使用本方案。

---

## 1. 为什么做这个方案？（与 `mihomo` / `Nikki` 对比）

在 **双核 Cortex-A53 @ 1.20 GHz（无 ARMv8 `aes`/`pmull` 指令扩展）** 的 ZX279133 上，我们对比了三种常见路径：

| 方案 | 代理加密执行位置 | 转发/路由执行位置 | 国内直连 | 优点 | 局限 |
|---|---|---|---|---|---|
| **`mihomo` / `Nikki`（TUN + Fake-IP）** | 用户态 CPU（Go `crypto/tls`） | 有线走 `kmod-npu-tun` 零 `sk_buff` 直注；无线走内核软路径（`428` 补丁自动旁路 Fake-IP） | 走 `zfp-woe-mtk` + `fnoffload` NPU 卸载 | 抗封锁强（VLESS/Reality/Hysteria2），支持域名级分流与普通订阅 | 无 AES-CE 时 `AES-GCM` 较吃 CPU（建议 `ChaCha20-Poly1305`）；常驻内存 ~48–67 MB |
| **本方案：内核 IPsec ESP（`xfrm0` + BTTL SEC）** | **BTTL SEC 硬件引擎**（`rfc4106(gcm(aes))`） | **CPU**（内核路由/策略/XFRM；`ethtool -k pon` 显示 `esp-hw-offload: off [fixed]`） | 走 `zfp-woe-mtk` + `fnoffload` NPU 卸载 | 加解密零用户态拷贝、**0 软件回退**；无需 `mihomo`（`dnsmasq` 分流仅 ~29 MB）；原生单隧道承载 IPv4 + IPv6 | 需自建 VPS；**IPsec / UDP 4500 特征明显，在跨境公网高并发/大流量下易被运营商/防火墙限速或入向阻断** |
| **旁路由（N100 / R5S 等）** | 旁路由 CPU（带 AES-NI/CE） | 旁路由 | G100S 专心做 NPU + Wi-Fi 7 | 轻松跑满 500M–2.5G 且协议不受限 | 需额外硬件 |

### 诚实的硬件边界
1. **NPU 不能硬解 VLESS / Reality / Trojan / Hysteria2**：PPU 微码与 BTTL SEC 硬件只支持 L2/L3/L4 转发、NAT、PPPoE、IPsec ESP（`AES-GCM` / `AES-CBC+HMAC`）及基础对称算法。
2. **IPsec 也只是“SEC 硬件算加解密，转发仍在 CPU”**：驱动未注册 `NETIF_F_HW_ESP`（`esp-hw-offload: off [fixed]`），路由查表与转发仍在 CPU 完成（不过 `406` 驱动已支持 `esp_rss` 与 `esp_ipv6` 接收分流）。
3. **CPU NEON `ChaCha20` 并不慢**：在 G100S 上 `openssl speed -seconds 1 -bytes 16384`（`OPENSSL_armcap=0x1` NEON）实测：
   - `AES-128-GCM`：单核 `32.3 MB/s`（~259 Mbps）｜双核 `63.7 MB/s`（~509 Mbps）
   - `ChaCha20-Poly1305`：单核 `193.4 MB/s`（~1.55 Gbps）｜双核 `382.1 MB/s`（~3.06 Gbps）
   - 若继续使用 `mihomo`，优先选择 **`ChaCha20-Poly1305`** 套件可大幅缓解无 AES-CE 带来的 CPU 压力。

---

## 2. 架构设计（`xfrm0` + `nftables` + `dnsmasq-full`）

```text
LAN (IPv4/IPv6, Wi-Fi 7 / 有线)
  ├─ TCP/UDP 853 (DoT) ──► reject（强制回落路由器 :53，防 DNS 泄露）
  ├─ UDP/TCP 53        ──► dnsmasq-full (dns_redirect=1)
  │                         ├─ 国内域名 (dnsmasq-china-list) ──► 223.5.5.5（返回国内 CDN IP）
  │                         └─ 国外 / AI 域名（含置顶清单）   ──► 1.1.1.1 / 8.8.8.8 / 2606:4700:4700::1111（经 xfrm0 隧道，零污染）
  ├─ 保留段 / 国内 IP (@china_ip, @china_ip6) ──► main 表 ──► pppoe-wan（zfp-woe-mtk / fnoffload NPU 硬解）
  └─ 其余海外 IP (IPv4 + IPv6) ──► nft mark 0x42 ──► table 42 ──► xfrm0 (if_id 42, MTU 1360, MSS 1260, MASQUERADE)
                                                                      │
                                                    BTTL SEC rfc4106(gcm(aes)) 硬件加解密
                                                                      ▼
                                                     VPS xfrm0 (NAT44 + NAT66, eth0 出网)
```

### 关键设计决策
- **用 `xfrm0` 接口（`if_id 42`）而非裸 `ip xfrm policy`**：裸策略容易与 NAT / DNAT / `dir in` vs `dir fwd` 冲突导致回包误进 `INPUT` 卡在 `SYN_RECV`；`xfrm0` 路由模式干净隔离，且配合 `install_routes = no` 绝不污染主路由表。
- **双层 NAT（NAT44 + NAT66）**：G100S 在 `oifname "xfrm0"` 上做 `masquerade`（统一成 `10.250.0.2` / `fd25::2`），VPS 只需对固定 `/30` 和 `/126` 做 `MASQUERADE`，无需感知家宽动态 IPv4 或动态 IPv6 前缀。
- **严格隔离外层隧道与内层流量**：
  - `ip rule pref 500 to <VPS_V4>/32 lookup main`、`ip -6 rule pref 500 to <VPS_V6>/128 lookup main`；
  - `nft` `output` 链首行放行 `esp`、`udp dport { 500, 4500 }` 与 `reserved_v4/v6`（含 VPS 地址）。
- **为什么加 `TCPMSS` 钳制（`1260`）与 `MTU 1360`**：在 `PPPoE (1492)` + `IPv6 (40)` + `UDP (8)` + `ESP/GCM (~50)` 叠加开销下，保守设为 `MTU 1360`、双栈 TCP MSS 统一钳制到 `1260`，可彻底避免路径分片导致的连接卡死。
- **CGNAT 宽带必须走 `UDP 4500`（NAT-T）或 IPv6 外层**：裸 IPv4 ESP（协议 50）无端口号，无法穿透 CGNAT；公网 IPv4 宽带可直接走裸 ESP。

---

## 3. 实测数据（脱敏）

### 3.1 硬件驱动与算法优先级（FerroOS 3.0.4）
- 固件已内置全部 12 个依赖内核模块（`kmod-ipsec`、`kmod-ipsec4`、`kmod-ipsec6`、`kmod-xfrm-interface`、`kmod-iptunnel{,4,6}`、`kmod-crypto-{authenc,gcm,seqiv,echainiv,hmac}`），**无需重编内核**。
- `/proc/crypto` 中 `seqiv(rfc4106-gcm-aes-zx279133)` 优先级为 **`400`**（高于软件实现 `250`），内核 XFRM 自动选中硬件引擎。
- `/sys/kernel/debug/zx279133-ipsec/stats` 显示：`aes_gcm_hw: ENABLED (128/192/256-bit + rfc4106 + kTLS SG ZC)`。

### 3.2 G100S（CGNAT 家宽 ↔ 海外 VPS，IKEv2 `UDP 4500`，`AES_GCM_16-128`）
- **IPv4 外层（NAT-T `UDP 4500`，10s `iperf3`）**：
  - 隧道延迟：`178.6 ms`（`1.1.1.1` `179.5 ms`、`2606:4700:4700::1111` `179.9 ms`）
  - 单流上行（`-P 1`）：**`47.5 Mbps`**，**`CPU busy = 25.1%`**（`usr 1.2%` / `sys 2.2%` / `sirq 21.7%`，受限于家宽 ~50M 上行）
  - 4 流上行（`-P 4`）：**`45.5 Mbps`**，`CPU busy = 43.3%`
  - 硬件 SEC 统计增量：`Enqueued +144,584`、`Completed +144,584`、`Bytes +148.8 MB`、**`Errors = 0`、`Fallbacks = 0`**
- **IPv6 外层（NAT-T `UDP 4500`，切换后全屋实测）**：
  - 隧道延迟：`172.2 ms`（`1300 B` 大包 ping `3/3` 0% 丢包，`172.3 ms`）
  - 双栈出口：IPv4 / IPv6 出口均为 VPS；国内直连走 NPU（`zfp-woe-mtk`，`esp_rss: true`，`esp_ipv6: true`，`error: 0`）
  - 内存：`dnsmasq-full`（加载约 10.7 万条国内域名规则）`VmRSS ≈ 28.6 MB`；移除 `mihomo` 后整机可用内存显著增加
  - 硬件 SEC 累计：`rfc4106(gcm(aes))` `146,344 / 146,344`、`150.1 MB`、**`Errors = 0`、`Fallbacks = 0`**

### 3.3 同芯片对照（F7015TV3，公网 IPv4 ↔ 同一 VPS，裸 IPv4 ESP，`AES-256-GCM`）
- 单流上行（`-P 1`）：**`114–135 Mbit/s`**，`CPU busy = 26.2%`（`softirq ≈ 21%`）
- 4 流 / 8 流上行：`57.7–78.4 Mbit/s` / `86.0 Mbit/s`
- 单流下行（`-R -P 1`）：`33.1 Mbit/s`（同链路明文基线 `40.9 Mbit/s`，主要受跨国链路 RTT 与重传限制）
- SEC 统计：5s `iperf3` `Enqueued +53,668`、`Bytes +57.3 MB`、**`Errors = 0`、`Fallbacks = 0`**

---

## 4. 关键部署步骤（使用占位符，严禁硬编码真实密钥/IP）

### 4.1 服务端（Debian / Ubuntu）
1. 安装 `strongswan-swanctl charon-systemd libstrongswan-extra-plugins iproute2`。
2. 开启双栈转发（`/etc/sysctl.d/99-ipsec-xfrm.conf`）：
   ```ini
   net.ipv4.ip_forward = 1
   net.ipv6.conf.all.forwarding = 1
   ```
3. 创建持久化 `xfrm0`（`if_id 42`、`mtu 1360`、`10.250.0.1/30`、`fd25::1/126`）。
4. 在 `/etc/strongswan.d/charon-no-routes.conf` 设置 `install_routes = no`。
5. 生成 32 字节强 PSK（`openssl rand -base64 32`），写入 `/etc/swanctl/conf.d/router.conf`（`chmod 600`）：
   ```text
   connections {
       router {
           version = 2
           encap = yes
           dpd_delay = 30s
           rekey_time = 0s
           proposals = aes128gcm16-prfsha256-x25519,aes128-sha256-modp2048
           local { auth = psk; id = vps-ipsec }
           remote { auth = psk; id = router-ipsec }
           children {
               xfrm0 {
                   local_ts = 0.0.0.0/0, ::/0
                   remote_ts = 0.0.0.0/0, ::/0
                   esp_proposals = aes128gcm16,aes128-sha256
                   if_id_in = 42
                   if_id_out = 42
                   start_action = none
                   dpd_action = clear
                   rekey_time = 3600s
               }
           }
       }
   }
   secrets {
       ike-router {
           id-1 = vps-ipsec
           id-2 = router-ipsec
           secret = "<REPLACE_WITH_STRONG_PSK>"
       }
   }
   ```
6. **防火墙（主机层 + 云厂商控制台外层安全组两处均需放行！）**：
   - 入站放行：`UDP 500`、`UDP 4500`、`ESP (proto 50)`、`INPUT -i xfrm0`（IPv4/IPv6，**务必放在默认 `DROP` 链之前**）；
   - 转发与 NAT：`FORWARD xfrm0 <-> eth0`、`POSTROUTING -s 10.250.0.0/30 -o eth0 -j MASQUERADE`、`POSTROUTING -s fd25::/126 -o eth0 -j MASQUERADE`；
   - MSS 钳制：`FORWARD` 双向 `TCPMSS --set-mss 1300`。
   - > **注意**：如果 VPS 上有自定义防火墙守护脚本（如 `fw-guard`），请将规则写入该脚本并重启验证持久化。

### 4.2 路由器端（FerroOS / OpenWrt 25.12 `apk`）
1. 安装 `strongswan-swanctl` 及核心插件（先用 `apk add --simulate` 确认不替换 `kernel`/`kmod-*`/`dnsmasq-full`）。
2. `/etc/strongswan.d/charon-no-routes.conf` 设置 `install_routes = no` 与 `interfaces_use = pppoe-wan`。
3. `/etc/swanctl/conf.d/vps.conf`（`chmod 600`）填入 `<VPS_IP_OR_V6>`、同款 PSK、`encap = yes`、`if_id_in/out = 42`、`start_action = start`、`dpd_action = restart`、`close_action = restart`、`keyingtries = 0`。
4. 准备 `/etc/ipsec-gw/`：
   - `geoip_cn.nft` / `geoip6_cn.nft`（大陆 IPv4/IPv6 `interval` 集合，**务必在引用它的 `chain` 之前 `include`**）；
   - `ipsec_gw.nft`：LAN 拒绝 `853`（DoT）、绕过保留段与大陆 IP、其余打 `mark 0x42` 走 `table 42 -> xfrm0`、`forward` 钳制 MSS `1260`、`postrouting` 对 `oifname "xfrm0"` 做 `masquerade`；
   - `dnsmasq.d/`：`00-ai-overseas.conf`（将 Claude / Gemini / ChatGPT / GitHub 等核心域名显式钉到 `1.1.1.1`）+ `10-cn-domains.conf`（过滤掉误匹配 AI/Google 字样的 `dnsmasq-china-list`，指向 `223.5.5.5`）；
   - UCI：将 `xfrm0` 加入 `wan` 防火墙区域；`dhcp.@dnsmasq[0]` 设 `noresolv='1'`、默认上游 `1.1.1.1` / `8.8.8.8` / `2606:4700:4700::1111`、`confdir='/etc/ipsec-gw/dnsmasq.d'`、`dns_redirect='1'`。
5. 持久化与回退：通过 `/usr/sbin/ipsec-gw-ctl {up|down|boot|status}` 配合 `/etc/hotplug.d/iface/98-ipsec-gw`（监听 `wan`/`wan6` `ifup`）与 `/etc/rc.local` 实现开机与重拨自动拉起；切换前务必备份 `/etc/config/{dhcp,firewall}` 与 `/etc/rc.local` 并挂自动回滚看门狗。

---

## 5. 实战避坑记录（重要）

1. **云厂商外层安全组 vs 主机 `iptables`**：主机 `INPUT` 与 `charon` 都正常时，若 `tcpdump -ni eth0 'udp port 500 or 4500'` 仍是 `0` 包，同时路由器 `nft postrouting` 出口计数 `> 0`，应立即检查云厂商控制台外层防火墙是否放行了 `UDP 500/4500`。
2. **严禁在 VPS 添加 `0.0.0.0/0` 的裸 `dir in` `xfrm policy`**：没有 `if_id` 时会拦截全部入站明文流量（包括 SSH 与现有代理服务）。
3. **跨境 `UDP 4500` 大流量入向阻断风险（已实测遇到）**：在一次 20 秒 `144 MB` 的 IPv4 `UDP 4500` 上行 `iperf3` 后，出现 **`UDP 500` 双向正常、IPv4 `UDP 4500` 出向正常，但入向回包在路由器 `raw prerouting` 为 `0` 包**（更换全新本地源端口仍为 `0`），切换至 **IPv6 外层 `UDP 4500`** 后恢复。建议：
   - 长期使用时准备一键回退命令（`ipsec-gw-ctl down`）或保留其他抗封锁隧道方案备用；
   - 避免在单一 `UDP 4500` 上长时间刷满速 `iperf3`；
   - 对延迟敏感且不能容忍协议阻断的场景，优先考虑 `mihomo`（`ChaCha20-Poly1305`）或旁路由。
4. **`fw4` `flow add @ft` 会卡死 LAN 侧 `xfrm0` IPv6（NAT66）TCP 连接（必配！）**：
   - OpenWrt 25.12 的 `fw4` 默认在 `chain forward` 最顶部对所有非组播 TCP/UDP 执行 `flow add @ft`（且 `/usr/share/nftables.d/chain-pre/forward/*.nft` 会被插在 `flow add @ft` **之后**）。
   - LAN 客户端的 IPv6 TCP 经 `xfrm0` NAT66 建连后，一旦进入 `ESTABLISHED` 被 `flowtable` 卸载，就会卡死在 TLS 握手之后（`ping6` 与路由器本机 `curl -6` 正常，唯独 LAN `curl -6` 超时）。
   - **解法**：通过 `firewall` `include` 脚本（`fw4_compatible=1`）在每次 `fw4 reload` 后用 `nft insert rule inet fw4 forward` 将两条豁免规则插在 `flow add @ft` **之前**（仅放行 `xfrm0`，不影响国内直连流量走 `@ft` 与 NPU 硬件卸载）：
     ```nft
     oifname "xfrm0" ct state established,related accept comment "skip_ft_xfrm0"
     iifname "xfrm0" ct state established,related accept comment "skip_ft_xfrm0"
     ```
