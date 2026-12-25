/** Button-driven landscape works without fullscreen or device orientation permissions. */
export function createLandscapeBrowsing(root: HTMLElement, button: HTMLButtonElement, guide: HTMLElement, _notify: (message: string) => void) {
  let active=false, disposed=false, layoutKey='';
  const preferenceKey='campus-landscape';
  try { active=window.sessionStorage.getItem(preferenceKey)==='true'; }
  catch { /* Browsing still works when storage is unavailable. */ }
  function remember() {
    try { window.sessionStorage.setItem(preferenceKey,String(active)); }
    catch { /* Some private and embedded browsers block storage. */ }
  }
  function render() {
    if (disposed) return;
    const width=window.innerWidth, height=window.innerHeight;
    const forced=active && width<height;
    button.disabled=false;
    button.setAttribute('aria-busy','false');
    button.setAttribute('aria-pressed',String(active));
    button.setAttribute('aria-label',active?'退出横屏浏览':'横屏浏览');
    button.querySelector('span')!.textContent=active?'退出横屏':'横屏浏览';
    root.dataset.landscapeBrowsing=String(active);
    root.dataset.forcedLandscape=String(forced);
    root.style.setProperty('--physical-width',`${width}px`);
    root.style.setProperty('--landscape-width',`${Math.max(width,height)}px`);
    root.style.setProperty('--landscape-height',`${Math.min(width,height)}px`);
    guide.hidden=true;
    const next=`${width}:${height}:${active}:${forced}`;
    if (next!==layoutKey) { layoutKey=next; window.dispatchEvent(new Event('campus-layout')); }
  }
  function exit() { active=false;remember();render(); }
  window.addEventListener('resize',render);
  window.addEventListener('orientationchange',render);
  render();
  return {
    toggle() { active=!active;remember();render(); },exit,
    dispose() {
      disposed=true;
      window.removeEventListener('resize',render);window.removeEventListener('orientationchange',render);
    },
  };
}
