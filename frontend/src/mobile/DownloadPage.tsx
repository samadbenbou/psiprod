import { useEffect, useMemo, useState, type ReactNode } from "react";
import { qrSvgPath } from "../admin/qr";
import { PublicFrame } from "../calendar/PublicFrame";
import { LogoMark } from "../components/Logo";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { LOCALES, translator, useLang, type Dict } from "../suite/lang";
import { DOWNLOAD_PAGE, latestRelease, type Release } from "./release";

const useT = translator({
  "The PSIPROD app": ["L'application PSIPROD", "تطبيق PSIPROD"],
  "The admin, Mail and Calendar on your phone and your Mac.": ["L'admin, les e-mails et le calendrier sur votre téléphone et votre Mac.", "الإدارة والبريد والتقويم على هاتفك وجهاز ماك."],
  "Download for Android": ["Télécharger pour Android", "تنزيل لنظام أندرويد"],
  "Version {v} · {size} MB · {date}": ["Version {v} · {size} Mo · {date}", "الإصدار {v} · {size} م.ب · {date}"],
  "The Android version will be here soon.": ["La version Android arrive bientôt ici.", "سيتوفر إصدار أندرويد هنا قريبًا."],
  "The latest version could not be checked. Reload the page.": ["Impossible de vérifier la dernière version. Rechargez la page.", "تعذّر التحقق من أحدث إصدار. أعد تحميل الصفحة."],
  "Download for Mac": ["Télécharger pour Mac", "تنزيل لنظام ماك"],
  "Version {v} · {size} MB · macOS 12 or later": ["Version {v} · {size} Mo · macOS 12 ou plus récent", "الإصدار {v} · {size} م.ب · macOS 12 أو أحدث"],
  "The Mac version will be here soon.": ["La version Mac arrive bientôt ici.", "سيتوفر إصدار ماك هنا قريبًا."],
  "Open the file and drag PSIPROD to Applications.": ["Ouvrez le fichier et glissez PSIPROD dans Applications.", "افتح الملف واسحب PSIPROD إلى مجلد التطبيقات."],
  "Open PSIPROD. macOS says it cannot verify it: press Done.": ["Ouvrez PSIPROD. macOS indique qu'il ne peut pas la vérifier : cliquez sur Terminé.", "افتح PSIPROD. يخبرك macOS أنه لا يستطيع التحقق منه: اضغط على «تم»."],
  "In System Settings → Privacy & Security, press Open Anyway. Only once per version.": ["Dans Réglages Système → Confidentialité et sécurité, cliquez sur Ouvrir quand même. Une seule fois par version.", "في إعدادات النظام ← الخصوصية والأمن، اضغط على «فتح على أي حال». مرة واحدة لكل إصدار."],
  "Open the downloaded file.": ["Ouvrez le fichier téléchargé.", "افتح الملف الذي تم تنزيله."],
  "If Android asks, allow your browser to install apps.": ["Si Android le demande, autorisez votre navigateur à installer des applications.", "إذا طلب أندرويد ذلك، اسمح للمتصفح بتثبيت التطبيقات."],
  "Tap Install. For an update, your sign-in is kept.": ["Appuyez sur Installer. Lors d'une mise à jour, vous restez connecté.", "اضغط على تثبيت. عند التحديث يبقى تسجيل دخولك محفوظًا."],
  "Open PSIPROD": ["Ouvrir PSIPROD", "فتح PSIPROD"],
  "Open PSIPROD in Safari with this button.": ["Ouvrez PSIPROD dans Safari avec ce bouton.", "افتح PSIPROD في سفاري بهذا الزر."],
  "Tap Share, then Add to Home Screen.": ["Appuyez sur Partager, puis sur « Sur l'écran d'accueil ».", "اضغط على مشاركة ثم «إضافة إلى الشاشة الرئيسية»."],
  "Open the app from its icon and sign in.": ["Ouvrez l'application avec son icône et connectez-vous.", "افتح التطبيق من أيقونته وسجّل الدخول."],
  "On iPhone the app is always up to date.": ["Sur iPhone, l'application est toujours à jour.", "على آيفون يكون التطبيق محدّثًا دائمًا."],
  Updates: ["Mises à jour", "التحديثات"],
  "Changes to the admin, Mail and Calendar arrive in the app by themselves. When the Android app itself has a new version, it tells you and installs it.": [
    "Les nouveautés de l'admin, des e-mails et du calendrier arrivent toutes seules dans l'application. Quand l'application Android elle-même a une nouvelle version, elle vous prévient et l'installe.",
    "تصل تحديثات الإدارة والبريد والتقويم إلى التطبيق تلقائيًا. وعند صدور إصدار جديد من تطبيق أندرويد نفسه، ينبّهك التطبيق ويثبّته.",
  ],
  "Scan to open this page on your phone": ["Scannez pour ouvrir cette page sur votre téléphone", "امسح الرمز لفتح هذه الصفحة على هاتفك"],
} satisfies Dict);

/** app.psiprod.com: download the mobile app and its updates. */
export default function DownloadPage() {
  return (
    <PublicFrame>
      <Content />
    </PublicFrame>
  );
}

const isIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isMac = !isIPhone && /Macintosh/.test(navigator.userAgent);

