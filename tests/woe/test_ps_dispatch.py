# SPDX-License-Identifier: GPL-2.0-only
"""Run the production per-MLD egress workqueue against a deterministic NPU."""
from pathlib import Path
import subprocess
import tempfile
import unittest

SRC = (Path(__file__).resolve().parents[2] / 'package/kernel/mt76/woe/zte_woe.c').read_text()
TYPES = SRC[SRC.index('#define MT7996_PS_BASE'):SRC.index('struct mt7996_zte_woe_ctx {')]
LOGIC = SRC[SRC.index('/* Caller holds ps->lock and RCU'):SRC.index('static struct mt7996_woe_band *\nmt7996_woe_band_by_txq(')]
PRE = r"""
#include <assert.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>
#include <errno.h>
#include <stdbool.h>
typedef uint8_t u8;
typedef uint16_t u16;
typedef uint32_t u32;
typedef uint64_t u64;
typedef int spinlock_t;
typedef int64_t ktime_t;
typedef int64_t s64;
#define U16_MAX UINT16_MAX
#define U32_MAX UINT32_MAX
#define min_t(t,a,b) ((t)(a)<(t)(b)?(t)(a):(t)(b))
#define ktime_get() ((ktime_t)jiffies*1000)
#define ktime_us_delta(a,b) ((a)-(b))
#define WRITE_ONCE(x,v) ((x)=(v))
#define BIT(i) (1U << (i))
#define IEEE80211_MLD_MAX_NUM_LINKS 15
static int reconciles, withdrawals, ack, unbinds;
#define wiphy_work_queue(w,p) do{reconciles++;}while(0)
#define is_valid_ether_addr(mac) ((mac)[0]==2)
struct mutex {int busy;};
struct work_struct {void (*fn)(struct work_struct *);};
struct delayed_work {struct work_struct work; bool queued; unsigned int delay;};
static int held, writes, response, interrupts, observed;
static bool target[48];
#define ETH_ALEN 6
#define MT7996_ZTE_WOE_WTBL_MAX 1024
#define MT_WCID_FLAG_PS 0
#define array_size(a) (sizeof(a)/sizeof((a)[0]))
#define ARRAY_SIZE(a) array_size(a)
#define READ_ONCE(x) (x)
#define test_bit(i,p) ((*(p))&(1U<<(i)))
#define atomic_read(p) (*(p))
#define ether_addr_copy(a,b) memcpy(a,b,6)
#define ether_addr_equal(a,b) (!memcmp(a,b,6))
#define rcu_access_pointer(p) (p)
#define container_of(p,t,f) ((t *)((char *)(p)-offsetof(t,f)))
#define to_delayed_work(w) container_of(w,struct delayed_work,work)
#define mutex_init(p) ((p)->busy=0)
#define mutex_lock(p) do{assert(!held && !(p)->busy); (p)->busy=1;}while(0)
#define mutex_unlock(p) do{assert(!held && (p)->busy); (p)->busy=0;}while(0)
#define spin_lock_init(p) (*(p)=0)
#define spin_lock_irqsave(p,f) do{assert(!held && !*(p)); (f)=1;held=*(p)=1;}while(0)
#define spin_unlock_irqrestore(p,f) do{assert(held && *(p) && (f));held=*(p)=0;}while(0)
#define INIT_DELAYED_WORK(w,fnc) ((w)->work.fn=(fnc))
#define msecs_to_jiffies(n) (n)
#define mod_delayed_work(q,w,d) do{(w)->queued=true;(w)->delay=(d);}while(0)
#define queue_delayed_work(q,w,d) do{if(!(w)->queued){(w)->queued=true;(w)->delay=(d);}}while(0)
#define cancel_delayed_work_sync(w) do{assert(!held);(w)->queued=false;}while(0)
struct ieee80211_sta {u8 addr[6]; u32 depth; u32 cap; bool hold, awake_probe; struct ieee80211_txq *txq[16]; void *drv_priv; bool mlo; u16 valid_links;};
struct mt76_wcid {u16 idx; bool link_valid; unsigned long flags; u8 phy_idx; int non_aql_packets, host_inflight; u16 ps_inflight_limit; bool drain_throttled; struct mt76_wcid *def_wcid;};
static unsigned long jiffies;
static bool zte_tcf_hold = true;
static int readers, unthrottles;
static struct ieee80211_sta stas[10];
#define mt76_wcid_ptr(dev,idx) ((dev)->mt76.wcid[idx])
#define wcid_to_sta(w) ((w)?&stas[(w)->idx]:NULL)
#define rcu_read_lock() do{readers++;}while(0)
#define rcu_read_unlock() do{assert(readers-- > 0);}while(0)
static void ieee80211_sta_ps_aql_limit(struct ieee80211_sta *s,u32 v) {
    assert(held && readers);s->cap=v;
}
static void ieee80211_sta_ps_wake_state(struct ieee80211_sta *s,bool awake) {
    assert(held && readers);s->awake_probe=awake;
}

#define IEEE80211_NUM_TIDS 16
#define atomic64_read(p) (*(p))
#define time_after(a,b) ((long)((b)-(a))<0)
struct ieee80211_sta_ps_window {
    u32 added,taken,queued;
    bool pressure,critical_pressure,air;
};
static struct ieee80211_sta_ps_window win[10];
static void ieee80211_sta_ps_window(struct ieee80211_sta *s,struct ieee80211_sta_ps_window *out) {
    assert(held && readers); *out=win[s-stas];
}
static void ieee80211_sta_ps_hold(struct ieee80211_sta *s,bool v) {
    assert(held && readers);s->hold=v;
}
static u32 ieee80211_sta_ps_backlog(struct ieee80211_sta *s) {
    assert(held && readers);return s->depth;
}
struct mt7996_sta_link {
    struct mt76_wcid wcid;
    u8 woe_vport, rx_pm; bool woe_pm_fallback;
    int woe_ps_wake,woe_ps_sleep,free_no_try; uint64_t host_free;
    struct {u8 flowid_mask;} twt;
};
static int zte_wifi_mld_ps_set(u16 wcid, u8 vport, const u8 *mac, bool ps);
"""
FIXTURE = r"""
struct mt7996_zte_woe_ctx {struct mt7996_woe_ps ps; bool active,ser_in_progress;};
struct mt7996_dev {struct {struct mt7996_zte_woe_ctx *woe; struct mt76_wcid *wcid[1024]; struct mutex mutex; u16 token_count;} mt76;};
static struct mt7996_ps_hw_snap mock_hw = {.valid=true};
static int hw_snaps;
static bool mt76_wcid_set_ps_inflight_limit(void *mdev, struct mt76_wcid *w, u16 lim) {
    struct mt76_wcid *o = w->def_wcid ? w->def_wcid : w;
    u16 prev = o->ps_inflight_limit;
    (void)mdev;
    assert(held && readers);
    o->ps_inflight_limit = lim;
    if ((!lim || (prev && lim > prev)) && o->drain_throttled) {
        o->drain_throttled = false;
        return true;
    }
    return false;
}
static void mt76_wcid_unthrottle_ps_drain(void *mdev, u16 wcid_idx) {
    (void)mdev; (void)wcid_idx;
    assert(!held);
    unthrottles++;
}
static void mt7996_ps_hw_snapshot(struct mt7996_dev *d, u8 band_idx,
                                  struct mt7996_ps_hw_snap *hw) {
    (void)band_idx;
    assert(!held && d->mt76.woe->ps.io.busy);
    hw_snaps++;
    *hw = mock_hw;
}
struct ieee80211_vif {void *drv_priv;u16 active_links,valid_links;};
struct mt7996_vif {u32 woe_link_gen;};
struct mt7996_sta {
    struct mt7996_sta_link deflink;
    struct mt7996_vif *vif;
    u8 deflink_id,woe_auth_bss,woe_auth_bssid[6];u32 woe_link_gen;
    bool woe_rekey_allowed,woe_rearm_tried;
};
struct mt7996_vif_link {struct {u8 idx,band_idx;} mt76;};
struct ieee80211_bss_conf {bool enable_beacon,csa_active; const u8 *bssid;};
static struct mt7996_vif_link viflink;
static struct ieee80211_bss_conf cfg;
#define mt7996_vif_link(d,v,i) (assert((d)->mt76.mutex.busy), &viflink)
#define link_conf_dereference_protected(v,i) (&cfg)
static int zte_wltbl_sta_update(u16 idx,u8 port,const u8 *addr,bool valid) {
    assert(!held && idx==8 && port==17 && addr[0]==2 && !valid);
    withdrawals++;
    return ack;
}
static void mt7996_woe_ps_binding(struct mt7996_dev *d,struct mt7996_sta_link *s,bool on) {
    assert(!held && !d->mt76.woe->ps.io.busy && !s->woe_vport && !on);
    unbinds++;
}
"""
HELPERS = r"""
static struct mt7996_zte_woe_ctx ctx = {.active=true};
static struct mt7996_dev dev = {.mt76.woe=&ctx};
static struct mt7996_sta_link a = {.wcid={.idx=7,.link_valid=true},.woe_vport=17};
static struct mt7996_sta_link b = {.wcid={.idx=9,.link_valid=true},.woe_vport=46};
static const u8 m1[6]={2,0,0,0,0,1},m2[6]={2,0,0,0,0,2};
static void notify(struct mt7996_sta_link *s,bool ps,bool mcu) {
    mt7996_zte_woe_ps_event(&dev,s,ps,mcu);
}
static int zte_wifi_mld_ps_set(u16 wcid,u8 vp,const u8 *mac,bool ps) {
    assert(!held && ctx.ps.io.busy && (vp==17 || vp==46));
    if(vp==17)assert(wcid==7 && ether_addr_equal(mac,m1));
    else assert(wcid==9 && ether_addr_equal(mac,m2));
    writes++;
    if(interrupts) { interrupts=0; notify(&a,!ps,true);observed++; }
    if(response)return response;
    target[vp]=ps;
    return 0;
}
static unsigned int drain(void) {
    unsigned int n=0; struct delayed_work *w=&ctx.ps.work;
    while(w->queued) {
        assert(++n<=300); jiffies+=w->delay;w->delay=0;
        w->queued=false;
        w->work.fn(&w->work);
        assert(!held && !ctx.ps.io.busy);
    }
    return n;
}
"""

