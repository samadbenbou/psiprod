import { useI18n } from "../lib/i18n";
import { ButtonLink, useTitle } from "../components/Common";
import { RevealText } from "../components/Reveal";

export default function NotFound() {
  const { t, path } = useI18n();
  useTitle(t("common.not_found_title"));
  return (
    <section className="container-x flex min-h-[90vh] flex-col justify-center pt-32">
      <p className="display text-[clamp(6rem,28vw,24rem)] leading-none text-brand" dir="ltr">404</p>
      <RevealText as="h1" text={t("common.not_found_title")} className="display mt-4 text-[clamp(2rem,5vw,4.5rem)]" />
      <p className="mt-6 max-w-lg text-lg text-white/60">{t("common.not_found_text")}</p>
      <div className="mt-10">
        <ButtonLink to={path()}>{t("common.go_home")}</ButtonLink>
      </div>
    </section>
  );
}
