/** Map touch movement along the visible track, including the page's 90-degree rotation. */
export function bindTimeSlider(input: HTMLInputElement, root: HTMLElement) {
  const abort = new AbortController();
  const options = { signal: abort.signal };
  let pointerId: number | null = null;
  const update = (event: PointerEvent) => {
    const rect = input.getBoundingClientRect();
    const rotated = root.dataset.forcedLandscape === 'true';
    const length = rotated ? rect.height : rect.width;
    // The thumb centre travels between 11px insets (22px thumb in CSS).
    const offset = rotated ? event.clientY - rect.top : event.clientX - rect.left;
    const fraction = Math.max(0, Math.min(1, (offset - 11) / Math.max(1, length - 22)));
    const min = Number(input.min), max = Number(input.max), step = Number(input.step) || .25;
    const value = Math.max(min, Math.min(max, min + Math.round(fraction * (max - min) / step) * step));
    if (Number(input.value) === value) return;
    input.value = String(value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const clear = () => {
    const previous = pointerId;
    pointerId = null;
    if (previous !== null && input.hasPointerCapture?.(previous)) input.releasePointerCapture(previous);
  };
  input.addEventListener('pointerdown', event => {
    if (input.disabled || event.button !== 0 || pointerId !== null) return;
    event.preventDefault();
    input.focus({ preventScroll: true });
    pointerId = event.pointerId;
    input.setPointerCapture?.(event.pointerId);
    update(event);
  }, options);
  input.addEventListener('pointermove', event => {
    if (event.pointerId !== pointerId) return;
    event.preventDefault(); update(event);
  }, options);
  input.addEventListener('pointerup', event => {
    if (event.pointerId !== pointerId) return;
    event.preventDefault(); update(event); clear();
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, options);
  for (const type of ['pointercancel', 'lostpointercapture']) input.addEventListener(type, event => {
    if ((event as PointerEvent).pointerId === pointerId) clear();
  }, options);
  for (const type of ['campus-layout', 'resize', 'blur']) window.addEventListener(type, clear, options);
  document.addEventListener('visibilitychange', clear, options);
  return () => { clear(); abort.abort(); };
}
