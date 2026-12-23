/**
 * Phone numbers of every country. A number is stored with its country prefix: "+212 661 488 052".
 *
 * COUNTRIES: ISO code, prefix, "*" when numbers are dialled with a 0 inside the country (dropped after the prefix),
 * then how many digits follow the prefix for a landline or a mobile. Taken from Google's libphonenumber.
 */
import type { Lang } from "./types";

const COUNTRIES = (
  "AD376:6-9 AE971*:8-9 AF93*:9 AG1:10 AI1:10 AL355*:8-9 AM374*:8 AO244:9 AR54*:10-11 AS1:10 AT43*:4-13 AU61*:9 AW297:7 AX358*:6-10 AZ994*:9 BA387*:8-9 " +
  "BB1:10 BD880*:6-10 BE32*:8-9 BF226:8 BG359*:6-9 BH973:8 BI257:8 BJ229:10 BL590*:9 BM1:10 BN673:7 BO591*:8 BQ599:7 BR55*:10-11 BS1:10 BT975:7-8 " +
  "BW267:7-8 BY375:9 BZ501:7 CA1:10 CC61*:9 CD243*:7-10 CF236:8 CG242:9 CH41*:9 CI225:10 CK682:5 CL56:9 CM237:9 CN86*:7-11 CO57*:8-10 CR506:8 CU53*:6-10 " +
  "CV238:7 CW599:7-8 CX61*:9 CY357:8 CZ420:9 DE49*:5-15 DJ253:8 DK45:8 DM1:10 DO1:10 DZ213*:8-9 EC593*:8-9 EE372:7-8 EG20*:8-10 ER291*:7 ES34:9 ET251*:9 " +
  "FI358*:5-10 FJ679:7 FK500:5 FM691:7 FO298:6 FR33*:9 GA241:7-8 GB44*:9-10 GD1:10 GE995*:9 GF594*:9 GG44*:10 GH233*:9 GI350:8 GL299:6 GM220:7-9 " +
  "GN224:8-9 GP590*:9 GQ240:9 GR30:10 GT502:8 GU1:10 GW245:9 GY592:7 HK852:8 HN504:8 HR385*:8-9 HT509:8 HU36:8-9 ID62*:7-12 IE353*:7-10 IL972*:8-12 " +
  "IM44*:10 IN91*:10 IO246:7 IQ964*:8-10 IR98*:6-10 IS354:7-9 IT39:6-12 JE44*:10 JM1:10 JO962*:8-9 JP81*:9-10 KE254*:7-9 KG996*:9 KH855*:8-9 KI686*:5-8 " +
  "KM269:7 KN1:10 KP850*:8-10 KR82*:5-10 KW965:8 KY1:10 KZ7:10 LA856*:8-10 LB961*:7-8 LC1:10 LI423*:7-9 LK94*:9 LR231*:7-9 LS266:8 LT370*:8 LU352:4-11 " +
  "LV371:8 LY218*:9 MA212*:9 MC377*:8-9 MD373*:8 ME382*:8 MF590*:9 MG261*:9 MH692:7 MK389*:8 ML223:8 MM95*:6-10 MN976*:8-10 MO853:8 MP1:10 MQ596*:9 " +
  "MR222:8 MS1:10 MT356:8 MU230:7-8 MV960:7 MW265*:7-9 MX52:10 MY60*:8-10 MZ258:8-9 NA264*:8-9 NC687:6 NE227:8 NF672:6 NG234*:10 NI505:8 NL31*:9-11 " +
  "NO47:8 NP977*:8-10 NR674:7 NU683:4-7 NZ64*:8-10 OM968:8 PA507:7-8 PE51*:8-9 PF689:8 PG675:7-8 PH63*:6-10 PK92*:9-10 PL48:7-9 PM508*:6-9 PR1:10 " +
  "PS970*:8-9 PT351:9 PW680:7 PY595*:7-9 QA974:8 RE262*:9 RO40*:6-9 RS381*:7-12 RU7:10 RW250*:8-9 SA966*:9 SB677:5-7 SC248:7 SD249*:9 SE46*:7-9 SG65:8 " +
  "SH290:4-5 SI386*:8 SJ47:8 SK421*:6-9 SL232*:8 SM378:8-10 SN221:9 SO252*:6-9 SR597:6-7 SS211*:9 ST239:7 SV503:8 SX1:10 SY963*:8-9 SZ268:8 TC1:10 " +
  "TD235:8 TG228:8 TH66*:8-9 TJ992:9 TK690:4-7 TL670:7-8 TM993:8 TN216:8 TO676:5-7 TR90*:10 TT1:10 TV688:5-7 TW886*:8-9 TZ255*:9 UA380*:9 UG256*:9 US1:10 " +
  "UY598*:8 UZ998:9 VA39:6-11 VC1:10 VE58*:10 VG1:10 VI1:10 VN84*:9-10 VU678:5-7 WF681:6 WS685:5-10 XK383*:8-12 YE967*:7-9 YT262*:9 ZA27*:5-9 ZM260*:9 " +
  "ZW263*:9"
).split(" ");

type Country = { dial: string; trunk: string; min: number; max: number };
/** Other digits dialled first inside a country; an Italian or Ivorian number keeps its 0. */
const TRUNK: Record<string, string> = { "1": "1", "7": "8", "36": "06", "375": "8", "993": "8" };
/** The usual country of a prefix that several share. */
const MAIN: Record<string, string> = { "1": "US", "7": "RU", "39": "IT", "44": "GB", "47": "NO", "61": "AU", "262": "RE", "358": "FI", "590": "GP", "599": "CW" };

