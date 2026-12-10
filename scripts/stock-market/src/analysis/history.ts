// Sorted symbols verified by the original Phase 6B historical loader.
export const REFERENCE_STOCKS = Object.freeze([
  "ASS", "BAG", "CBD", "CNC", "ELT", "EVL", "EWM", "FHG", "GRN", "HRG",
  "IIL", "IOU", "IST", "LAG", "LOS", "LSC", "MCS", "MSG", "MUN", "PRN",
  "PTS", "SYM", "SYS", "TCC", "TCI", "TCM", "TCP", "TCT", "TGP", "THS",
  "TMI", "TSB", "WLT", "WSU", "YAZ",
] as const);

export type ReferenceStockSymbol = (typeof REFERENCE_STOCKS)[number];
const referenceSymbols: ReadonlySet<string> = new Set(REFERENCE_STOCKS);

export function canonicalReferenceSymbol(input: unknown): ReferenceStockSymbol | undefined {
  if (typeof input !== "string") return undefined;
  const ticker = input.trim();
  if (!/^[A-Za-z]{3}$/.test(ticker)) return undefined;
  const symbol = ticker.toUpperCase();
  return referenceSymbols.has(symbol) ? symbol as ReferenceStockSymbol : undefined;
}

export const HOUR_SECONDS = 3600;
export const MIN_UTC_SECOND = 946684800; // 2000-01-01T00:00:00Z
export const UTC_SECOND_LIMIT = 4102444800; // 2100-01-01T00:00:00Z (exclusive)

export function isSupportedUtcSecond(value: number): boolean {
  return Number.isSafeInteger(value) && value >= MIN_UTC_SECOND && value < UTC_SECOND_LIMIT;
}

export function isSupportedUtcHour(value: number): boolean {
  return isSupportedUtcSecond(value) && value % HOUR_SECONDS === 0;
}

export interface HistoricalObservationInput {
  readonly symbol: unknown;
  /** UTC Unix seconds at the start of the hourly candle. */
  readonly startHour: number;
  readonly close?: unknown;
  readonly outstandingShares?: unknown;
}

export type ObservationIssue =
  | { readonly status: "missing"; readonly reason: "missing-row" | "missing-value" }
  | { readonly status: "invalid"; readonly reason: "invalid-value" | "ambiguous-duplicate" }
  | { readonly status: "unavailable"; readonly reason: "hour-not-completed" };

export type ObservationValue = { readonly status: "valid"; readonly value: number } | ObservationIssue;

export interface HistoricalObservation {
  readonly symbol: ReferenceStockSymbol;
  readonly startHour: number;
  readonly close: ObservationValue;
  readonly outstandingShares: ObservationValue;
}

export interface RejectedObservation {
  readonly inputIndex: number;
  readonly reason: "unsupported-symbol" | "misaligned-hour";
}

export interface CoverageGap {
  readonly status: "unavailable";
  readonly symbol: ReferenceStockSymbol;
  readonly hour: number;
  readonly issue: ObservationIssue;
}

export type HistoricalCoverage =
  | { readonly status: "available"; readonly startHour: number; readonly endHour: number }
  | CoverageGap;

const ambiguousDuplicate = Symbol("ambiguous duplicate");
type StoredValue = number | null | { readonly invalidInput: unknown } | typeof ambiguousDuplicate;
type Field = "close" | "outstandingShares";
type StoredObservation = Record<Field, StoredValue>;
const RANGE_CLOSE_COUNT = 720;

/** The last candle whose full hour has elapsed as of the given UTC Unix second. */
export function lastCompletedHour(asOf: number): number {
  if (!isSupportedUtcSecond(asOf)) throw new RangeError("Expected supported UTC Unix seconds for asOf");
  return asOf - asOf % HOUR_SECONDS - HOUR_SECONDS;
}

function storeValue(input: unknown, field: Field): StoredValue {
  if (input == null) return null;
  if (typeof input === "number" && Number.isFinite(input) && input > 0
      && (field === "close" || Number.isSafeInteger(input))) {
    return input;
  }
  return { invalidInput: input };
}

function mergeDuplicate(previous: StoredValue, input: unknown): StoredValue {
  if (previous === ambiguousDuplicate) return previous;
  const original = previous !== null && typeof previous === "object" ? previous.invalidInput : previous;
  return Object.is(original, input ?? null) ? previous : ambiguousDuplicate;
}

function observationIssue(value: Exclude<StoredValue, number> | undefined): ObservationIssue {
  if (value === undefined) return { status: "missing", reason: "missing-row" };
  if (value === null) return { status: "missing", reason: "missing-value" };
  return { status: "invalid", reason: value === ambiguousDuplicate ? "ambiguous-duplicate" : "invalid-value" };
}

