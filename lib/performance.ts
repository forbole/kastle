/**
 * The 24h change of a holding worth `totalUsd` now and `lastDayUsd` a day ago,
 * and its share of the current value as a 2-decimal percent string.
 */
export function performanceOf(totalUsd: number, lastDayUsd: number) {
  const performance = totalUsd - lastDayUsd;
  const performanceInPercent =
    totalUsd === 0 ? "0.00" : ((performance / totalUsd) * 100).toFixed(2);
  return { performance, performanceInPercent };
}
