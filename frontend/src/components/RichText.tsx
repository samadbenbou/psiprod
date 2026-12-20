import { Fragment } from "react";
import { Link } from "react-router";
import { inlineParts } from "../lib/article";
import { useI18n } from "../lib/i18n";

/** Site paths that are files, not pages of the app (served as plain links). */
const FILE_PATH = /^\/(?:media|uploads|assets|api)\/|\.[a-z0-9]{2,5}(?:[?#]|$)/i;
const LANG_PATH = /^\/(?:en|fr|ar)(?:[/?#]|$)/;

/**
 * One line of article text with its inline markup: **bold**, [text](/path) (in-app link, the reader's
 * language is added to paths without one) and [text](https://…) (new tab). Other targets are plain text.
 */
export function RichText({ text }: { text: string }) {
  const { lang } = useI18n();
  return (
    <>
      {inlineParts(text).map((part, i) => {
        if (part.type === "bold")
          return (
            <strong key={i} className="font-semibold text-white">
              {part.text}
            </strong>
          );
        if (part.type === "link") {
          const cls = "font-medium text-white underline decoration-brand decoration-2 underline-offset-4 transition-colors hover:text-brand";
          if (part.external)
            return (
              <a key={i} href={part.href} target="_blank" rel="noopener noreferrer" className={cls}>
                {part.text}
                <span aria-hidden="true" className="ms-0.5 inline-block text-[0.8em] text-brand rtl:-scale-x-100">
                  ↗
                </span>
              </a>
            );
          if (FILE_PATH.test(part.href))
            return (
              <a key={i} href={part.href} className={cls}>
                {part.text}
              </a>
            );
          return (
            <Link key={i} to={LANG_PATH.test(part.href) ? part.href : `/${lang}${part.href}`} className={cls}>
              {part.text}
            </Link>
          );
        }
        return <Fragment key={i}>{part.text}</Fragment>;
      })}
    </>
  );
}
