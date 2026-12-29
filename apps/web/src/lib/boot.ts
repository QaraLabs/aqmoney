// Which screen a page prepares for before the app's scripts have loaded: the app for a reader who
// will be let in (a token stored on this device, or this tab's demo), else the connect screen. In
// the app's shell it picks the skeleton shown first and the screen's code the page starts loading
// at once (vite.config.ts); on the prerendered landing page it sends that reader on to the app.
// The hint is one word in localStorage and says nothing about the data; a wrong guess only shows
// the other skeleton and loads the other screen's code, or the landing page.

// Stored names keep the `qaramoney-` prefix from before the rename, so saved choices survive it.
const STORAGE_KEY = "qaramoney-boot";

/** "The demo is on" in this tab's sessionStorage; the session sets it, and a reload re-enters it. */
export const DEMO_FLAG_KEY = "qaramoney-demo";

export type BootScreen = "app" | "connect";

/** The screens a reader can pick as their home page (Settings), the app's first screen. */
export const HOME_PAGES = ["/overview", "/transactions"] as const;
export type HomePage = (typeof HOME_PAGES)[number];

// Where the chosen home page is stored, as JSON. `homePage` in `device-preferences.ts` owns the
// choice; the landing page's redirect reads the key itself, since it runs before the app's code.
const HOME_PAGE_KEY = "qaramoney-home-page";

/** The open sidebar's width in px: as it comes, and how far it can be dragged. */
export const SIDEBAR_WIDTH = { initial: 272, min: 220, max: 480 };

const pickScreen = `var screen = "connect";
  try {
    if (localStorage.getItem(${JSON.stringify(STORAGE_KEY)}) === "app") screen = "app";
    if (sessionStorage.getItem(${JSON.stringify(DEMO_FLAG_KEY)}) === "on") screen = "app";
  } catch (e) {}`;

/**
 * Runs as an inline script in the document head, before the first paint. It sets `data-boot` on
 * <html>, which the boot skeleton's classes and the route preloads of the built shell read, and
 * what the skeleton must match: `data-boot-page`, the URL's page, `data-boot-folded` when the
 * sidebar was left folded, `data-boot-alone` when it has no accounts on this page, and the width it
 * was dragged to (`panelCollapsed`, `panelEverywhere` and `sidebarWidth` in `device-preferences.ts`
 * own those choices).
 */
export const bootScript = `(function () {
  ${pickScreen}
  var root = document.documentElement.dataset;
  root.boot = screen;
  root.bootPage = location.pathname.split("/")[1];
  try {
    if (localStorage.getItem("qaramoney-panel-collapsed") === "true") root.bootFolded = "";
    if (localStorage.getItem("qaramoney-panel-everywhere") === "false" && !/^(overview|transactions)$/.test(root.bootPage)) root.bootAlone = "";
    var width = Number(localStorage.getItem("qaramoney-sidebar-width"));
    if (width >= ${SIDEBAR_WIDTH.min} && width <= ${SIDEBAR_WIDTH.max}) document.documentElement.style.setProperty("--sidebar-width", width + "px");
  } catch (e) {}
})();`;

/**
 * Runs as an inline script in the landing page's head: a reader the app will let in goes to their
 * home page before the landing page paints.
 */
export const landingRedirectScript = `(function () {
  ${pickScreen}
  if (screen !== "app") return;
  var home = ${JSON.stringify(HOME_PAGES[0])};
  try {
    var picked = JSON.parse(localStorage.getItem(${JSON.stringify(HOME_PAGE_KEY)}));
    if (${JSON.stringify(HOME_PAGES)}.indexOf(picked) >= 0) home = picked;
  } catch (e) {}
  location.replace(home);
})();`;

/**
 * Called by the session gates with the screen they let the reader into: "app" only for a stored
 * token, since the demo is remembered by its own flag and only in its tab.
 */
export function rememberBootScreen(screen: BootScreen) {
  try {
    localStorage.setItem(STORAGE_KEY, screen);
  } catch {
    // Not remembered: the next load prepares for the connect screen.
  }
}
