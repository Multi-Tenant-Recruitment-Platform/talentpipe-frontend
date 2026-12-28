/**
 * Each page is its own file, named after its content. A deploy replaces those
 * files, so a tab opened before it asks for a name that no longer exists. Only
 * a reload helps: it fetches the new index.html and, with it, the new names.
 */

const RELOADED_BUILD_KEY = 'tp.reloadedBuild';

/** This build's own address: Vite puts a content hash in it, so every build differs. */
const CURRENT_BUILD = import.meta.url;

/** How Chrome, Firefox, Safari and Vite's CSS preload each word the same failure. */
const MISSING_FILE =
  /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|unable to preload css/i;

/** Whether a page failed because its file could not be downloaded, not because of a bug in it. */
export function isMissingPageFile(error: unknown): boolean {
  return error instanceof Error && MISSING_FILE.test(error.message);
}

/**
 * True the first time a build asks, false after that, so a file that is still
 * missing after the reload cannot send the tab into a reload loop.
 */
export function claimReload(build: string = CURRENT_BUILD): boolean {
  try {
    if (sessionStorage.getItem(RELOADED_BUILD_KEY) === build) return false;
    sessionStorage.setItem(RELOADED_BUILD_KEY, build);
    return true;
  } catch {
    // Storage is blocked, so a loop could not be detected: leave it to the user.
    return false;
  }
}

export function reloadPage(): void {
  window.location.reload();
}
