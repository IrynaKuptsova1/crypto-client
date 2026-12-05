import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import PriceChart from "./PriceChart";
import CoinCombobox, { type Coin } from "./CoinCombobox";
import DateRangePicker, { availableDates } from "./DateRangePicker";
import { API_BASE_URL } from "./apiUrl";
import PriceSource, { PRICE_SOURCES } from "./PriceSource";
import "./App.css";

type CryptoResponse = {
  price?: number;
  average_price?: number;
  created_time: number | string;
};

const PERIODS = [
  { label: "15m", duration: 15 * 60 * 1000 },
  { label: "1h", duration: 60 * 60 * 1000 },
  { label: "4h", duration: 4 * 60 * 60 * 1000 },
  { label: "24h", duration: 24 * 60 * 60 * 1000 },
] as const;

type QuickPeriod = (typeof PERIODS)[number]["label"];
type Period = QuickPeriod | "Custom range";
type Filters = { symbol: string; market: string; period: Period; startDate: string; endDate: string; quickPeriod: QuickPeriod };
type Preferences = { filters: Filters; applied: Filters | null };
type FieldErrors = Partial<Record<"symbol" | "start-date" | "end-date", string>>;
type PriceRequest = { symbol: string; source: string; period: Period; params: URLSearchParams };

const priceFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const smallPriceFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumSignificantDigits: 7,
});

function formatPrice(price: number) {
  return price > 0 && price < 1 ? smallPriceFormatter.format(price) : priceFormatter.format(price);
}

const STORAGE_KEY = "crypto-client.filters.v1";
const DEFAULT_FILTERS: Filters = {
  symbol: "", market: "", period: "15m", startDate: "", endDate: "", quickPeriod: "15m",
};

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const { first, last } = availableDates();
  if (value < first || value > last) return false;
  const day = new Date(`${value}T00:00:00`);
  return Number.isFinite(day.getTime()) && day.getDate() === Number(value.slice(-2));
}

function readFilters(input: unknown, applied = false): Filters | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const quickPeriod = PERIODS.find(({ label }) => label === raw.quickPeriod)?.label;
  const period = raw.period === "Custom range" ? raw.period : PERIODS.find(({ label }) => label === raw.period)?.label;
  const market = PRICE_SOURCES.find(({ value }) => value === raw.market)?.value;
  const symbol = typeof raw.symbol === "string" && raw.symbol.length <= 32 ? raw.symbol : "";
  const startDate = validDate(raw.startDate) ? raw.startDate : "";
  const endDate = startDate && validDate(raw.endDate) && raw.endDate >= startDate ? raw.endDate : "";
  if (applied && (!symbol || market === undefined || !period ||
      (period === "Custom range" && (!startDate || (raw.endDate && !endDate))))) return null;

  return {
    symbol, market: market ?? "", period: period ?? "15m", startDate, endDate,
    quickPeriod: quickPeriod ?? (period === "Custom range" ? "15m" : period ?? "15m"),
  };
}

function readPreferences(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    return { filters: readFilters(saved?.filters) ?? DEFAULT_FILTERS, applied: readFilters(saved?.applied, true) };
  } catch {
    return { filters: DEFAULT_FILTERS, applied: null };
  }
}

function priceRequest(filters: Filters, startTime: number, endTime?: number): PriceRequest {
  const { symbol, market, period } = filters;
  const params = new URLSearchParams({ symbol, startTime: String(startTime) });
  if (endTime !== undefined) params.set("endTime", String(endTime));
  if (market) params.set("market", market);
  return { symbol, source: PRICE_SOURCES.find((source) => source.value === market)?.label ?? market, period, params };
}

function requestForFilters(filters: Filters) {
  const quick = PERIODS.find(({ label }) => label === filters.period);
  const now = Date.now();
  if (quick) return priceRequest(filters, now - quick.duration);
  return priceRequest(
    filters,
    new Date(`${filters.startDate}T00:00:00`).getTime(),
    Math.min(now, new Date(`${filters.endDate || filters.startDate}T23:59:59.999`).getTime()),
  );
}

const dateTimeFormatter = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

function getPrice(quote: CryptoResponse) {
  return quote.price ?? quote.average_price ?? 0;
}

