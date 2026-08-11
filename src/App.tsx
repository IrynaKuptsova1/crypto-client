import { useState, useMemo } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import "./App.css";

type CryptoResponse = {
  symbol?: string;
  market?: string;
  price?: number;
  average_price?: number;
  created_time: number | string;
};

const PERIODS = [
  { label: "Last 15 minutes", value: 15 * 60 * 1000 },
  { label: "Last 1 hour", value: 60 * 60 * 1000 },
  { label: "Last 4 hours", value: 4 * 60 * 60 * 1000 },
  { label: "Last 24 hours", value: 24 * 60 * 60 * 1000 },
];

const MARKETS = [
  { label: "Average price", value: "" },
  { label: "CoinBase", value: "CoinBase" },
  { label: "CoinMarketCap", value: "CoinMarketCap" },
  { label: "Kucoin", value: "Kucoin" },
  { label: "CoinStats", value: "CoinStatsPrices" }
];

const priceFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
});

const formatPrice = (val: number) => priceFormatter.format(val);

export default function App() {
  const [symbol, setSymbol] = useState("");
  const [searchedSymbol, setSearchedSymbol] = useState("");
  const [searchedMarket, setSearchedMarket] = useState("");
  const [market, setMarket] = useState("");
  const [timeMode, setTimeMode] = useState<"period" | "date">("period");
  const [period, setPeriod] = useState<number>(15 * 60 * 1000);
  const [dateTime, setDateTime] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [response, setResponse] = useState<CryptoResponse[]>([]);

  const handleFetchPrices = async () => {
    if (!symbol.trim()) {
      setError("Please enter a cryptocurrency symbol (e.g. BTC)");
      return;
    }

    const cleanSymbol = symbol.trim().toUpperCase();
    setSearchedSymbol(cleanSymbol);
    setSearchedMarket(market);
    setLoading(true);
    setError("");

    try {
      let startTime: number;
      let endTime: number | undefined;

      if (timeMode === "period") {
        startTime = Date.now() - period;
      } else {
        if (!dateTime) {
          throw new Error("Please select a valid date");
        }

        const selectedDate = new Date(dateTime);

        if (Number.isNaN(selectedDate.getTime())) {
          throw new Error("Please select a valid date");
        }

        startTime = new Date(
          selectedDate.getFullYear(),
          selectedDate.getMonth(),
          selectedDate.getDate(),
          0,
          0,
          0,
          0,
        ).getTime();

        endTime = new Date(
          selectedDate.getFullYear(),
          selectedDate.getMonth(),
          selectedDate.getDate(),
          23,
          59,
          59,
          999,
        ).getTime();
      }

      if (timeMode === "date" && !dateTime) {
        throw new Error("Please select a valid date and time");
      }

      const params = new URLSearchParams({
        symbol: cleanSymbol,
        startTime: startTime.toString(),
      });

      if (endTime !== undefined) {
        params.set("endTime", endTime.toString());
      }

      if (market !== "") {
        params.set("market", market);
      }

      if (market !== "") {
        params.set("market", market);
      }

      const res = await fetch(
        `${import.meta.env.VITE_API_BASE_URL}/crypto?${params.toString()}`,
      );
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to fetch crypto data");
      }

      setResponse(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "An unknown error occurred",
      );
      setResponse([]);
    } finally {
      setLoading(false);
    }
  };

  const { chartData, minPrice, maxPrice } = useMemo(() => {
    if (!response.length) {
      return { chartData: [], minPrice: "auto", maxPrice: "auto" };
    }

    const sorted = [...response].sort(
      (a, b) => Number(a.created_time) - Number(b.created_time),
    );

    let min = Infinity;
    let max = -Infinity;

    const data = sorted.map((item) => {
      const price = item.price ?? item.average_price ?? 0;
      const time = Number(item.created_time);
      const dateObj = new Date(time);

      if (price < min) min = price;
      if (price > max) max = price;

      return {
        timestamp: time,
        price,
        timeLabel: dateObj.toLocaleTimeString("ru-RU", {
          hour: "2-digit",
          minute: "2-digit",
        }),
        fullDate: dateObj.toLocaleString("ru-RU"),
      };
    });

    const padding = (max - min) * 0.05 || max * 0.01;

    return {
      chartData: data,
      minPrice: Math.max(0, min - padding),
      maxPrice: max + padding,
    };
  }, [response]);

  return (
    <div className="app">
      <header>
        <h1>Crypto Prices</h1>
        <p className="subtitle">
          Real-time market analytics & price aggregator
        </p>
      </header>

      <div className="error-slot">
        {error && <div className="error-banner">{error}</div>}
      </div>

      <div className="crypto-card">
        <div className="crypto-form">
          <div className="form-grid">
            <div className="field">
              <label htmlFor="symbol">Cryptocurrency</label>
              <input
                id="symbol"
                className="input-control"
                placeholder="e.g. BTC, ETH"
                value={symbol}
                onChange={(e) => {
                  setSymbol(e.target.value);
                  if (error) setError("");
                }}
              />
            </div>

            <div className="field">
              <label htmlFor="market">Market / Exchange</label>
              <select
                id="market"
                className="select-control"
                value={market}
                onChange={(e) => setMarket(e.target.value)}
              >
                {MARKETS.map((m) => (
                  <option key={m.label} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field full-width">
              <label>Time Mode</label>
              <div className="segmented-control">
                <button
                  type="button"
                  className={`segment-btn ${timeMode === "period" ? "active" : ""}`}
                  onClick={() => setTimeMode("period")}
                >
                  Quick Period
                </button>
                <button
                  type="button"
                  className={`segment-btn ${timeMode === "date" ? "active" : ""}`}
                  onClick={() => setTimeMode("date")}
                >
                  Calendar Selection
                </button>
              </div>
            </div>

            {timeMode === "period" ? (
              <div className="field full-width">
                <label htmlFor="period">Timeframe</label>
                <select
                  id="period"
                  className="select-control"
                  value={period}
                  onChange={(e) => setPeriod(Number(e.target.value))}
                >
                  {PERIODS.map((p) => (
                    <option key={p.label} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="field full-width">
                <label htmlFor="datetime">Start Date & Time</label>
                <input
                  id="datetime"
                  type="datetime-local"
                  className="input-control"
                  value={dateTime}
                  onChange={(e) => {
                    setDateTime(e.target.value);
                    if (error) setError("");
                  }}
                />
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={handleFetchPrices}
            disabled={loading}
          >
            {loading ? <span className="spinner" /> : "Fetch Prices"}
          </button>
        </div>
      </div>

      {response.length > 0 && (
        <div className="results-container">
          <div className="chart-card">
            <div className="chart-header">
              <div className="chart-title">
                <span className="chart-symbol">{searchedSymbol}</span>
                <span className="chart-market">
                  {searchedMarket ? searchedMarket : "Average Price"}
                </span>
              </div>
              <div className="chart-period-badge">
                {timeMode === "period"
                  ? PERIODS.find((p) => p.value === period)?.label
                  : "Custom Range"}
              </div>
            </div>

            <div className="chart-wrapper">
              <ResponsiveContainer width="100%" height={320}>
                <AreaChart
                  data={chartData}
                  margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="colorPrice" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#a855f7" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#a855f7" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#27272a"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="timeLabel"
                    stroke="#71717a"
                    fontSize={12}
                    tickLine={false}
                    axisLine={{ stroke: "#27272a" }}
                  />
                  <YAxis
                    stroke="#71717a"
                    fontSize={12}
                    domain={[minPrice, maxPrice]}
                    tickFormatter={(val) => `$${val.toFixed(2)}`}
                    tickLine={false}
                    axisLine={false}
                    orientation="right"
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const data = payload[0]?.payload;
                        if (!data) return null;
                        return (
                          <div className="custom-tooltip">
                            <p className="tooltip-time">{data.fullDate}</p>
                            <p className="tooltip-price">
                              {formatPrice(data.price)}
                            </p>
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="price"
                    stroke="#a855f7"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#colorPrice)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <table className="result-table">
            <thead>
              <tr>
                <th style={{ width: "20%" }}>Symbol</th>
                <th style={{ width: "25%" }}>Market</th>
                <th style={{ width: "25%" }}>Price</th>
                <th style={{ width: "30%" }}>Created At</th>
              </tr>
            </thead>
            <tbody>
              {response.map((item, index) => {
                const currentPrice = item.price ?? item.average_price ?? 0;
                const displaySymbol = item.symbol || searchedSymbol;

                return (
                  <tr key={`${displaySymbol}-${item.market || "avg"}-${index}`}>
                    <td className="symbol-cell">{displaySymbol}</td>
                    <td>
                      <span className="market-badge">
                        {item.market || "AVERAGE"}
                      </span>
                    </td>
                    <td className="price-cell">{formatPrice(currentPrice)}</td>
                    <td className="time-cell">
                      {new Date(Number(item.created_time)).toLocaleString(
                        "ru-RU",
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
