import { useState } from "react";
import { useI18n } from "../../lib/i18n";
import { cn } from "../../lib/utils";

/** A code or a link with its copy button. */
export function CopyField({ value, className = "" }: { value: string; className?: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the text can still be selected */
    }
  };
  return (
    <div className={cn("flex items-center gap-3 rounded-[18px] border border-dashed border-white/30 p-3 ps-5", className)}>
      <span dir="ltr" className="min-w-0 flex-1 select-all break-all">
        {value}
      </span>
      <button type="button" onClick={() => void copy()} className="h-11 shrink-0 rounded-full bg-white px-5 text-sm font-semibold tracking-normal text-ink transition-colors hover:bg-brand hover:text-white">
        {copied ? t("coupon.copied") : t("coupon.copy")}
      </button>
    </div>
  );
}
