-- SPDX-License-Identifier: GPL-2.0-only
-- Native QuickStart quickstart-card-v1 read-only backend for concrete active apps.
-- Aggregates /usr/sbin/sqm-npu-ctl mac-snap + cached zte-app-icons/apps.json into a
-- compact (<4 KB) JSON summary strictly within QuickStart's 8,192-byte response cap.

module("luci.controller.zte_apps_card", package.seeall)

local APP_ALIAS = {
	["在线高清视频"] = "YouTube",
	["影视流媒体"] = "Netflix",
	["游戏直播流"] = "Twitch直播",
	["微信生态服务"] = "微信",
	["抖音视频"] = "抖音",
	["快手视频"] = "快手",
	["爱奇艺视频"] = "爱奇艺",
	["美团生活"] = "美团",
	["知乎社区"] = "知乎",
	["京东商城"] = "京东",
	["百度搜索"] = "百度",
	["代码研发协作"] = "GitHub",
	["Steam联机对战"] = "Steam游戏",
	["Steam游戏下载"] = "Steam游戏",
	["Apple应用商店"] = "App Store下载",
	["Apple系统更新"] = "App Store下载",
	["Windows系统更新"] = "Windows更新",
	["NAS私有云同步"] = "群晖NAS",
	["OneDrive同步"] = "OneDrive",
	["迅雷P2P加速"] = "迅雷下载",
	["飞书协作"] = "飞书"
}

local GENERIC_BUCKETS = {
	["社交通讯服务"] = true, ["手游竞技对战"] = true, ["端游射击联机"] = true,
	["腾讯竞技对战"] = true, ["国际竞技联机"] = true, ["云游戏串流"] = true,
	["主机联机服务"] = true, ["即时音视频通话"] = true, ["语音开黑通话"] = true,
	["实时音视频通话"] = true, ["推拉流直播"] = true, ["加密组网互联"] = true,
	["异地组网互联"] = true, ["BT种子追踪"] = true, ["PCDN边缘缓存"] = true,
	["BT下载传输"] = true, ["电驴P2P传输"] = true, ["电驴P2P节点"] = true,
	["NTP时间同步"] = true, ["阿里加密DNS"] = true, ["腾讯加密DNS"] = true,
	["常规未归类流量"] = true, ["未归类流量"] = true, ["其他流量"] = true,
	["影音流媒"] = true, ["游戏对战"] = true, ["社交通讯"] = true,
	["直播互动"] = true, ["网页资讯"] = true, ["办公协作"] = true,
	["云盘同步"] = true, ["高速下载"] = true, ["代理隧道"] = true,
	["P2P雷区"] = true, ["系统控制"] = true, ["未知应用"] = true
}

local ICON_PACK_CACHE = nil
local ICON_PACK_LOADED = false

local function trim(s)
	return (tostring(s or ""):gsub("^%s+", ""):gsub("%s+$", ""))
end

local function canonical_name(raw)
	local s = trim(raw)
	if s == "" then return "" end
	-- UTF-8 safe strip of "分类 · 应用名" prefix (U+00B7 = 2 bytes \194\183)
	local pos = s:find("\194\183", 1, true)
	if pos then
		s = trim(s:sub(pos + 2))
	end
	if s == "" then return "" end
	return APP_ALIAS[s] or s
end

local function get_icon_pack(jsonc)
	if ICON_PACK_LOADED then return ICON_PACK_CACHE end
	ICON_PACK_LOADED = true
	local fs = require "nixio.fs"
	local raw = fs.readfile("/www/luci-static/resources/zte-app-icons/apps.json")
	if raw and #raw > 0 then
		local parsed = jsonc.parse(raw)
		if type(parsed) == "table" then
			ICON_PACK_CACHE = parsed
		end
	end
	return ICON_PACK_CACHE
end

