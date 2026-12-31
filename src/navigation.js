export function destination(key, shift, current, count) {
  if (!count) return 0;
  if (key === 'Home') return 0;
  if (key === 'End' || key === 'G') return count - 1;
  const delta = ['PageUp', 'ArrowLeft', 'k', 'h'].includes(key) || (key === ' ' && shift) ? -1
    : [' ', 'PageDown', 'ArrowRight', 'j', 'l'].includes(key) ? 1 : 0;
  return Math.max(0, Math.min(count - 1, current + delta));
}
export const navigationKeys = new Set([' ', 'PageDown', 'ArrowRight', 'PageUp', 'ArrowLeft', 'Home', 'End', 'j', 'k', 'h', 'l', 'g', 'G']);

export function createNavigationSequence() {
  let firstG = null;
  return {
    reset() { firstG = null; },
    press(key, now = performance.now()) {
      if (key === 'g') {
        const complete = firstG !== null && now - firstG <= 1000;
        firstG = complete ? null : now;
        return complete ? 'Home' : null;
      }
      firstG = null;
      return navigationKeys.has(key) ? key : null;
    },
  };
}