TCF_SETUP = r"""
static void attach(void) {
    mt7996_woe_ps_init(&ctx.ps,&dev);
    memcpy(stas[7].addr,m1,6);memcpy(stas[9].addr,m2,6);
    dev.mt76.wcid[7]=&a.wcid;dev.mt76.wcid[9]=&b.wcid;
    ctx.ps.tcf=true;
    a.wcid.phy_idx=b.wcid.phy_idx=1;
    a.woe_pm_fallback=true; b.woe_pm_fallback=true;
    mt7996_woe_ps_owner(&ctx,&a,m1,17,true);
    mt7996_woe_ps_owner(&ctx,&b,m2,46,true);
    assert(!drain() && !writes);
}
static void finish(void) {
    mt7996_woe_ps_stop(&ctx.ps);
    assert(!held && !readers && !ctx.ps.io.busy && !ctx.ps.work.queued);
    assert(!stas[7].cap && !stas[9].cap && !stas[7].hold && !stas[9].hold);
}
"""

TCF_HOLD = TCF_SETUP + r"""
static void service(unsigned int ticks) {
    struct delayed_work *w=&ctx.ps.work;
    assert(w->queued);
    w->queued=false;jiffies+=ticks;
    w->work.fn(&w->work);
    assert(!held && !readers && !ctx.ps.io.busy);
}
int main(void) {
    struct mt7996_woe_ps_peer *p=&ctx.ps.peers[1],*q=&ctx.ps.peers[30];
    struct mt76_wcid owner={.idx=8,.link_valid=true,.non_aql_packets=1};
    attach();
    assert(p->tcf_cookie && q->tcf_cookie && p->tcf_cookie!=q->tcf_cookie);
    notify(&a,true,false);assert(p->holding && !q->holding && stas[7].hold);
    assert(drain()==1 && target[17] && !target[46] && stas[7].cap==1200);
    assert(p->hold_entries==1 && !p->hold_exits);
    a.free_no_try++;
    notify(&a,true,true);notify(&a,true,false);
    assert(!drain() && p->holding && target[17] && p->hold_entries==1);
    notify(&b,true,true);assert(drain()==1 && target[46] && q->holding);
    /* A rising tail is not an idle handover, even past all old timers.
     * Wake keeps ps_aql_limit=1200 & inflight_limit=256 while enabling awake_probe. */
    stas[7].depth=18600;notify(&a,false,true);
    assert(stas[7].cap==1200 && stas[7].awake_probe && a.wcid.ps_inflight_limit==256);
    assert(stas[9].cap==1200 && !stas[9].awake_probe && stas[7].hold);
    for(unsigned int n=0;n<150;n++) {
        a.host_free+=500;stas[7].depth++;service(10);
        assert(p->holding && p->pending && target[17] && !ctx.ps.forced);
    }
    stas[7].depth=0;win[7].queued=1;service(1);
    assert(p->holding && !p->hold_zero);
    win[7].queued=0;
    a.wcid.def_wcid=&owner;owner.ps_inflight_limit=256;owner.drain_throttled=true;
    service(1);
    assert(target[17] && !p->hold_zero);
    /* Multi-STA livelock proof: STA B sleeps under load keeping idm_pending>0
     * and newer dmad descriptors queued (> dmad_target); STA A clears cleanly
     * via monotonic epochs without livelock. */
    owner.non_aql_packets=0;
    mock_hw.idm_started=100;mock_hw.idm_done=100;mock_hw.idm_pending=50;
    mock_hw.dmad_submitted=40;mock_hw.dmad_consumed=30;
    service(1);assert(target[17] && p->hold_zero && p->idm_target==150 && p->dmad_target==40);
    /* IDM not yet caught up to 150 -> wait & count idm_waits */
    mock_hw.idm_started=180;mock_hw.idm_done=140;mock_hw.idm_pending=60;
    service(1);assert(target[17] && p->idm_waits==1);
    /* IDM caught up (160>=150 even with pending=70 from STA B!), DMAD still <40 */
    mock_hw.idm_started=200;mock_hw.idm_done=160;mock_hw.idm_pending=70;
    service(1);assert(target[17] && p->dmad_waits==1);
    /* DMAD consumed advances past 40 even as STA B submits up to 80 (>45,
     * simulating newer pending CPU_DMAD descriptors from STA B!) */
    mock_hw.dmad_submitted=80;mock_hw.dmad_consumed=45;
    /* Just-went-quiet: added/host_free change once, then epochs + clean tick -> quiet==1 */
    win[7].added++;service(1);assert(target[17] && p->dmad_waits==1);
    mock_hw.idm_started=270;mock_hw.idm_done=270;mock_hw.idm_pending=0;
    mock_hw.dmad_submitted=95;mock_hw.dmad_consumed=80;
    a.host_free++;service(1);assert(target[17] && p->dmad_waits==1);
    mock_hw.dmad_submitted=110;mock_hw.dmad_consumed=95;
    int unth_before = unthrottles;
    service(1);assert(!target[17] && !stas[7].hold && !stas[7].cap && !stas[7].awake_probe);
    assert(p->dmad_waits==1);
    assert(!owner.ps_inflight_limit && unthrottles==unth_before+1);
    assert(p->quiet==1 && !p->stalls && !p->holding && p->hold_exits==1 && q->holding && target[46]);
    /* Only sustained (>=3 ticks), non-shrinking critical_pressure allows relief escape. */
    stas[9].depth=6000;win[9].queued=6000;win[9].pressure=true;win[9].critical_pressure=false;
    notify(&b,false,false);service(0);service(1);service(1);service(1);
    assert(target[46] && q->holding && !q->relief);
    /* Shrinking critical_pressure resets relief_ticks and must NOT escape. */
    win[9].critical_pressure=true;
    service(1);assert(target[46] && !q->relief && q->relief_ticks==1);
    win[9].queued=5900;service(1);assert(target[46] && !q->relief && q->relief_ticks==0);
    /* 3 consecutive non-shrinking critical_pressure ticks trigger relief. */
    service(1);assert(target[46] && !q->relief && q->relief_ticks==1);
    win[9].queued=5950;service(1);assert(target[46] && !q->relief && q->relief_ticks==2);
    assert(drain()==1);
    assert(!target[46] && !stas[9].hold && !stas[9].cap && !stas[9].awake_probe && !q->holding);
    assert(q->relief==1 && ctx.ps.forced==1 && !ctx.ps.expired);
    stas[9].depth=0;win[9].queued=0;win[9].pressure=false;win[9].critical_pressure=false;
    /* A second doze during drain immediately disables awake_probe & keeps 1200 cap. */
    a.wcid.def_wcid=NULL;
    notify(&a,true,false);assert(drain()==1);
    stas[7].depth=40;notify(&a,false,false);
    service(1);assert(p->holding && stas[7].cap==1200 && stas[7].awake_probe);
    notify(&a,true,false);assert(drain()==1 && p->holding && p->hold_entries==2);
    assert(target[17] && !target[46] && stas[7].cap==1200 && !stas[7].awake_probe);
    /* Continuous active stream: inflight > 192 blocks cutover (inflight_waits++),
     * drops <= 192 with cleared epochs -> rolling==1. */
    mock_hw.dmad_consumed=mock_hw.dmad_submitted;
    stas[7].depth=0;win[7].air=true;a.wcid.host_inflight=210;
    notify(&a,false,false);service(1);assert(target[17] && p->hold_zero);
    service(1);assert(target[17] && p->inflight_waits==1 && !p->rolling);
    a.wcid.host_inflight=180;
    service(1);assert(!target[17] && p->rolling==1 && !p->holding && !stas[7].cap && !stas[7].awake_probe);
    win[7].air=false;a.wcid.host_inflight=0;
    /* A stalled tail backs off, but a PM event preempts the wait. */
    notify(&a,true,false);drain();stas[7].depth=200;
    notify(&a,false,false);service(0);service(300);
    assert(p->holding && p->stalls && p->pending && ctx.ps.work.delay>1);
    notify(&a,true,false);assert(stas[7].cap==1200 && !stas[7].awake_probe && !ctx.ps.work.delay);
    assert(drain()==1 && target[17]);
    /* A failed wake must not expose the next sleep after four retries.
     * Another peer's new sleep/wake wins scheduling over the backoff. */
    stas[7].depth=0;response=-EAGAIN;
    notify(&a,false,true);service(0);
    int start=writes;
    for(int i=0;i<5;i++) service(ctx.ps.work.delay);
    assert(writes==start+5 && p->backoffs==1 && p->pending);
    assert(!p->wanted && target[17] && p->applied && stas[7].hold && stas[7].cap==1200 && stas[7].awake_probe);
    assert(ctx.ps.work.delay==msecs_to_jiffies(250));
    response=0; notify(&b,true,false);service(0);assert(target[46] && target[17]);
    notify(&b,false,false);service(0);assert(ctx.ps.work.delay==1);
    service(1);assert(target[17] && !target[46] && p->pending);
    notify(&a,true,false);service(0);assert(stas[7].cap==1200 && !stas[7].awake_probe && !p->pending);
    notify(&a,false,false);assert(drain()==2 && !target[17] && !stas[7].hold && !stas[7].cap && !stas[7].awake_probe);
    /* Verify repeated rejections also recover without another PM event. */
    notify(&a,true,false);drain();response=-EAGAIN;notify(&a,false,true);
    for(int i=0;i<6;i++)service(ctx.ps.work.delay);
    assert(p->backoffs==2 && target[17] && p->pending);
    response=0;assert(drain()==2 && !target[17] && !p->holding);
    /* MMIO failure and teardown cannot leave the cap, probe, or FIFO armed. */
    response=-ESTALE;notify(&b,true,true);assert(q->holding);drain();
    assert(!q->bound && !q->holding && !stas[9].hold && !stas[9].cap && !stas[9].awake_probe);
    assert(hw_snaps>0);
    finish();return 0;
}
"""

