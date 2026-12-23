import { useState } from "react";
import { useI18n } from "../../lib/i18n";
import { fill, moneyMad } from "./offers";

export type CouponError = { code: string; min?: number };

/** needs_email: a personal code, and no address typed yet. */
const ERRORS: Record<string, string> = { coupon_expired: "expired", coupon_used_up: "used", coupon_already_used: "used", offer_already_used: "used", coupon_other_email: "email", coupon_min_order: "min", too_many_requests: "many" };

/** Promo code field of the booking page. The server decides whether a code is valid; this only shows its answer. */
export function CouponBox({ initial, applied, busy, error, replaces, onApply, onRemove }: { initial: string; applied: string; busy: boolean; error: CouponError | null; replaces: boolean; onApply: (code: string) => void; onRemove: () => void }) {
  const { t, lang } = useI18n();
  const [code, setCode] = useState(initial);
  if (applied) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-[16px] border border-dashed border-emerald-400/50 px-4 py-3">
        <span className="font-semibold tracking-wide text-emerald-400" dir="ltr">
          {applied}
        </span>
        <button type="button" onClick={onRemove} className="py-1 text-sm text-white/60 underline underline-offset-2 hover:text-white">
          {t("coupon.remove")}
        </button>
      </div>
    );
  }
  const apply = () => code.trim() && !busy && onApply(code.trim().toUpperCase());
  return (
    <div>
      <label htmlFor="coupon" className="text-sm text-white/50">
        {t("coupon.label")}
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id="coupon"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault(); // apply the code, do not send the booking
            apply();
          }}
          dir="ltr"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={40}
          aria-invalid={!!error && error.code !== "needs_email"}
          aria-describedby="coupon-msg"
          className="h-12 min-w-0 flex-1 rounded-full border border-white/20 bg-transparent px-5 uppercase text-white outline-none focus:border-white/60 aria-invalid:border-brand"
        />
        <button type="button" onClick={apply} disabled={busy || !code.trim()} className="h-12 shrink-0 rounded-full border border-white/25 px-5 text-sm font-semibold transition-colors hover:border-white hover:bg-white hover:text-ink disabled:opacity-40">
          {t("coupon.apply")}
        </button>
      </div>
      <p id="coupon-msg" role="status" className={`mt-2 text-sm ${error && error.code !== "needs_email" ? "text-brand-300" : "text-white/45"}`}>
        {error?.code === "needs_email" ? t("coupon.needs_email") : error ? fill(t(`coupon.error.${ERRORS[error.code] ?? "invalid"}`), { min: moneyMad(error.min ?? 0, lang) }) : replaces ? t("coupon.replaces") : ""}
      </p>
    </div>
  );
}
