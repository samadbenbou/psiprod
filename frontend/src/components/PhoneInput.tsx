import { useRef, useState } from "react";
import { DEFAULT_COUNTRY, dialOf, dropTrunk, flagOf, guessCountry, joinPhone, phoneCountries, splitPhone } from "../lib/phone";
import type { Lang } from "../lib/types";
import { cn } from "../lib/utils";

const LABEL: Record<Lang, string> = { en: "Country code", fr: "Indicatif du pays", ar: "رمز البلد" };

/** The box around it on the website forms, like their other fields. */
export const PHONE_FIELD = "field focus-within:border-brand";

export type PhoneInputProps = {
  /** With the country prefix ("+212 661488052"); an older number without one is shown with the prefix of `country`. */
  value: string;
  onChange: (value: string) => void;
  lang: Lang;
  /** Country before a prefix is typed or picked; "auto" is the one where the visitor is. */
  country?: string;
  id?: string;
  /** Look of the box around the prefix and the number. */
  className?: string;
  inputClassName?: string;
  invalid?: boolean;
  required?: boolean;
  autoComplete?: string;
  placeholder?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
};

/**
 * Phone number with its country: flag and prefix on the left, then the number. The country list is the one of the device,
 * so it is easy to use on a phone. Typing or pasting +33… picks the country by itself.
 * Do not wrap it in a <label>: the label would open the country list. Use htmlFor.
 */
export function PhoneInput({ value, onChange, lang, country, id, className, inputClassName, invalid, required, autoComplete = "tel", placeholder, ...aria }: PhoneInputProps) {
  const fallback = country === "auto" ? guessCountry() : country || DEFAULT_COUNTRY;
  const [seen, setSeen] = useState(value);
  const [part, setPart] = useState(() => splitPhone(value, fallback));
  const input = useRef<HTMLInputElement>(null);
  if (value !== seen) {
    // Changed from outside: another file was opened, or the form was emptied.
    setSeen(value);
    setPart(splitPhone(value, fallback));
  }
  const code = part.country || fallback;

  const update = (country: string, national: string) => {
    const next = joinPhone(country, national);
    setPart({ country, national });
    setSeen(next);
    if (next !== value) onChange(next);
  };

  return (
    <div dir="ltr" className={cn("flex items-center", className)}>
      <span className="relative me-3 flex shrink-0 items-center gap-1.5 self-stretch border-e border-current/15 pe-2.5 has-focus-visible:outline-2 has-focus-visible:outline-brand">
        <span aria-hidden="true">{flagOf(code)}</span>
        <span aria-hidden="true" className="tabular-nums">+{dialOf(code)}</span>
        <svg viewBox="0 0 24 24" className="h-3 w-3 opacity-60" fill="none" aria-hidden="true">
          <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <select
          value={code}
          onChange={(e) => {
            update(e.target.value, part.national);
            input.current?.focus();
          }}
          aria-label={LABEL[lang]}
          autoComplete="off"
          className="absolute inset-0 h-full w-full cursor-pointer bg-white text-black opacity-0"
        >
          {phoneCountries(lang).map((c) => (
            <option key={c.code} value={c.code}>
              {c.name} (+{dialOf(c.code)})
            </option>
          ))}
        </select>
      </span>
      <input
        ref={input}
        id={id}
        type="tel"
        inputMode="tel"
        dir="ltr"
        value={part.national}
        maxLength={40}
        onChange={(e) => {
          const p = splitPhone(e.target.value, code);
          update(p.country || code, p.national);
        }}
        onBlur={() => setPart((p) => ({ ...p, national: dropTrunk(p.national, code) }))}
        autoComplete={autoComplete}
        placeholder={placeholder ?? (code === "MA" ? "6 12 34 56 78" : undefined)}
        required={required}
        aria-invalid={invalid || undefined}
        // w-0: the usual width of an input would push the page wider than a small phone.
        className={cn("h-full w-0 min-w-0 flex-1 bg-transparent text-left! outline-none placeholder:text-left!", inputClassName)}
        {...aria}
      />
    </div>
  );
}