TCF_OWNERS = TCF_SETUP + r"""
int main(void) {
    struct mt7996_woe_ps_peer *p=&ctx.ps.peers[1],*q=&ctx.ps.peers[30];
    attach();
    /* Keep the old PS route outside a verified 5 GHz, single-link,
     * non-TWT TCF binding. Never bypass the per-station IDM switch. */
    for(unsigned i=0;i<6;i++) {
        ctx.ps.tcf=i!=0; zte_tcf_hold=i!=1;
        stas[7].mlo=i==2; a.woe_pm_fallback=i!=3;
        a.twt.flowid_mask=i==4; a.wcid.phy_idx=i==5 ? 0 : 1;
        notify(&a,true,true);
        assert(drain()==1 && target[17] &&
               (stas[7].mlo ? !stas[7].cap : !!stas[7].cap) &&
               !stas[7].hold && !p->holding);
        notify(&a,false,true);assert(drain()==1 && !target[17] && !stas[7].cap);
    }
    a.wcid.phy_idx=1;
    assert(p->hold_entries==0 && !p->holding);
    notify(&a,true,false);assert(drain()==1 && stas[7].hold);
    u32 old=p->tcf_cookie;
    mt7996_woe_ps_owner(&ctx,&a,m1,17,false);
    assert(!p->bound && !stas[7].hold && !stas[7].cap);
    ctx.ps.tcf_generation=U32_MAX;
    mt7996_woe_ps_owner(&ctx,&a,m1,17,true);
    assert(p->bound && p->tcf_cookie && p->tcf_cookie!=q->tcf_cookie && !p->hold_entries);
    assert(old!=q->tcf_cookie);
    struct mt7996_sta_link alt=a;
    dev.mt76.wcid[7]=&alt.wcid;
    notify(&a,true,true);assert(!drain() && !p->holding);
    notify(&alt,true,false);assert(drain()==1 && p->holding);
    notify(&alt,false,true);assert(drain()==2 && !p->holding && !target[17]);
    alt.twt.flowid_mask=1;alt.rx_pm=2;
    mt7996_woe_ps_owner(&ctx,&alt,m1,17,true);
    assert(!p->pending && !p->holding && !drain());
    alt.twt.flowid_mask=0;
    mt7996_woe_ps_owner(&ctx,&alt,m1,17,true);
    assert(p->pending && p->holding && drain()==1 && target[17]);
    finish();return 0;
}
"""