export default function App() {
  const [initial] = useState(readPreferences);
  const [filters, setFilters] = useState(initial.filters);
  const [applied, setApplied] = useState(initial.applied);
  const pendingRestore = useRef(initial.applied);
  const [coins, setCoins] = useState<Coin[] | null>(null);
  const [catalogError, setCatalogError] = useState(false);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const { symbol, market, period, startDate, endDate, quickPeriod } = filters;
  const customRange = period === "Custom range";
  const [validation, setValidation] = useState<FieldErrors>({});
  const [request, setRequest] = useState<PriceRequest | null>(null);
  const [resultRequest, setResultRequest] = useState<PriceRequest | null>(null);
  const displayedRequest = resultRequest ?? request;
  const [loading, setLoading] = useState(false);
  const [priceError, setPriceError] = useState(false);
  const [response, setResponse] = useState<CryptoResponse[]>([]);

  const priceFetch = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ filters, applied }));
    } catch {
      // The form still works when storage is disabled.
    }
  }, [filters, applied]);

  useEffect(() => {
    const controller = new AbortController();
    async function loadCatalog() {
      try {
        const result = await fetch(`${API_BASE_URL}/crypto/coins`, { signal: controller.signal });
        if (!result.ok) throw new Error();
        const data = await result.json();
        if (!Array.isArray(data) || !data.every((coin) =>
          typeof coin?.symbol === "string" && typeof coin?.name === "string",
        )) throw new Error();
        if (!controller.signal.aborted) setCoins(data);
      } catch {
        if (!controller.signal.aborted) setCatalogError(true);
      }
    }
    void loadCatalog();
    return () => controller.abort();
  }, [catalogAttempt]);

  const fetchPrices = useCallback(async (nextRequest: PriceRequest) => {
    if (priceFetch.current) return;
    const controller = new AbortController();
    priceFetch.current = controller;
    setRequest(nextRequest);
    setLoading(true);
    setPriceError(false);

    try {
      const result = await fetch(
        `${API_BASE_URL}/crypto?${nextRequest.params.toString()}`,
        { signal: controller.signal },
      );
      if (!result.ok) throw new Error();
      const data = await result.json();
      if (!Array.isArray(data)) throw new Error();
      if (priceFetch.current === controller && !controller.signal.aborted) {
        setResponse(data);
        setResultRequest(nextRequest);
      }
    } catch {
      if (priceFetch.current === controller && !controller.signal.aborted) setPriceError(true);
    } finally {
      if (priceFetch.current === controller && !controller.signal.aborted) {
        priceFetch.current = null;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => () => {
    priceFetch.current?.abort();
    priceFetch.current = null;
  }, []);

  useEffect(() => {
    if (!coins) return;
    const contains = (candidate: string) => coins.some((coin) => coin.symbol === candidate);

    setFilters((current) => current.symbol && !contains(current.symbol)
      ? { ...current, symbol: "" }
      : current);

    const saved = pendingRestore.current;
    pendingRestore.current = null;
    if (!saved) return;
    const usable = readFilters(saved, true);
    if (!usable || !contains(usable.symbol)) {
      setApplied(null);
      return;
    }

    void fetchPrices(requestForFilters(usable));
  }, [coins, fetchPrices]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (priceFetch.current || !coins) return;

    const errors: FieldErrors = {};
    if (!symbol) errors.symbol = "Select a cryptocurrency from the list.";

    if (customRange) {
      if (!startDate) errors["start-date"] = "Choose a start date.";
      else if (!validDate(startDate)) errors["start-date"] = "Choose a start date within the last 7 days.";

      if (endDate && !validDate(endDate)) {
        errors["end-date"] = "Choose an end date within the last 7 days.";
      } else if (endDate && endDate < startDate) {
        errors["end-date"] = "End date must be on or after the start date.";
      }
    }

    setValidation(errors);
    const firstInvalid = Object.keys(errors)[0];
    if (firstInvalid) {
      document.getElementById(firstInvalid)?.focus();
      return;
    }

    setApplied(filters);
    void fetchPrices(requestForFilters(filters));
  }

  function changeDates(nextStart: string, nextEnd: string) {
    setFilters((current) => ({ ...current, startDate: nextStart, endDate: nextEnd }));
    setValidation((errors) => ({
      ...errors,
      "start-date": nextStart ? undefined : errors["start-date"],
      "end-date": !nextEnd || !nextStart || nextEnd >= nextStart ? undefined : errors["end-date"],
    }));
  }

  const { chartData, domain } = useMemo(() => {
    const data = response
      .map((quote) => ({
        timestamp: Number(quote.created_time),
        price: getPrice(quote),
      }))
      .sort((a, b) => a.timestamp - b.timestamp);
    if (!data.length) return { chartData: data, domain: ["auto", "auto"] as const };

    const min = Math.min(...data.map(({ price }) => price));
    const max = Math.max(...data.map(({ price }) => price));
    const padding = (max - min) * 0.05 || max * 0.01;
    return { chartData: data, domain: [Math.max(0, min - padding), max + padding] as const };
  }, [response]);

  return (
    <main className="dashboard">
      <header className="dashboard-header">
        <h1>Crypto prices</h1>
      </header>

      <form className="panel filters" noValidate onSubmit={handleSubmit}>
        <div className="filters-grid">
          <div className="field coin-field">
            <label htmlFor="symbol">Cryptocurrency</label>
            <CoinCombobox
              symbol={symbol}
              error={validation.symbol}
              coins={coins}
              catalogError={catalogError}
              onRetry={() => {
                setCatalogError(false);
                setCatalogAttempt((attempt) => attempt + 1);
              }}
              onSelect={(value) => {
                setFilters((current) => ({ ...current, symbol: value }));
                setValidation((errors) => ({ ...errors, symbol: undefined }));
              }}
            />
          </div>

          <div className="field source-field">
            <label id="market-label" htmlFor="market">Price source</label>
            <PriceSource value={market} onChange={(value) => setFilters((current) => ({ ...current, market: value }))} />
          </div>

          <div className="field range-field">
            <span id="range-label" className="field-label">Date range</span>
            <div className="range-controls" role="group" aria-labelledby="range-label">
              <button
                type="button"
                className="period-button custom-range-button"
                aria-pressed={customRange}
                aria-label={customRange ? "Custom range: back to quick periods" : "Custom range"}
                onClick={() => {
                  setFilters((current) => ({ ...current, period: customRange ? quickPeriod : "Custom range" }));
                  setValidation((errors) => ({ symbol: errors.symbol }));
                }}
              >
                <span>Custom range</span>
                {customRange && <span aria-hidden="true">×</span>}
              </button>
              {customRange ? (
                <DateRangePicker
                  start={startDate}
                  end={endDate}
                  errors={validation}
                  onChange={changeDates}
                />
              ) : (
                <div className="periods">
                  {PERIODS.map(({ label }) => (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={period === label}
                      className="period-button"
                      onClick={() => {
                        setFilters((current) => ({ ...current, period: label, quickPeriod: label }));
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <button type="submit" className="primary-button submit-button" disabled={loading || !coins}>
            View chart
          </button>
        </div>
      </form>

      <section className="panel results" aria-labelledby="results-title" aria-busy={loading}>
        <header className="results-header">
          <div>
            <h2 id="results-title">{displayedRequest ? `${displayedRequest.symbol} price history` : "Price history"}</h2>
            <p>{displayedRequest ? `${displayedRequest.source} · ${displayedRequest.period} · USD` : "USD"}</p>
          </div>
        </header>

        <div className="results-content">
          <div className="chart-stage">
            {resultRequest && chartData.length > 0 ? (
              <PriceChart
                data={chartData}
                domain={domain}
                showDates={resultRequest.period === "Custom range"}
                formatPrice={formatPrice}
                formatDate={dateTimeFormatter.format}
              />
            ) : !loading && !priceError ? (
              <p className="result-state">
                {resultRequest
                  ? `No prices for ${resultRequest.symbol} in this range.`
                  : "Select a cryptocurrency and choose View chart."}
              </p>
            ) : null}
            {loading && (
              <div className="chart-loading" aria-hidden="true">
                <span className="chart-spinner" />
              </div>
            )}
            {priceError && (
              <div className="chart-error">
                <div className="result-state">
                  <p role="alert">Could not load prices. Try again.</p>
                  <button type="button" className="secondary-button" onClick={() => request && void fetchPrices(request)}>Retry</button>
                </div>
              </div>
            )}
          </div>

          {resultRequest && chartData.length > 0 && (
            <div className="price-records">
              <div className="price-records-header">
                <h3 id="price-records-title">Price records</h3>
                <span>{response.length.toLocaleString("en-US")}</span>
              </div>
              <div className="table-scroll" tabIndex={0} role="region" aria-labelledby="price-records-title">
                <table className="result-table" aria-label="Price history">
                  <thead>
                    <tr>
                      <th scope="col" className="numeric">Price (USD)</th>
                      <th scope="col">Recorded at</th>
                    </tr>
                  </thead>
                  <tbody>
                    {response.map((item, index) => (
                      <tr key={`${item.created_time}-${index}`}>
                        <td className="numeric">{formatPrice(getPrice(item))}</td>
                        <td className="recorded-at">{dateTimeFormatter.format(Number(item.created_time))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </section>
      <span className="visually-hidden" role="status">
        {loading ? "Loading prices" : resultRequest && !priceError
          ? response.length > 0 ? `${response.length} price records loaded` : "No prices in this range"
          : ""}
      </span>
    </main>
  );
}
