export function tabSwitchScrollTop(
  scrollY: number,
  collapseY: number | null,
): number {
  if (collapseY === null || scrollY <= 0) return 0;
  return scrollY >= collapseY ? Math.ceil(collapseY) : scrollY;
}