function Content() {
  const t = useT();
  const lang = useLang();
  const [release, setRelease] = useState<Release | null | "error" | undefined>();
  useEffect(() => {
    latestRelease().then(setRelease, () => setRelease("error"));
  }, []);
  const qr = useMemo(() => qrSvgPath(DOWNLOAD_PAGE), []);

  const button = "flex h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-brand px-5 font-semibold text-white hover:bg-brand-600";
  const android = (
    <Card key="android" title="Android">
      {release === undefined ? (
        <div className="h-12 animate-pulse rounded-xl bg-fg/[0.06]" />
      ) : release === null || release === "error" ? (
        <p className="rounded-xl bg-fg/[0.05] px-4 py-3.5 text-center text-sm text-fg/65">{t(release ? "The latest version could not be checked. Reload the page." : "The Android version will be here soon.")}</p>
      ) : (
        <>
          <a href={release.url} className={button}>
            <I n="download" /> {t("Download for Android")}
          </a>
          <p className="mt-2 text-center text-xs text-fg/55">
            {t("Version {v} · {size} MB · {date}", { v: release.version, size: (release.size / 1e6).toLocaleString(LOCALES[lang], { maximumFractionDigits: 1 }), date: new Date(release.date).toLocaleDateString(LOCALES[lang], { day: "numeric", month: "long", year: "numeric" }) })}
          </p>
        </>
      )}
      <Steps items={["Open the downloaded file.", "If Android asks, allow your browser to install apps.", "Tap Install. For an update, your sign-in is kept."].map((s) => t(s))} />
    </Card>
  );
  const iphone = (
    <Card key="iphone" title="iPhone">
      <a href="https://psiprod.com/app" className={button}>
        <I n="external" /> {t("Open PSIPROD")}
      </a>
      <p className="mt-2 text-center text-xs text-fg/55">{t("On iPhone the app is always up to date.")}</p>
      <Steps items={["Open PSIPROD in Safari with this button.", "Tap Share, then Add to Home Screen.", "Open the app from its icon and sign in."].map((s) => t(s))} />
    </Card>
  );

  const macApp = release && release !== "error" ? release.mac : null;
  const mac = (
    <Card key="mac" title="Mac">
      {release === undefined ? (
        <div className="h-12 animate-pulse rounded-xl bg-fg/[0.06]" />
      ) : !macApp ? (
        <p className="rounded-xl bg-fg/[0.05] px-4 py-3.5 text-center text-sm text-fg/65">{t(release === "error" ? "The latest version could not be checked. Reload the page." : "The Mac version will be here soon.")}</p>
      ) : (
        <>
          <a href={macApp.url} className={button}>
            <I n="download" /> {t("Download for Mac")}
          </a>
          <p className="mt-2 text-center text-xs text-fg/55">
            {t("Version {v} · {size} MB · macOS 12 or later", { v: macApp.version, size: (macApp.size / 1e6).toLocaleString(LOCALES[lang], { maximumFractionDigits: 1 }) })}
          </p>
        </>
      )}
      <Steps
        items={["Open the file and drag PSIPROD to Applications.", "Open PSIPROD. macOS says it cannot verify it: press Done.", "In System Settings → Privacy & Security, press Open Anyway. Only once per version."].map((s) => t(s))}
      />
    </Card>
  );

  return (
    <div className="py-6 sm:py-10">
      <div className="flex items-center gap-5">
        <span className="grid h-20 w-20 shrink-0 place-items-center rounded-[22px] bg-[#0b0b0c] shadow-lg">
          <LogoMark className="h-14 w-14" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("The PSIPROD app")}</h1>
          <p className="mt-1 text-fg/60">{t("The admin, Mail and Calendar on your phone and your Mac.")}</p>
        </div>
        <figure className="hidden shrink-0 items-center gap-4 lg:flex">
          <figcaption className="w-36 text-end text-sm text-fg/60">{t("Scan to open this page on your phone")}</figcaption>
          <svg viewBox={`0 0 ${qr.size} ${qr.size}`} className="h-28 w-28 rounded-xl bg-white p-2.5" shapeRendering="crispEdges" role="img" aria-label="app.psiprod.com">
            <path d={qr.d} fill="#0b0b0c" />
          </svg>
        </figure>
      </div>
      <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">{isIPhone ? [iphone, android, mac] : isMac ? [mac, iphone, android] : [android, iphone, mac]}</div>
      <section className="mt-5 flex gap-4 rounded-2xl border border-fg/[0.07] bg-surface p-5 sm:p-6">
        <I n="refresh" className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
        <div>
          <h2 className="font-semibold">{t("Updates")}</h2>
          <p className="mt-1 text-sm leading-relaxed text-fg/65">{t("Changes to the admin, Mail and Calendar arrive in the app by themselves. When the Android app itself has a new version, it tells you and installs it.")}</p>
        </div>
      </section>
    </div>
  );
}

function Card({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <section className={cn("rounded-2xl border border-fg/[0.07] bg-surface p-5 sm:p-6", className)}>
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Steps({ items }: { items: string[] }) {
  return (
    <ol className="mt-5 space-y-3">
      {items.map((s, i) => (
        <li key={s} className="flex gap-3 text-sm leading-6">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand/10 text-xs font-bold text-brand-600">{i + 1}</span>
          {s}
        </li>
      ))}
    </ol>
  );
}
