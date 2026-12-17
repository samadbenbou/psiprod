// @ts-check
/** Audit trail shown on the dashboard ("who did what"). Failures never block the action itself. */
import { query, rows } from './db.js';

/**
 * @param {{ id?: number, name?: string } | null | undefined} user
 * @param {string} action   created | updated | deleted | paid | sent | converted | status…
 * @param {string} entity   invoice | quote | expense | application | job …
 * @param {number | null} entityId
 * @param {string} label    human-readable summary, e.g. "Fac-2026-055 — Bauer Energie"
 */
export async function logActivity(user, action, entity, entityId, label) {
  try {
    await query('INSERT INTO activity_log (user_id, user_name, action, entity, entity_id, label) VALUES ($1,$2,$3,$4,$5,$6)', [
      user?.id ?? null,
      String(user?.name || '').slice(0, 120),
      action.slice(0, 40),
      entity.slice(0, 40),
      entityId,
      String(label || '').slice(0, 255),
    ]);
  } catch (e) {
    console.error('PSIPROD activity log failed:', /** @type {Error} */ (e)?.message);
  }
}

/** Latest entries, optionally limited to some entities. @param {number} limit @param {string[]} [entities] */
export async function recentActivity(limit = 20, entities) {
  if (entities && entities.length) {
    return rows('SELECT * FROM activity_log WHERE entity = ANY($1) ORDER BY created_at DESC, id DESC LIMIT $2', [entities, limit]);
  }
  return rows('SELECT * FROM activity_log ORDER BY created_at DESC, id DESC LIMIT $1', [limit]);
}
