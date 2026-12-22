const KEY = "in-app-nav";

/** Call whenever the visitor moves between pages inside the site. */
export function markInAppNav() {
  (window as unknown as { __inApp?: boolean }).__inApp = true;
  try {
    sessionStorage.setItem(KEY, "1");
  } catch {
    /* storage not available */
  }
}

export function hasInAppHistory() {
  if ((window as unknown as { __inApp?: boolean }).__inApp) return true;
  try {
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

/** A "Back" that never leaves the site: with none of our pages behind us, it goes home. */
export function goBackOrHome(router: {
  back: () => void;
  push: (href: string) => void;
}) {
  if (hasInAppHistory() && window.history.length > 1) router.back();
  else router.push("/");
}