import { canonicalReferenceSymbol, HOUR_SECONDS, isSupportedUtcHour, isSupportedUtcSecond } from "./history";
import type { HistoricalObservation, ObservationIssue, ReferenceStockSymbol } from "./history";

type InvalidReason = "entry-price" | "valuation-price" | "selling-fee" | "net-target"
  | "target-price" | "entry-time" | "assessment-time" | "observation-time"
  | "assessment-before-entry" | "holding-hours" | "deadline-overflow" | "deadline-out-of-range"
  | "expected-symbol" | "nonfinite-result";

export type ExitCalculation<T> =
  | { readonly status: "available"; readonly value: T }
  | { readonly status: "invalid"; readonly reason: InvalidReason }
  | { readonly status: "unavailable"; readonly reason: "missing-close" | "wrong-close-hour" | "wrong-symbol" | "not-yet-held" }
  | { readonly status: "unavailable"; readonly reason: "close-unavailable"; readonly issue: ObservationIssue };

function isPrice(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function isFee(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value < 1;
}

/** Hypothetical per-share return at the supplied valuation, using the frozen proceeds order. */
export function feeAdjustedReturn(entryPrice: number, valuationPrice: number, sellingFee: number): ExitCalculation<number> {
  if (!isPrice(entryPrice)) return { status: "invalid", reason: "entry-price" };
  if (!isPrice(valuationPrice)) return { status: "invalid", reason: "valuation-price" };
  if (!isFee(sellingFee)) return { status: "invalid", reason: "selling-fee" };
  const value = valuationPrice * (1 - sellingFee) / entryPrice - 1;
  return Number.isFinite(value) ? { status: "available", value } : { status: "invalid", reason: "nonfinite-result" };
}

/** Unrounded threshold used to assess a completed close in the frozen reference. */
export function theoreticalTargetPrice(entryPrice: number, netTarget: number, sellingFee: number): ExitCalculation<number> {
  if (!isPrice(entryPrice)) return { status: "invalid", reason: "entry-price" };
  if (!Number.isFinite(netTarget) || netTarget < 0) return { status: "invalid", reason: "net-target" };
  if (!isFee(sellingFee)) return { status: "invalid", reason: "selling-fee" };
  const value = entryPrice * (1 + netTarget) / (1 - sellingFee);
  return Number.isFinite(value) ? { status: "available", value } : { status: "invalid", reason: "nonfinite-result" };
}

/** Evaluate only the close immediately preceding a caller-selected UTC hourly assessment. */
export function assessCompletedCloseTarget(
  expectedSymbol: ReferenceStockSymbol,
  targetPrice: number,
  enteredAt: number,
  assessmentHour: number,
  observation?: Pick<HistoricalObservation, "symbol" | "startHour" | "close">,
): ExitCalculation<boolean> {
  if (!expectedSymbol || canonicalReferenceSymbol(expectedSymbol) !== expectedSymbol) {
    return { status: "invalid", reason: "expected-symbol" };
  }
  if (!isPrice(targetPrice)) return { status: "invalid", reason: "target-price" };
  if (!isSupportedUtcSecond(enteredAt)) return { status: "invalid", reason: "entry-time" };
  if (!isSupportedUtcHour(assessmentHour)) {
    return { status: "invalid", reason: "assessment-time" };
  }
  if (enteredAt > assessmentHour) return { status: "invalid", reason: "assessment-before-entry" };
  if (enteredAt === assessmentHour) return { status: "unavailable", reason: "not-yet-held" };
  if (!observation) return { status: "unavailable", reason: "missing-close" };
  if (observation.symbol !== expectedSymbol) return { status: "unavailable", reason: "wrong-symbol" };
  if (!isSupportedUtcHour(observation.startHour)) {
    return { status: "invalid", reason: "observation-time" };
  }
  if (observation.startHour !== assessmentHour - HOUR_SECONDS) {
    return { status: "unavailable", reason: "wrong-close-hour" };
  }
  if (observation.close.status !== "valid") {
    return { status: "unavailable", reason: "close-unavailable", issue: observation.close };
  }
  if (!isPrice(observation.close.value)) return { status: "invalid", reason: "valuation-price" };
  return { status: "available", value: observation.close.value >= targetPrice };
}

/** Compare elapsed wall-clock seconds independently of prices and hourly assessments. */
export function assessHoldingDeadline(
  enteredAt: number, asOf: number, holdingHours: number,
): ExitCalculation<{ readonly deadline: number; readonly due: boolean }> {
  if (!isSupportedUtcSecond(enteredAt)) return { status: "invalid", reason: "entry-time" };
  if (!isSupportedUtcSecond(asOf)) return { status: "invalid", reason: "assessment-time" };
  if (asOf < enteredAt) return { status: "invalid", reason: "assessment-before-entry" };
  if (!Number.isSafeInteger(holdingHours) || holdingHours <= 0) {
    return { status: "invalid", reason: "holding-hours" };
  }
  const holdingSeconds = holdingHours * HOUR_SECONDS;
  const deadline = enteredAt + holdingSeconds;
  if (!Number.isSafeInteger(deadline)) return { status: "invalid", reason: "deadline-overflow" };
  if (!isSupportedUtcSecond(deadline)) return { status: "invalid", reason: "deadline-out-of-range" };
  return { status: "available", value: { deadline, due: asOf - enteredAt >= holdingSeconds } };
}