const table = new Map<string, Country>();
const byDial = new Map<string, string>();
for (const row of COUNTRIES) {
  const [, code, dial, zero, min, max] = /^(..)(\d+)(\*?):(\d+)-?(\d*)$/.exec(row)!;
  table.set(code, { dial, trunk: zero ? "0" : TRUNK[dial] || "", min: +min, max: +(max || min) });
  byDial.set(dial, MAIN[dial] || code);
}

export const DEFAULT_COUNTRY = "MA";
const COMMON = ["MA", "FR", "LU", "BE", "CH", "ES", "DE", "GB", "US", "CA", "AE", "SA"];
const known = (code?: string | null) => (code && table.has(code) ? code : "");
export const dialOf = (code: string) => table.get(code)?.dial || "";
/** Flag emoji (Windows shows the two letters instead). */
export const flagOf = (code: string) => String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0)));

const lists = new Map<string, { code: string; name: string }[]>();
/** Every country in the language of the reader, the usual ones first. */
export function phoneCountries(lang: Lang) {
  let list = lists.get(lang);
  if (!list) {
    const names = new Intl.DisplayNames([lang], { type: "region" });
    const item = (code: string) => ({ code, name: names.of(code) || code });
    const rest = [...table.keys()].filter((c) => !COMMON.includes(c)).map(item);
    list = [...COMMON.map(item), ...rest.sort((a, b) => a.name.localeCompare(b.name, lang))];
    lists.set(lang, list);
  }
  return list;
}

let guessed = "";
/** Country of the visitor, from the time zone of the device (nothing is sent anywhere), then from its language. */
export function guessCountry(): string {
  if (guessed) return guessed;
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    type Zones = { getTimeZones?: () => string[]; timeZones?: string[] };
    const here = (code: string) => {
      const l = new Intl.Locale(`und-${code}`) as unknown as Zones;
      return (l.getTimeZones?.() ?? l.timeZones ?? []).includes(zone);
    };
    guessed = zone === "Africa/El_Aaiun" ? "MA" : [...COMMON, ...table.keys()].find(here) || known(new Intl.Locale(navigator.language).region);
  } catch {
    // An old browser: the default below.
  }
  return (guessed ||= DEFAULT_COUNTRY);
}

/** Arabic keyboards type ٠١٢ or ۰۱۲. */
const latin = (s: string) => s.replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 15));
const digits = (s: string) => s.replace(/\D/g, "");

/** Drops the digits dialled only inside the country: 0661… is +212 661…, (0)20… is +44 20… */
export function dropTrunk(national: string, code: string): string {
  const c = table.get(code);
  const d = digits(national);
  if (!c?.trunk || !d.startsWith(c.trunk)) return national;
  if (c.trunk !== "0" && (d.length <= c.max || d.length - c.trunk.length < c.min)) return national;
  let left = c.trunk.length;
  return national.replace(/[()]/g, "").replace(/\d/g, (x) => (left-- > 0 ? "" : x)).replace(/^[\s.-]+/, "");
}

/** Country and national part of a number. `country` is "" when the text has no known prefix. */
export function splitPhone(value: string, fallback: string): { country: string; national: string } {
  const text = latin(value).trimStart();
  const m = /^(?:\+|00)\s*(\d{1,3})/.exec(text);
  if (m) {
    for (let n = 1; n <= m[1].length; n++) {
      const dial = m[1].slice(0, n);
      if (byDial.has(dial)) return { country: dialOf(fallback) === dial ? fallback : byDial.get(dial)!, national: text.slice(m[0].length - m[1].length + n).replace(/^[\s.-]+/, "") };
    }
    return { country: "", national: text };
  }
  // 212661488052: the prefix without its +.
  const c = table.get(fallback);
  const d = digits(text);
  if (c && /^\d/.test(text) && d.startsWith(c.dial) && d.length > c.max && d.length - c.dial.length >= c.min && d.length - c.dial.length <= c.max) return { country: fallback, national: d.slice(c.dial.length) };
  return { country: "", national: text };
}

/** The number as it is stored. A short code (5050) has no prefix: it only works inside its country. */
export function joinPhone(country: string, national: string): string {
  const text = latin(national).trim();
  const c = table.get(country);
  if (!text || !c || text.startsWith("+")) return text;
  const own = dropTrunk(text, country);
  const n = digits(own).length;
  return n === 0 ? "" : n <= 5 && n < c.min ? text : `+${c.dial} ${own}`;
}

/** Adds the prefix to a number saved without one, as "0661 48 80 52" in the older files. Any other text stays as it is. */
export function intlPhone(value: string | null | undefined, country?: string | null): string {
  const text = latin(value || "").trim();
  if (!/^[\d(][\d\s().-]*$/.test(text)) return text;
  const code = known(country) || DEFAULT_COUNTRY;
  const p = splitPhone(text, code);
  return joinPhone(p.country || code, p.national);
}

/** A complete international number: a known prefix and as many digits as that country uses. */
export function isPhone(value: string): boolean {
  const { country, national } = splitPhone(value, "");
  const c = table.get(country);
  if (!c || !/^(\+|00)/.test(latin(value).trimStart()) || !/^[\d\s().-]*$/.test(national)) return false;
  // Several countries share a prefix with different lengths: any of them will do.
  const same = [...table.values()].filter((x) => x.dial === c.dial);
  const n = digits(dropTrunk(national, country)).length;
  return n >= Math.min(...same.map((x) => x.min)) && n <= Math.max(...same.map((x) => x.max));
}
