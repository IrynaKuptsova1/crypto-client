import { useState } from "react";
import type { KeyboardEvent } from "react";

export const PRICE_SOURCES = [
  { label: "Average price", value: "" },
  { label: "Coinbase", value: "CoinBase" },
  { label: "CoinMarketCap", value: "CoinMarketCap" },
  { label: "KuCoin", value: "Kucoin" },
  { label: "CoinStats", value: "CoinStats" },
] as const;

export default function PriceSource({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [active, setActive] = useState<number | null>(null);
  const selected = Math.max(0, PRICE_SOURCES.findIndex((source) => source.value === value));
  const open = active !== null;

  function select(index: number) {
    const source = PRICE_SOURCES[index];
    if (source) onChange(source.value);
    setActive(null);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const last = PRICE_SOURCES.length - 1;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        event.preventDefault();
        setActive(active === null ? selected : Math.max(0, Math.min(last, active + (event.key === "ArrowDown" ? 1 : -1))));
        break;
      case "Home":
      case "End":
        if (!open) return;
        event.preventDefault();
        setActive(event.key === "Home" ? 0 : last);
        break;
      case "Enter":
      case " ":
        if (active === null) return;
        event.preventDefault();
        select(active);
        break;
      case "Escape":
        if (!open) return;
        event.preventDefault();
        setActive(null);
        break;
    }
  }

  return (
    <div className="dropdown">
      <button
        type="button"
        id="market"
        className="control dropdown-control source-trigger"
        role="combobox"
        aria-labelledby="market-label"
        aria-expanded={open}
        aria-controls="source-options"
        aria-activedescendant={open ? `source-option-${active}` : undefined}
        onClick={() => setActive(open ? null : selected)}
        onBlur={() => setActive(null)}
        onKeyDown={handleKeyDown}
      >
        {PRICE_SOURCES[selected]?.label}
      </button>
      <span className="dropdown-caret" aria-hidden="true" />
      <ul className="dropdown-popup" id="source-options" role="listbox" aria-labelledby="market-label" hidden={!open}>
        {PRICE_SOURCES.map((source, index) => (
          <li
            id={`source-option-${index}`}
            key={source.value}
            role="option"
            aria-selected={index === selected}
            data-active={index === active}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => select(index)}
          >
            {source.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
