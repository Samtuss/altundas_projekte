import { useEffect, useRef } from 'react';
import {
  Chart,
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Filler,
  Tooltip,
  type ChartDataset,
  type ChartOptions,
} from 'chart.js';

Chart.register(LineController, LineElement, PointElement, LinearScale, CategoryScale, Filler, Tooltip);

export const C = {
  blue: '#3a6bc9',
  blueInk: '#7397dd',
  hi: '#c9c9d0',
  grey: '#80808a',
  greyDark: '#4a4a53',
  greyDim: '#26262d',
  red: '#e5484d',
  grid: '#131317',
  text: '#80808a',
};

Chart.defaults.color = C.text;
Chart.defaults.font.family = "'Geist Mono', ui-monospace, Consolas, monospace";
Chart.defaults.font.size = 11;

export interface Series {
  label: string;
  data: (number | null)[];
  color: string;
  dashed?: boolean;
  fill?: boolean | string;
  width?: number;
  points?: boolean;
  axis?: 'y' | 'y2';
  stack?: string;
  spanGaps?: boolean;
  dot?: boolean;
}

export function LineChart({
  labels,
  series,
  yUnit = '',
  y2Unit,
  yMin,
  yMax,
  stacked,
  summary,
}: {
  labels: string[];
  series: Series[];
  yUnit?: string;
  y2Unit?: string;
  yMin?: number;
  yMax?: number;
  stacked?: boolean;
  summary?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const chart = useRef<Chart<'line'>>(null);

  useEffect(() => {
    const datasets: ChartDataset<'line'>[] = series.map((s) => ({
      label: s.label,
      data: s.data,
      borderColor: s.color,
      backgroundColor: s.fill ? (s.color.startsWith('#') ? hexA(s.color, 0.18) : s.color) : s.color,
      borderWidth: s.width ?? 2,
      borderDash: s.dashed ? [5, 4] : undefined,
      pointRadius: s.points ? (labels.length > 60 ? 1.5 : 2.5) : 0,
      pointBackgroundColor: s.color,
      pointBorderWidth: 0,
      pointHoverRadius: 4,
      tension: 0.35,
      cubicInterpolationMode: 'monotone',
      fill: s.fill ?? false,
      spanGaps: s.spanGaps ?? true,
      yAxisID: s.axis ?? 'y',
      stack: s.stack,
    }));

    const many = labels.length > 45;
    const options: ChartOptions<'line'> = {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#1c1c21',
          borderColor: 'rgba(237,237,240,0.13)',
          borderWidth: 1,
          titleColor: '#ededf0',
          bodyColor: '#a3a3ab',
          titleFont: { family: "'Geist', system-ui, sans-serif", size: 12, weight: 500 },
          bodyFont: { family: "'Geist Mono', ui-monospace, monospace", size: 11 },
          padding: 12,
          boxPadding: 4,
          boxWidth: 8,
          boxHeight: 8,
          usePointStyle: true,
          cornerRadius: 10,
          callbacks: {
            label: (ctx) => {
              const v = ctx.parsed.y;
              if (v === null || v === undefined) return '';
              const unit = (ctx.dataset.yAxisID === 'y2' ? y2Unit : yUnit) ?? '';
              return ` ${ctx.dataset.label}: ${Math.round(v * 10) / 10}${unit ? ' ' + unit : ''}`;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { color: C.greyDim },
          ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: many ? 6 : 8, padding: 8 },
        },
        y: {
          stacked: !!stacked,
          min: yMin,
          max: yMax,
          grid: { color: C.grid },
          border: { display: false },
          ticks: { maxTicksLimit: 5, padding: 8 },
        },
        ...(y2Unit !== undefined
          ? { y2: { position: 'right' as const, grid: { display: false }, border: { display: false }, ticks: { maxTicksLimit: 5 } } }
          : {}),
      },
    };

    if (chart.current) {
      chart.current.data = { labels, datasets };
      chart.current.options = options;
      chart.current.update();
    } else if (canvas.current) {
      chart.current = new Chart(canvas.current, { type: 'line', data: { labels, datasets }, options });
    }
  }, [labels, series, yUnit, y2Unit, yMin, yMax, stacked]);

  useEffect(() => () => { chart.current?.destroy(); chart.current = null; }, []);

  return (
    <div className="chart-box">
      <canvas ref={canvas} role="img" aria-label={summary} />
    </div>
  );
}

function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean; dot?: boolean }[] }) {
  return (
    <div className="legend">
      {items.map((i) => (
        <span key={i.label} style={{ color: i.color }}>
          <i className={i.dashed ? 'dash' : i.dot ? 'dot' : ''} style={{ background: i.color }} />
          <span className="muted">{i.label}</span>
        </span>
      ))}
    </div>
  );
}
