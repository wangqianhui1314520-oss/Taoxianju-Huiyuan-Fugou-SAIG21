<script setup>
import { inject, computed } from 'vue';
import { MEMBER, member, ev, errText, yuan } from '../../../shared/api.js';

const state = inject('state');
const refresh = inject('refresh');
const notify = inject('notify');
const setTab = inject('setTab');

const joined = computed(() => !!state.value?.joined);
const points = computed(() => state.value?.points?.points ?? 0);
const coupon = computed(() => (state.value?.coupons?.coupons || [])[0] || null);
const consent = computed(() => {
  const row = (state.value?.consents || []).find((c) => c.memberId === MEMBER);
  return ((row && row.channels) || []).find((c) => c.channel === 'station') || { granted: false };
});

async function run(fn, okMsg) {
  try { await fn(); notify(okMsg); await refresh(); }
  catch (e) { notify(errText(e)); }
}
const doJoin = () => run(() => member('join', { memberId: MEMBER, eventId: ev('join'), birthdayMonth: 12 }), '已入会 · 未订阅任何提醒');
const doCoupon = () => run(() => member('coupon', { memberId: MEMBER, year: 2026, eventId: ev('coupon') }), '已领取生日券：满 15 减 3');
</script>

<template>
  <div class="page">
    <div class="hero">
      <div class="seal">陶</div>
      <div class="hero-id">
        <b>{{ joined ? '模拟会员 ' + MEMBER : '陶仙居会员' }}</b>
        <small>12 月生日 · 全部数据虚构</small>
      </div>
      <span class="badge" :class="{ on: joined }">{{ joined ? '已入会' : '未入会' }}</span>
    </div>

    <div class="card">
      <div class="points">
        <span class="num">{{ points }}</span>
        <span class="unit">积分<small>{{ joined ? '按折后实付，向下取整' : '入会后开始累计' }}</small></span>
      </div>

      <template v-if="!joined">
        <van-button type="primary" block round @click="doJoin">一键入会</van-button>
        <p class="fine">入会不填手机号或生日，也不会默认订阅任何提醒。</p>
      </template>

      <template v-else>
        <van-cell-group inset class="rows">
          <van-cell title="生日券 ¥3" label="满 ¥15 减 ¥3 · 本年一张">
            <template #value>
              <span v-if="coupon" class="state" :class="{ ok: coupon.status === 'available' }">{{ coupon.status === 'available' ? '可用' : '已使用' }}</span>
              <span v-else class="state">未领取</span>
            </template>
          </van-cell>
          <van-cell title="站内到店提醒" label="单独同意，可随时退订">
            <template #value>
              <span class="state" :class="{ ok: consent.granted }">{{ consent.granted ? '已订阅' : '未订阅' }}</span>
            </template>
          </van-cell>
        </van-cell-group>
        <van-button v-if="!coupon" type="primary" block round @click="doCoupon">领取生日券</van-button>
        <van-button v-else block round plain type="primary" @click="setTab('coupon')">去券包查看</van-button>
      </template>

      <div class="note">入会 ≠ 订阅。未经你同意，不会发送任何消息；退订后排队中的提醒也会被跳过。</div>
    </div>
  </div>
</template>

<style scoped>
.page { padding: 16px 14px 24px; }
.hero { display: flex; align-items: center; gap: 12px; padding: 6px 4px 16px; }
.seal { width: 46px; height: 46px; border-radius: 50%; background: var(--txj-red); color: #fff; display: grid; place-items: center; font-size: 22px; font-weight: 700; flex: none; }
.hero-id b { display: block; font-size: 16px; }
.hero-id small { display: block; color: var(--txj-muted); font-size: 12px; }
.badge { margin-left: auto; font-size: 12px; padding: 3px 10px; border-radius: 99px; background: #efe8d8; color: var(--txj-muted); }
.badge.on { background: #e2efe6; color: var(--txj-ok); }
.card { background: var(--txj-card); border: 1px solid var(--txj-line); border-radius: 16px; padding: 20px; }
.points { display: flex; align-items: baseline; gap: 10px; margin-bottom: 18px; }
.points .num { font-size: 52px; font-weight: 700; line-height: 1; color: var(--txj-teal); letter-spacing: -1px; }
.points .unit { font-size: 13px; color: var(--txj-muted); }
.points .unit small { display: block; font-size: 11px; }
.rows { margin: 0 0 16px; }
.state { font-size: 13px; color: var(--txj-muted); }
.state.ok { color: var(--txj-ok); font-weight: 600; }
.fine { color: var(--txj-muted); font-size: 12px; margin: 12px 0 0; }
.note { margin-top: 16px; padding: 10px 12px; border-radius: 10px; background: #fbf3e2; border: 1px solid #f0e4cb; color: #7a5a12; font-size: 12px; line-height: 1.55; }
</style>