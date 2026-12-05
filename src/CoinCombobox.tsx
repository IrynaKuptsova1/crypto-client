import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

export type Coin = { symbol: string; name: string };

export default function CoinCombobox({
  symbol,
  onSelect,
  error,
  coins,
  catalogError,
  onRetry,
}: {
  symbol: string;
  onSelect: (symbol: string) => void;
  error?: string;
  coins: Coin[] | null;
  catalogError: boolean;
  onRetry: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const activeOption = useRef<HTMLLIElement>(null);

  useEffect(() => {
    activeOption.current?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const filter = query.trim().toLowerCase();
  const matches = (coins ?? []).filter(
    ({ symbol, name }) =>
      symbol.toLowerCase().includes(filter) || name.toLowerCase().includes(filter),
  );
  const activeCoin = matches[activeIndex];

  function openList() {
    if (open) return;
    setQuery("");
    setActiveIndex(-1);
    setOpen(true);
  }

  function closeList() {
    setOpen(false);
    setQuery("");
    setActiveIndex(-1);
  }

  function selectCoin(coin: Coin) {
    onSelect(coin.symbol);
    closeList();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openList();
      if (!matches.length) return;
      const last = matches.length - 1;
      if (event.key === "ArrowDown") {
        setActiveIndex(Math.min(activeIndex + 1, last));
      } else {
        setActiveIndex(activeIndex < 0 ? last : Math.max(activeIndex - 1, 0));
      }
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      const choice = activeCoin ?? (filter ? matches[0] : undefined);
      if (choice) selectCoin(choice);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      closeList();
    }
  }

  const errorMessage = catalogError ? "Could not load the cryptocurrency catalog." : error;
  const status = coins === null && !catalogError
    ? "Loading cryptocurrencies…"
    : coins && matches.length === 0
      ? "No cryptocurrencies found."
      : "";

  return (
    <div>
      <div className="dropdown">
        <input
          id="symbol"
          ref={inputRef}
          className="control dropdown-control"
          role="combobox"
          aria-autocomplete="list"
          aria-invalid={Boolean(errorMessage)}
          aria-describedby={errorMessage ? "symbol-error" : undefined}
          aria-busy={coins === null && !catalogError}
          readOnly={catalogError}
          aria-expanded={open && !catalogError}
          aria-controls="coin-options"
          aria-activedescendant={open && activeCoin ? `coin-option-${activeIndex}` : undefined}
          autoComplete="off"
          placeholder="Search by symbol or name"
          value={open ? query : symbol}
          onFocus={openList}
          onClick={openList}
          onBlur={closeList}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(-1);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
        />
        <span className="dropdown-caret" aria-hidden="true" />
        <div className="dropdown-popup" hidden={!open || catalogError}>
          <ul id="coin-options" role="listbox" aria-label="Cryptocurrencies">
            {open && matches.map((coin, index) => (
              <li
                id={`coin-option-${index}`}
                key={coin.symbol}
                role="option"
                aria-selected={coin.symbol === symbol}
                data-active={index === activeIndex}
                ref={index === activeIndex ? activeOption : undefined}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => selectCoin(coin)}
              >
                <strong>{coin.symbol}</strong>
                <span>{coin.name}</span>
              </li>
            ))}
          </ul>
          <div className="dropdown-status" role="status">{status}</div>
        </div>
      </div>
      {errorMessage && (
        <p id="symbol-error" className="field-error" role="alert">{errorMessage}</p>
      )}
      {catalogError && (
        <button
          type="button"
          className="text-button"
          onClick={() => {
            inputRef.current?.focus();
            onRetry();
          }}
        >
          Retry catalog
        </button>
      )}
    </div>
  );
}