MAIN = r"""
int main(void) {
    struct mt7996_sta_link stale=a;
    mt7996_woe_ps_init(&ctx.ps,&dev);
    memcpy(stas[7].addr,m1,6);memcpy(stas[9].addr,m2,6);
    a.woe_pm_fallback=true;
    dev.mt76.wcid[7]=&a.wcid;dev.mt76.wcid[9]=&b.wcid;
    notify(&a,true,false); assert(!drain());
    a.rx_pm=2;
    mt7996_woe_ps_owner(&ctx,&a,m1,17,true);
    assert(drain()==1 && target[17] && writes==1);
    mt7996_woe_ps_owner(&ctx,&b,m2,46,true);
    notify(&a,true,true);notify(&stale,false,true);assert(!drain());
    notify(&a,false,false);notify(&a,true,false);
    assert(drain()==1 && writes==1);
    notify(&a,false,true);notify(&b,true,true);
    assert(drain()==1 && !target[17] && target[46]);
    /* Reversal while the independent MMIO operation is in progress. */
    interrupts=1;notify(&a,true,false);
    assert(drain()==2 && observed==1 && !target[17] && target[46]);
    notify(&a,true,true);
    mt7996_woe_ps_owner(&ctx,&a,m1,17,false);
    assert(drain()==1 && !target[17]);
    a.rx_pm=1;
    mt7996_woe_ps_owner(&ctx,&a,m1,17,true);
    mt7996_woe_ps_owner(&ctx,&a,m2,17,false);
    notify(&a,true,true);assert(drain()==1 && target[17]);
    int old=writes;
    response=-EAGAIN;notify(&a,false,true);
    assert(drain()==5 && writes==old+5 && ctx.ps.errors==1 && target[17]);
    response=0;notify(&a,false,false);
    assert(drain()==1 && !target[17]);
    response=-EAGAIN;notify(&a,true,true);
    ctx.ps.work.queued=false;ctx.ps.work.work.fn(&ctx.ps.work.work);
    assert(ctx.ps.work.queued && ctx.ps.work.delay>0);
    notify(&a,false,true);assert(!ctx.ps.work.delay);response=0;
    assert(drain()==1 && !target[17]);
    response=-ESTALE;notify(&a,true,false);assert(drain()==1 && ctx.ps.stale==1);
    notify(&a,false,true);notify(&a,true,true); assert(!drain());
    mt7996_woe_ps_owner(&ctx,&a,m1,17,true);
    response=-EIO;notify(&a,true,true);assert(drain()==1 && ctx.ps.errors==2);
    assert(!target[17] && target[46]);
    a.rx_pm=2;a.twt.flowid_mask=1;
    mt7996_woe_ps_owner(&ctx,&a,m1,17,true);assert(!drain());
    response=0;
    assert(!stas[7].cap && stas[9].cap==MT7996_PS_AQL_US);
    a.twt.flowid_mask=0;a.woe_pm_fallback=false;
    mt7996_woe_ps_owner(&ctx,&a,m1,17,true);assert(!drain());
    a.woe_pm_fallback=true;
    notify(&a,true,false);
    assert(stas[7].cap==MT7996_PS_AQL_US);
    assert(drain()==1 && target[17]);
    stas[7].depth=3900;
    notify(&a,false,false);
    ctx.ps.work.queued=false;ctx.ps.work.work.fn(&ctx.ps.work.work);
    assert(ctx.ps.work.queued && ctx.ps.work.delay==1 && target[17]);
    assert(ctx.ps.peak==3900 && ctx.ps.deferred==1 && stas[7].cap);
    jiffies+=5;
    notify(&a,false,true);
    assert(ctx.ps.peers[1].wake_at==jiffies-5);
    stas[7].depth=4;
    assert(drain()==1 && !target[17] && !stas[7].cap && stas[9].cap);
    notify(&a,true,false);drain();stas[7].depth=500;
    notify(&a,false,true);drain();
    assert(ctx.ps.forced==1 && ctx.ps.expired==1 && !target[17] && !stas[7].cap);
    notify(&a,true,false);drain();stas[7].depth=6000;
    notify(&a,false,false);
    ctx.ps.work.queued=false;ctx.ps.work.work.fn(&ctx.ps.work.work);
    assert(ctx.ps.work.queued && !target[17] && ctx.ps.forced==2 && stas[7].cap);
    notify(&a,true,true);drain();
    assert(target[17] && stas[7].cap);
    mt7996_woe_ps_owner(&ctx,&a,m1,17,false);
    assert(!stas[7].cap);
    /* A stale cached WCID cannot erase the replacement, nor be
     * admitted a second time after an unsuccessful one-shot retry. */
    struct mt7996_vif mvif={.woe_link_gen=7};
    struct ieee80211_vif vif={.drv_priv=&mvif,.active_links=3,.valid_links=3};
    struct mt7996_sta oldsta={.deflink={.wcid={.idx=8,.link_valid=true},.woe_vport=17},
        .vif=&mvif,.woe_rekey_allowed=true};
    memcpy(oldsta.woe_auth_bssid,m2,6);cfg.bssid=m2;cfg.enable_beacon=true;
    dev.mt76.wcid[8]=&oldsta.deflink.wcid;
    stas[8].drv_priv=&oldsta;stas[8].valid_links=1;
    memcpy(stas[8].addr,m2,6);
    assert(reconciles==1);
    mt7996_woe_ps_owner(&ctx,&a,m1,17,true);
    ack=-EIO;
    mt7996_zte_woe_reconcile(&dev,&vif,&stas[8]);
    assert(withdrawals==1 && !unbinds && oldsta.deflink.woe_vport);
    ack=0;
    mt7996_zte_woe_reconcile(&dev,&vif,&stas[8]);
    assert(ctx.ps.peers[1].wcid==7 && ctx.ps.peers[1].bound);
    assert(!oldsta.deflink.woe_vport && unbinds==1 && oldsta.woe_rearm_tried);
    assert(oldsta.woe_rekey_allowed && oldsta.woe_link_gen==7);
    oldsta.deflink.woe_vport=17;
    mt7996_zte_woe_reconcile(&dev,&vif,&stas[8]);
    assert(!oldsta.woe_rekey_allowed && unbinds==2);
    oldsta.woe_rearm_tried=false;oldsta.woe_rekey_allowed=true;
    oldsta.deflink.woe_vport=17;cfg.bssid=m1;
    mt7996_zte_woe_reconcile(&dev,&vif,&stas[8]);
    assert(!oldsta.woe_rekey_allowed && unbinds==3);
    oldsta.woe_rearm_tried=false;oldsta.deflink.woe_vport=17;cfg.bssid=m2;
    stas[8].mlo=true;
    mt7996_zte_woe_reconcile(&dev,&vif,&stas[8]);
    assert(!oldsta.woe_rearm_tried && unbinds==4);
    assert(ctx.ps.reaped==4);
    drain();notify(&a,false,false);jiffies+=4;
    drain();assert(ctx.ps.queue_us>=4000);
    ctx.ser_in_progress=true;notify(&b,false,false);assert(!drain());
    ctx.ser_in_progress=false;notify(&b,false,false);assert(ctx.ps.work.queued);
    mt7996_woe_ps_stop(&ctx.ps);notify(&a,true,false);assert(!drain());
    assert(!held && !ctx.ps.io.busy && !readers && !stas[9].cap);
}
"""


