import { useEffect, useRef } from "react";
import ShellBar from "../top-menu/ShellBar";

// App-only keyboard behavior around the canonical ShellBar; no kit code is edited.
export default function CompactTopMenu({ modeUnknown = false, modeUnavailable = false, ...props }) {
  const root = useRef(null);
  const menu = () => root.current?.querySelector('[data-testid="menu-button"]');
  const sheet = () => root.current?.querySelector('[data-testid="menu-sheet"]');
  const dismiss = () => { if (sheet()) { menu()?.click(); menu()?.focus(); } };
  useEffect(() => {
    const group = root.current?.querySelector('[data-testid="mode-seg"]');
    if (!group) return;
    if (modeUnknown || modeUnavailable) group.setAttribute("inert", "");
    else group.removeAttribute("inert");
    group.setAttribute("aria-busy", String(modeUnknown));
    group.setAttribute("aria-disabled", String(modeUnavailable));
  }, [modeUnknown, modeUnavailable]);
  useEffect(() => {
    const key = (event) => {
      if (event.key !== "Escape" || !sheet()) return;
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    };
    const outside = (event) => { if (sheet() && !root.current?.contains(event.target)) dismiss(); };
    const restoreAfterAction = () => {
      const active = document.activeElement;
      if (sheet()?.contains(active) && active?.matches(".sheet__tools button")) requestAnimationFrame(() => {
        if (!document.querySelector('[role="dialog"], .rn-backdrop')) menu()?.focus();
      });
    };
    document.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", outside, true);
    // Capture before React closes the sheet and the browser drops focus from its removed button.
    document.addEventListener("click", restoreAfterAction, true);
    return () => { document.removeEventListener("keydown", key, true); document.removeEventListener("pointerdown", outside, true); document.removeEventListener("click", restoreAfterAction, true); };
  }, []);
  return <span ref={root} className="compact-top-menu" inert={modeUnknown ? "" : undefined} aria-busy={modeUnknown} onClickCapture={(event) => {
    // The kit's desktop Reset emits the bridge; its sheet Reset does not.
    if (event.target.closest('[data-testid="sheet-reset"]')) window.dispatchEvent(new CustomEvent("lab:top-menu-reset"));
    const destination = event.target.closest('a[href^="#"]');
    if (!destination) return;
    // ShellBar's anchor handler has no modifier-key check. Let the browser handle
    // a new-tab gesture instead of also navigating this tab.
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) { event.stopPropagation(); return; }
    if (destination.closest(".sheet")) dismiss();
  }}><ShellBar brand={{ mark: "DL", name: "Delegation Lab", href: "#agent" }} {...props} /></span>;
}
