const DROP = "script,style,iframe,frame,frameset,object,embed,form,input,button,textarea,select,link,meta,base,svg,math,template,noscript,audio,video";
const SAFE_URL = /^(https?:|mailto:|tel:|cid:|data:image\/(png|jpe?g|gif|webp);)/i;

/**
 * Makes HTML safe to place in the page (signature and message editors): no scripts, no event handlers,
 * no page-wide styles, only web, mail, phone and image links. Incoming mail is shown in a sandboxed frame instead.
 */
export function sanitizeHtml(html: string) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll(DROP).forEach((el) => el.remove());
  doc.body.querySelectorAll<HTMLElement>("*").forEach((el) => {
    for (const { name, value } of [...el.attributes]) {
      const url = name === "href" || name === "src" || name === "background";
      const known = url || /^(style|class|alt|title|width|height|align|valign|bgcolor|color|face|size|border|cellpadding|cellspacing|colspan|rowspan|dir|lang|target|rel|role|data-signature|data-quote)$/.test(name);
      if (!known || (url && !SAFE_URL.test(value.trim()))) el.removeAttribute(name);
    }
    if (el.style) for (const prop of ["position", "z-index", "top", "left", "right", "bottom"]) el.style.removeProperty(prop);
    el.removeAttribute("class");
  });
  return doc.body.innerHTML;
}

/** True when the editor holds no text and no picture. */
export function isEmptyHtml(html: string) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return !doc.body.textContent?.trim() && !doc.body.querySelector("img");
}
