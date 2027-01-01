/**
 * Has the browser ask before the page is closed or loaded again, until the
 * function it returns is called.
 *
 * Held by the work rather than by the component that started it: an upload
 * goes on when its page in the app is left, and is lost with the tab all the
 * same.
 */
export function askBeforeLeaving(): () => void {
  const ask = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    // What Chrome and Edge before 119 read instead (MDN, beforeunload).
    event.returnValue = true;
  };
  window.addEventListener('beforeunload', ask);
  return () => window.removeEventListener('beforeunload', ask);
}