function observationValue(value: StoredValue | undefined): ObservationValue {
  return typeof value === "number" ? { status: "valid", value } : observationIssue(value);
}

function assertReferenceSymbol(symbol: ReferenceStockSymbol): void {
  if (!referenceSymbols.has(symbol)) throw new RangeError("Expected a canonical reference symbol");
}

export class HistoricalData {
  private readonly byStock = new Map<ReferenceStockSymbol, Map<number, StoredObservation>>();
  readonly rejectedObservations: readonly RejectedObservation[];

  constructor(inputs: Iterable<HistoricalObservationInput>) {
    const rejected: RejectedObservation[] = [];
    let inputIndex = 0;
    for (const { symbol: inputSymbol, startHour, close, outstandingShares } of inputs) {
      const symbol = canonicalReferenceSymbol(inputSymbol);
      if (!symbol) {
        rejected.push({ inputIndex, reason: "unsupported-symbol" });
      } else if (!isSupportedUtcHour(startHour)) {
        rejected.push({ inputIndex, reason: "misaligned-hour" });
      } else {
        let hours = this.byStock.get(symbol);
        if (!hours) {
          hours = new Map();
          this.byStock.set(symbol, hours);
        }
        const previous = hours.get(startHour);
        if (previous) {
          previous.close = mergeDuplicate(previous.close, close);
          previous.outstandingShares = mergeDuplicate(previous.outstandingShares, outstandingShares);
        } else {
          hours.set(startHour, {
            close: storeValue(close, "close"),
            outstandingShares: storeValue(outstandingShares, "outstandingShares"),
          });
        }
      }
      inputIndex++;
    }
    this.rejectedObservations = rejected;
  }

  observation(symbol: ReferenceStockSymbol, startHour: number, asOf: number): HistoricalObservation {
    assertReferenceSymbol(symbol);
    if (!isSupportedUtcHour(startHour)) throw new RangeError("Expected a supported aligned UTC candle start");
    if (startHour > lastCompletedHour(asOf)) {
      const incomplete = { status: "unavailable", reason: "hour-not-completed" } as const;
      return { symbol, startHour, close: incomplete, outstandingShares: incomplete };
    }
    const stored = this.byStock.get(symbol)?.get(startHour);
    return {
      symbol, startHour,
      close: observationValue(stored?.close),
      outstandingShares: observationValue(stored?.outstandingShares),
    };
  }

  marketCloseCoverage(asOf: number): HistoricalCoverage {
    const endHour = lastCompletedHour(asOf);
    const startHour = endHour - 168 * HOUR_SECONDS;
    for (const symbol of REFERENCE_STOCKS) {
      const gap = this.findGap(symbol, "close", startHour, endHour);
      if (gap) return gap;
    }
    return { status: "available", startHour, endHour };
  }

  stockCloseCoverage(symbol: ReferenceStockSymbol, asOf: number): HistoricalCoverage {
    return this.stockCoverage(symbol, "close", RANGE_CLOSE_COUNT, asOf);
  }

  stockCloseRange(symbol: ReferenceStockSymbol, asOf: number):
    | { readonly status: "available"; readonly close: number; readonly minimum: number; readonly maximum: number }
    | CoverageGap {
    let close = 0;
    let minimum = Infinity;
    let maximum = -Infinity;
    const coverage = this.stockCoverage(symbol, "close", RANGE_CLOSE_COUNT, asOf, (value) => {
      // The window is scanned newest first and validated closes are strictly positive.
      if (close === 0) close = value;
      if (value < minimum) minimum = value;
      if (value > maximum) maximum = value;
    });
    return coverage.status === "unavailable" ? coverage : { status: "available", close, minimum, maximum };
  }

  stockShareCoverage(symbol: ReferenceStockSymbol, asOf: number): HistoricalCoverage {
    return this.stockCoverage(symbol, "outstandingShares", 25, asOf);
  }

  private stockCoverage(
    symbol: ReferenceStockSymbol, field: Field, length: number, asOf: number,
    visit?: (value: number) => void,
  ): HistoricalCoverage {
    assertReferenceSymbol(symbol);
    const endHour = lastCompletedHour(asOf);
    const startHour = endHour - (length - 1) * HOUR_SECONDS;
    return this.findGap(symbol, field, startHour, endHour, visit) ?? { status: "available", startHour, endHour };
  }

  private findGap(
    symbol: ReferenceStockSymbol, field: Field, startHour: number, endHour: number,
    visit?: (value: number) => void,
  ): CoverageGap | undefined {
    const hours = this.byStock.get(symbol);
    for (let hour = endHour; hour >= startHour; hour -= HOUR_SECONDS) {
      const value = hours?.get(hour)?.[field];
      if (typeof value !== "number") {
        return { status: "unavailable", symbol, hour, issue: observationIssue(value) };
      }
      visit?.(value);
    }
  }
}