local function lookup_icon_pos(pack, app_id, app_name)
	if type(pack) ~= "table" then return nil end
	local p = nil
	if type(pack.by_name) == "table" and app_name then
		p = pack.by_name[app_name]
	end
	if type(p) ~= "table" and type(pack.by_id) == "table" and app_id then
		p = pack.by_id[tostring(app_id)]
	end
	if type(p) ~= "table" and type(pack.apps) == "table" and app_id then
		p = pack.apps[tostring(app_id)]
	end
	if type(p) == "table" and type(p[1]) == "number" and type(p[2]) == "number" then
		return { p[1], p[2] }
	end
	return nil
end

function index()
	local e = entry({"admin", "services", "zte-apps", "card"}, call("action_card"))
	e.leaf = true
end

function action_card()
	local http = require "luci.http"
	local jsonc = require "luci.jsonc"
	local sys = require "luci.sys"

	http.prepare_content("application/json; charset=utf-8")

	local raw = sys.exec("/usr/sbin/sqm-npu-ctl mac-snap 2>/dev/null")
	local data = raw and jsonc.parse(raw) or nil
	if type(data) ~= "table" or not data.available then
		http.write('{"available":false,"total_apps":0,"clients":0,"apps":[]}')
		return
	end

	local pack = get_icon_pack(jsonc)
	local clients = type(data.clients) == "table" and data.clients or {}
	local agg = {}

	for _, c in ipairs(clients) do
		local dev = trim(c.hostname)
		if dev == "" then dev = trim(c.ip) end
		if dev == "" then dev = trim(c.mac) end
		if dev == "" then dev = "终端" end
		local apps = type(c.apps) == "table" and c.apps or {}
		for _, ap in ipairs(apps) do
			local app_id = tonumber(ap.app_id) or 0
			local cat_id = tonumber(ap.cat_id) or 0
			local bytes = tonumber(ap.bytes) or 0
			local hits = tonumber(ap.hits) or 0
			local asec = tonumber(ap.active_sec) or 0
			if app_id > 0 and (bytes > 0 or hits > 0) then
				local name = canonical_name(ap.app_name or ap.label)
				if name ~= "" and not GENERIC_BUCKETS[name] then
					local item = agg[name]
					if not item then
						item = {
							id = app_id,
							cat_id = cat_id,
							name = name,
							bytes = 0,
							hits = 0,
							active_sec = 0,
							dev_set = {},
							devs = {},
							dev_count = 0
						}
						agg[name] = item
					end
					item.bytes = item.bytes + bytes
					item.hits = item.hits + hits
					item.active_sec = item.active_sec + asec
					if app_id >= 5000 then item.id = app_id end
					if not item.dev_set[dev] then
						item.dev_set[dev] = true
						item.dev_count = item.dev_count + 1
						if #item.devs < 3 then
							item.devs[#item.devs + 1] = dev
						end
					end
				end
			end
		end
	end

	local list = {}
	for _, item in pairs(agg) do
		item.dev_set = nil
		item.pos = lookup_icon_pos(pack, item.id, item.name)
		list[#list + 1] = item
	end
	table.sort(list, function(a, b)
		if a.bytes ~= b.bytes then return a.bytes > b.bytes end
		return a.hits > b.hits
	end)

	local total_apps = #list
	local out_apps = {}
	for i = 1, math.min(total_apps, 14) do
		out_apps[i] = list[i]
	end

	local payload = {
		available = true,
		total_apps = total_apps,
		clients = #clients,
		icon_ver = pack and pack.ver or "",
		cols = pack and tonumber(pack.cols) or 10,
		rows = pack and tonumber(pack.rows) or 10,
		apps = out_apps
	}
	-- Strict guard well below QuickStart's 8,192-byte card_response_too_large cap
	local encoded = jsonc.stringify(payload)
	while encoded and #encoded > 7400 and #out_apps > 1 do
		out_apps[#out_apps] = nil
		payload.apps = out_apps
		encoded = jsonc.stringify(payload)
	end
	http.write(encoded or '{"available":false,"total_apps":0,"clients":0,"apps":[]}')
end
