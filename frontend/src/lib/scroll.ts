/** Back to the top of the page. In the mobile app the admin scrolls inside its own frame, under a header that never moves (mobile/mobile.css). */
export function scrollToTop(behavior: ScrollBehavior = "auto") {
  (document.querySelector("html.in-app .app-scroll") ?? window).scrollTo({ top: 0, behavior });
}
