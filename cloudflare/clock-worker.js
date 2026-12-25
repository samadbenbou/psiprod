// @ts-check
/**
 * "psiprod-clock": wakes the site when a social post is due (Vercel's free plan only has daily cron jobs).
 * It runs on PSIPROD's Cloudflare account and is not deployed with the site: see docs/VERCEL-SETUP.md, "Social networks".
 *
 * POST /wake { at } (ms) keeps the earliest time asked for. At that time it calls POST /api/social/due, whose answer
 * { next } is the time of the following call; with none it sleeps, so the database is not kept awake.
 * No password: all it can do is ask the site to publish what the team has already scheduled for now.
 */
import { DurableObject } from 'cloudflare:workers';

const DUE = 'https://www.psiprod.com/api/social/due';
const MAX_AHEAD = 366 * 24 * 3600_000;

export class Clock extends DurableObject {
  /** @param {number} at */
  async wake(at) {
    const set = await this.ctx.storage.getAlarm();
    if (set === null || at < set) await this.ctx.storage.setAlarm(at);
  }

  async alarm() {
    let next = null;
    try {
      const r = await fetch(DUE, { method: 'POST' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      next = Number(/** @type {any} */ (await r.json()).next) || null;
      await this.ctx.storage.delete('missed');
    } catch (e) {
      // The site does not answer: again in 2, 4, 8... minutes, for about a day.
      const missed = (/** @type {number | undefined} */ (await this.ctx.storage.get('missed')) ?? 0) + 1;
      console.error('site not reached:', /** @type {Error} */ (e).message);
      if (missed > 10) return void (await this.ctx.storage.delete('missed'));
      await this.ctx.storage.put('missed', missed);
      next = Date.now() + 2 ** missed * 60_000;
    }
    if (next) await this.wake(Math.max(next, Date.now() + 15_000));
  }
}

export default {
  async fetch(/** @type {Request} */ request, /** @type {any} */ env) {
    if (request.method !== 'POST' || new URL(request.url).pathname !== '/wake') return new Response(null, { status: 404 });
    const at = Number(/** @type {any} */ (await request.json().catch(() => null))?.at);
    if (!(at > 0) || at > Date.now() + MAX_AHEAD) return new Response(null, { status: 400 });
    await env.CLOCK.get(env.CLOCK.idFromName('social')).wake(Math.max(at, Date.now() + 5000));
    return Response.json({ ok: true });
  },
};
