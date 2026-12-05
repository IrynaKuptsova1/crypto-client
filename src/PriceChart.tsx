import { useCallback, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, XAxis, YAxis } from "recharts";

type Point = { timestamp: number; price: number };
const MAX_CONNECTED_GAP = 30 * 60 * 1000;

type TooltipPoint = { point: Point; x: number; y: number; leftSide: boolean };

const axisPrice = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumSignificantDigits: 5,
});
const axisTime = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit" });
const axisDate = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
});

export default function PriceChart({
  data,
  domain,
  showDates,
  formatPrice,
  formatDate,
}: {
  data: Point[];
  domain: readonly [number, number] | readonly ["auto", "auto"];
  showDates: boolean;
  formatPrice: (price: number) => string;
  formatDate: (timestamp: number) => string;
}) {
  const wrapper = useRef<HTMLDivElement>(null);
  const [tooltip, setTooltip] = useState<TooltipPoint | null>(null);

  const showPoint = useCallback((element: SVGCircleElement, point: Point) => {
    const bounds = wrapper.current?.getBoundingClientRect();
    if (!bounds) return;
    const target = element.getBoundingClientRect();
    const x = target.left + target.width / 2 - bounds.left;
    const y = target.top + target.height / 2 - bounds.top;
    setTooltip((current) => current?.point === point && current.x === x && current.y === y
      ? current
      : { point, x, y, leftSide: x > bounds.width / 2 });
  }, []);

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const { clientX, clientY, currentTarget } = event;
    let closest: { element: SVGCircleElement; point: Point; distance: number } | undefined;

    for (const element of document.elementsFromPoint(clientX, clientY)) {
      if (!(element instanceof SVGCircleElement) || !currentTarget.contains(element)) continue;
      const index = element.dataset.hitIndex;
      const point = index === undefined ? undefined : data[Number(index)];
      if (!point) continue;

      const rect = element.getBoundingClientRect();
      const dx = rect.left + rect.width / 2 - clientX;
      const dy = rect.top + rect.height / 2 - clientY;
      const distance = dx * dx + dy * dy;
      if (!closest || distance < closest.distance) closest = { element, point, distance };
    }

    if (closest) showPoint(closest.element, closest.point);
    else setTooltip(null);
  }

  // Keep the SVG point targets mounted when the tooltip updates.
  const chart = useMemo(() => {
    const series = data.flatMap((point, index) => {
      const previous = data[index - 1];
      const entry = { ...point, pointIndex: index };
      if (!previous || point.timestamp - previous.timestamp < MAX_CONNECTED_GAP) return [entry];

      return [
        { timestamp: (previous.timestamp + point.timestamp) / 2, price: null, pointIndex: null },
        entry,
      ];
    });
    const first = data[0]?.timestamp ?? 0;
    const last = data.at(-1)?.timestamp ?? first;
    const lonePointPadding = first === last ? 7.5 * 60 * 1000 : 0;
    const tickCount = Math.min(data.length, 5);
    const ticks = [...new Set(Array.from({ length: tickCount }, (_, index) =>
      data[Math.round(index * (data.length - 1) / Math.max(1, tickCount - 1))]?.timestamp ?? first,
    ))];

    function moveFocus(event: KeyboardEvent<SVGCircleElement>, index: number) {
      const offsets: Record<string, number> = {
        ArrowLeft: index - 1,
        ArrowRight: index + 1,
        Home: 0,
        End: data.length - 1,
      };
      const next = offsets[event.key];
      if (next === undefined) return;
      event.preventDefault();
      wrapper.current?.querySelector<SVGCircleElement>(
        `[data-point-index="${Math.max(0, Math.min(next, data.length - 1))}"]`,
      )?.focus();
    }

    return (
      <ResponsiveContainer width="100%" height="100%" onResize={() => setTooltip(null)}>
        <AreaChart data={series} accessibilityLayer={false} margin={{ top: 12, right: 8, bottom: 8, left: 8 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis
            dataKey="timestamp"
            type="number"
            scale="time"
            domain={[first - lonePointPadding, last + lonePointPadding]}
            ticks={ticks}
            interval="preserveStartEnd"
            tickFormatter={(value) => (showDates ? axisDate : axisTime).format(value)}
            minTickGap={12}
            tick={{ fill: "var(--muted)", fontSize: "0.8rem" }}
            tickLine={false}
            axisLine={{ stroke: "var(--line)" }}
          />
          <YAxis
            width="auto"
            domain={domain}
            tickFormatter={(value) => axisPrice.format(value)}
            tick={{ fill: "var(--muted)", fontSize: "0.8rem" }}
            tickLine={false}
            axisLine={false}
            orientation="right"
          />
          <Area
            type="linear"
            connectNulls={false}
            dataKey="price"
            activeDot={false}
            dot={({ cx, cy, index, points }: {
              cx?: number;
              cy?: number;
              index?: number;
              points?: readonly { x?: number | null }[];
            }) => {
              if (index === undefined || cx === undefined || cy === undefined) return null;
              const pointIndex = series[index]?.pointIndex;
              const point = pointIndex == null ? undefined : data[pointIndex];
              if (!point || pointIndex == null) return null;
              const neighbors = [points?.[index - 1]?.x, points?.[index + 1]?.x];
              const spacing = Math.min(...neighbors.map((x) =>
                typeof x === "number" ? Math.abs(cx - x) : Infinity,
              ));
              const radius = Math.max(1.25, Math.min(9, spacing * 0.35));

              return (
                <g>
                  <circle cx={cx} cy={cy} r={20} fill="transparent" pointerEvents="fill" data-hit-index={pointIndex} aria-hidden="true" />
                  <circle
                    className="price-point-target"
                    data-point-index={pointIndex}
                    cx={cx}
                    cy={cy}
                    r={radius}
                    style={{ r: `min(${radius}px, 0.3rem)` }}
                    fill="var(--accent)"
                    tabIndex={pointIndex === 0 ? 0 : -1}
                    role="img"
                    aria-label={`${formatDate(point.timestamp)}, ${formatPrice(point.price)}`}
                    onFocus={(event) => showPoint(event.currentTarget, point)}
                    onBlur={() => setTooltip(null)}
                    onKeyDown={(event) => moveFocus(event, pointIndex)}
                  />
                </g>
              );
            }}
            stroke="var(--accent)"
            strokeWidth={2}
            fill="var(--accent)"
            fillOpacity={0.08}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    );
  }, [data, domain, showDates, formatPrice, formatDate, showPoint]);

  return (
    <div className="chart-wrapper" ref={wrapper} onPointerMove={handlePointerMove} onPointerLeave={() => setTooltip(null)}>
      {chart}
      {tooltip && (
        <div
          className="chart-tooltip chart-point-tooltip"
          style={{
            left: `clamp(8px, calc(${tooltip.x}px ${tooltip.leftSide ? "- var(--tooltip-width) - 12px" : "+ 12px"}), calc(100% - var(--tooltip-width) - 8px))`,
            top: `clamp(2.25rem, ${tooltip.y}px, calc(100% - 2.25rem))`,
          }}
          aria-hidden="true"
        >
          <p>{formatDate(tooltip.point.timestamp)}</p>
          <strong>{formatPrice(tooltip.point.price)}</strong>
        </div>
      )}
    </div>
  );
}