class PowerDispatchTests(unittest.TestCase):
    def run_case(self, case):
        with tempfile.TemporaryDirectory() as tmp:
            exe = Path(tmp) / 'dispatch'
            pre = PRE
            if case.startswith('#undef msecs_to_jiffies'):
                pre = PRE.replace('#define msecs_to_jiffies(n) (n)', '#define msecs_to_jiffies(n) (((n)+9)/10)')
            subprocess.run(['cc', '-std=c11', '-Werror', '-Wall', '-Wextra', '-O2',
                            '-x', 'c', '-', '-o', exe], input=pre+TYPES+FIXTURE+LOGIC+HELPERS+case,
                           text=True, check=True)
            subprocess.run([exe], cwd=tmp, check=True, timeout=6)

    def test_tcf_hold_until_drain(self):
        self.run_case(TCF_HOLD)

    def test_tcf_real_tick(self):
        self.run_case('#undef msecs_to_jiffies\n#define msecs_to_jiffies(n) (((n)+9)/10)\n' + TCF_HOLD)

    def test_tcf_activation_scope_and_generation(self):
        self.run_case(TCF_OWNERS)

    def test_doze_wake_and_retire(self):
        self.run_case(MAIN)
        begin = SRC.index('void mt7996_zte_woe_ser_enter(')
        stop = SRC.index('mt7996_woe_ps_stop(&ctx->ps)',begin)
        self.assertLess(stop, SRC.index('woe_set_ser_mode(i, 1)',begin))


if __name__ == '__main__':
    unittest.main()
