import { lastCompletedHour, REFERENCE_STOCKS } from "./history";
import type { CoverageGap, HistoricalCoverage, HistoricalData, ObservationValue, ReferenceStockSymbol } from "./history";

export type Strategy = "dip7" | "dip_flow" | "range20";
type FeatureName = "sevenDayReturn" | "shareGrowth24h" | "rangePosition";

export type FeatureAssessment =
  | { readonly status: "available"; readonly value: number }
  | { readonly status: "unavailable"; readonly reason: "incomplete-coverage"; readonly gap: CoverageGap }
  | { readonly status: "unavailable"; readonly reason: "nonfinite-result" | "zero-range" };

export type StrategyAssessment =
  | { readonly status: "eligible"; readonly score: number }
  | { readonly status: "nonqualifying"; readonly reason: "insufficient-dip" | "insufficient-share-growth" | "above-range-limit" }
  | { readonly status: "unavailable"; readonly feature: FeatureName };

export interface StockAssessment {
  readonly symbol: ReferenceStockSymbol;
  readonly features: Readonly<Record<FeatureName, FeatureAssessment>>;
  readonly strategies: Readonly<Record<Strategy, StrategyAssessment>>;
}

function missingCoverage(gap: CoverageGap): FeatureAssessment {
  return { status: "unavailable", reason: "incomplete-coverage", gap };
}

function finiteFeature(value: number): FeatureAssessment {
  return Number.isFinite(value)
    ? { status: "available", value }
    : { status: "unavailable", reason: "nonfinite-result" };
}

function endpointChange(
  history: HistoricalData, symbol: ReferenceStockSymbol, asOf: number, coverage: HistoricalCoverage,
  field: "close" | "outstandingShares", current: ObservationValue | undefined,
): FeatureAssessment {
  if (coverage.status === "unavailable") return missingCoverage(coverage);
  const previous = history.observation(symbol, coverage.startHour, asOf)[field];
  if (current?.status !== "valid" || previous.status !== "valid") {
    throw new Error("Validated historical coverage must include both endpoints");
  }
  return finiteFeature(current.value / previous.value - 1);
}

function rangePosition(history: HistoricalData, symbol: ReferenceStockSymbol, asOf: number): FeatureAssessment {
  const range = history.stockCloseRange(symbol, asOf);
  if (range.status === "unavailable") return missingCoverage(range);
  const numerator = range.close - range.minimum;
  const denominator = range.maximum - range.minimum;
  if (denominator === 0) return { status: "unavailable", reason: "zero-range" };
  return finiteFeature(numerator / denominator);
}

function assessDip(sevenDayReturn: FeatureAssessment): StrategyAssessment {
  if (sevenDayReturn.status === "unavailable") return { status: "unavailable", feature: "sevenDayReturn" };
  return sevenDayReturn.value <= -0.01
    ? { status: "eligible", score: sevenDayReturn.value }
    : { status: "nonqualifying", reason: "insufficient-dip" };
}

function assessDipFlow(dip: StrategyAssessment, shareGrowth: FeatureAssessment): StrategyAssessment {
  if (dip.status === "unavailable") return dip;
  if (shareGrowth.status === "unavailable") return { status: "unavailable", feature: "shareGrowth24h" };
  if (dip.status === "nonqualifying") return dip;
  return shareGrowth.value >= 0.01 ? dip : { status: "nonqualifying", reason: "insufficient-share-growth" };
}

function assessRange(position: FeatureAssessment): StrategyAssessment {
  if (position.status === "unavailable") return { status: "unavailable", feature: "rangePosition" };
  return position.value <= 0.20
    ? { status: "eligible", score: position.value }
    : { status: "nonqualifying", reason: "above-range-limit" };
}

export function evaluateStrategies(history: HistoricalData, asOf: number): {
  readonly signalHour: number;
  readonly stocks: readonly StockAssessment[];
} {
  const marketCoverage = history.marketCloseCoverage(asOf);
  const signalHour = lastCompletedHour(asOf);
  const stocks = REFERENCE_STOCKS.map((symbol): StockAssessment => {
    const shareCoverage = history.stockShareCoverage(symbol, asOf);
    const current = marketCoverage.status === "available" || shareCoverage.status === "available"
      ? history.observation(symbol, signalHour, asOf)
      : undefined;
    const sevenDayReturn = endpointChange(history, symbol, asOf, marketCoverage, "close", current?.close);
    const shareGrowth24h = endpointChange(history, symbol, asOf, shareCoverage, "outstandingShares", current?.outstandingShares);
    const position = rangePosition(history, symbol, asOf);
    const dip7 = assessDip(sevenDayReturn);
    return {
      symbol,
      features: { sevenDayReturn, shareGrowth24h, rangePosition: position },
      strategies: { dip7, dip_flow: assessDipFlow(dip7, shareGrowth24h), range20: assessRange(position) },
    };
  });
  return { signalHour, stocks };
}

export function rankCandidates(stocks: readonly StockAssessment[], strategy: Strategy): {
  readonly symbol: ReferenceStockSymbol;
  readonly score: number;
}[] {
  const candidates = [];
  for (const { symbol, strategies } of stocks) {
    const result = strategies[strategy];
    if (result.status === "eligible") candidates.push({ symbol, score: result.score });
  }
  return candidates.sort((left, right) => {
    if (left.score !== right.score) return left.score < right.score ? -1 : 1;
    if (left.symbol === right.symbol) return 0;
    return left.symbol < right.symbol ? -1 : 1;
  });
}
