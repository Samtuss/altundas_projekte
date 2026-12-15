import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { useTargets } from '../lib/hooks';
import { addDays, dateRange, shortDate, todayISO } from '../lib/dates';
import { dailyTotals, loggingStreak, rolling, weightSeries, weightSlopePerWeek } from '../lib/stats';
import { KCAL_PER_KG } from '../lib/targets';
import { fmtN } from '../lib/nutrients';
import { C, Legend, LineChart, type Series } from '../components/LineChart';
import { Segmented } from '../components/ui';

type Range = '7' | '30' | '90' | 'all';

export function Stats() {
  const [range, setRange] = useState<Range>('30');
  const { profile, math } = useTargets();
  const t = math.final;
  const entries = useLiveQuery(() => db.entries.toArray(), []);
  const weights = useLiveQuery(() => db.weights.orderBy('date').toArray(), []);

  const data = useMemo(() => {
    if (!entries || !weights) return null;
    const today = todayISO();
    let from: string;
    if (range === 'all') {
      const first = [...entries.map((e) => e.date), ...weights.map((w) => w.date)].sort()[0] ?? addDays(today, -6);
      from = first < addDays(today, -6) ? first : addDays(today, -6);
    } else {
      from = addDays(today, -(Number(range) - 1));
    }
    // Extra 6 days before the range so the 7-day averages are correct from day one.
    const padFrom = addDays(from, -6);
    const allDays = dateRange(padFrom, today);
    const totals = dailyTotals(entries, padFrom, today);
    const idx = 6;
    const val = (f: (n: (typeof totals)[number]['n']) => number) => totals.map((d) => (d.logged ? f(d.n) : null));

    const kcal = val((n) => n.calories);
    const protein = val((n) => n.protein_g);
    const wAll = weightSeries(weights, allDays);
    // carry forward the latest known weight for g/kg
    let lastW: number | null = weights.filter((w) => w.date < padFrom).at(-1)?.kg ?? null;
    const wCarry = wAll.map((w) => (w !== null ? (lastW = w) : lastW ?? profile.weightKg));

    const cut = <T,>(a: T[]) => a.slice(idx);
    const days = cut(allDays);
    // Today is still in progress, so it is left out of the averages / adherence.
    const logged = cut(totals).filter((d) => d.logged && d.date !== today);
    const loggedDates = new Set(entries.map((e) => e.date));

    const macroPct = (k: 'p' | 'c' | 'f') =>
      cut(totals).map((d) => {
        if (!d.logged) return null;
        const p = d.n.protein_g * 4, c = d.n.carbs_g * 4, f = d.n.fat_g * 9;
        const sum = p + c + f;
        if (!sum) return null;
        return Math.round(((k === 'p' ? p : k === 'c' ? c : f) / sum) * 1000) / 10;
      });

    const avg = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);
    const slope = weightSlopePerWeek(weights);
    const expected = profile.rateKgPerWeek ?? (math.goalAdjust * 7) / KCAL_PER_KG;

    return {
      labels: days.map(shortDate),
      n: days.length,
      kcal: cut(kcal),
      kcalAvg: cut(rolling(kcal)),
      protein: cut(protein),
      proteinPerKg: cut(protein.map((p, i) => (p !== null && wCarry[i] ? p / (wCarry[i] as number) : null))),
      sugar: cut(val((n) => n.sugar_g)),
      carbs: cut(val((n) => n.carbs_g)),
      fat: cut(val((n) => n.fat_g)),
      fiber: cut(val((n) => n.fiber_g)),
      sodium: cut(val((n) => n.sodium_mg)),
      weight: cut(wAll),
      weightAvg: cut(rolling(wAll)).map((v, i) => (cut(wAll).slice(0, i + 1).some((x) => x !== null) ? v : null)),
      pP: macroPct('p'),
      pC: macroPct('c'),
      pF: macroPct('f'),
      tiles: {
        avgKcal: avg(logged.map((d) => d.n.calories)),
        avgProtein: avg(logged.map((d) => d.n.protein_g)),
        adherence: logged.length ? logged.filter((d) => d.n.protein_g >= t.protein_g * 0.95).length / logged.length : 0,
        loggedDays: logged.length,
        streak: loggingStreak(loggedDates),
        slope,
        expected,
      },
    };
  }, [entries, weights, range, profile, math, t.protein_g]);

  const flat = (v: number) => (data ? Array(data.n).fill(v) : []);

  return (
    <div className="page">
      <div className="page-head">
        <h1>Statistics</h1>
        <Segmented<Range>
          label="Time range"
          value={range}
          onChange={setRange}
          options={[
            { value: '7', label: '7d' },
            { value: '30', label: '30d' },
            { value: '90', label: '90d' },
            { value: 'all', label: 'All' },
          ]}
        />
      </div>

      {!data ? null : (
        <>
          <div className="tiles">
            <Tile k="Average calories" v={fmtN(data.tiles.avgKcal)} unit="kcal" s={`target ${fmtN(t.calories)} kcal`} warn={data.tiles.avgKcal > t.calories * 1.1} />
            <Tile k="Average protein" v={fmtN(data.tiles.avgProtein)} unit="g" s={`target ${fmtN(t.protein_g)} g`} />
            <Tile k="Protein target hit" v={String(Math.round(data.tiles.adherence * 100))} unit="%" s={`of ${data.tiles.loggedDays} full days, at 95% or more`} />
            <Tile k="Logging streak" v={String(data.tiles.streak)} unit={data.tiles.streak === 1 ? 'day' : 'days'} s="in a row" />
            <Tile
              k="Weight change per week"
              v={data.tiles.slope === null ? '–' : `${data.tiles.slope > 0 ? '+' : ''}${fmtN(data.tiles.slope, 2)}`}
              unit={data.tiles.slope === null ? undefined : 'kg'}
              s={
                data.tiles.slope === null
                  ? 'needs 3 weigh-ins over a week'
                  : `goal ${data.tiles.expected > 0 ? '+' : ''}${fmtN(data.tiles.expected, 2)} kg, last 4 weeks`
              }
            />
          </div>

          <div className="charts">
            <ChartCard
              main
              title="Calories"
              sub="per day · 7-day average · target"
              series={[
                { label: 'Daily', data: data.kcal, color: C.grey, points: true, width: 0, dot: true },
                { label: '7-day average', data: data.kcalAvg, color: C.blue, width: 2.5 },
                { label: 'Target', data: flat(t.calories), color: C.hi, dashed: true, width: 1 },
              ]}
              labels={data.labels}
              unit="kcal"
            />
            <ChartCard
              title="Protein"
              sub="per day vs target"
              series={[
                { label: 'Protein', data: data.protein, color: C.blue, points: true },
                { label: 'Target', data: flat(t.protein_g), color: C.hi, dashed: true, width: 1 },
              ]}
              labels={data.labels}
              unit="g"
            />
            <ChartCard
              title="Protein per kg bodyweight"
              sub={`g/kg · target ${math.proteinPerKg} g/kg`}
              series={[
                { label: 'g/kg', data: data.proteinPerKg, color: C.blue, points: true },
                { label: 'Target', data: flat(math.proteinPerKg), color: C.hi, dashed: true, width: 1 },
              ]}
              labels={data.labels}
              unit="g/kg"
            />
            <ChartCard
              title="Body weight vs calories"
              sub="weigh-ins · 7-day smoothed · calorie 7-day avg (right axis)"
              series={[
                { label: 'Weigh-ins', data: data.weight, color: C.grey, points: true, width: 0, spanGaps: true, dot: true },
                { label: '7-day smoothed', data: data.weightAvg, color: C.blue, width: 2.5 },
                { label: 'Calorie average', data: data.kcalAvg, color: C.greyDark, dashed: true, width: 1.5, axis: 'y2' },
              ]}
              labels={data.labels}
              unit="kg"
              y2Unit="kcal"
            />
            <ChartCard
              title="Sugar"
              sub={`per day · limit ${fmtN(t.sugar_g)} g`}
              series={[
                { label: 'Sugar', data: data.sugar, color: C.blue, points: true },
                { label: 'Limit', data: flat(t.sugar_g), color: C.red, dashed: true, width: 1 },
              ]}
              labels={data.labels}
              unit="g"
            />
            <ChartCard
              title="Carbs and fat"
              sub="per day vs targets"
              series={[
                { label: 'Carbs', data: data.carbs, color: C.hi, points: true },
                { label: 'Fat', data: data.fat, color: C.grey, points: true },
                { label: 'Carb target', data: flat(t.carbs_g), color: C.hi, dashed: true, width: 1 },
                { label: 'Fat target', data: flat(t.fat_g), color: C.grey, dashed: true, width: 1 },
              ]}
              labels={data.labels}
              unit="g"
            />
            <ChartCard
              title="Fiber"
              sub={`per day · target ${fmtN(t.fiber_g)} g`}
              series={[
                { label: 'Fiber', data: data.fiber, color: C.blue, points: true },
                { label: 'Target', data: flat(t.fiber_g), color: C.hi, dashed: true, width: 1 },
              ]}
              labels={data.labels}
              unit="g"
            />
            <ChartCard
              title="Sodium"
              sub={`per day · limit ${fmtN(t.sodium_mg)} mg`}
              series={[
                { label: 'Sodium', data: data.sodium, color: C.blue, points: true },
                { label: 'Limit', data: flat(t.sodium_mg), color: C.red, dashed: true, width: 1 },
              ]}
              labels={data.labels}
              unit="mg"
            />
            <ChartCard
              title="Macro split"
              sub="% of calories from protein / carbs / fat"
              series={[
                { label: 'Protein', data: data.pP, color: C.blue, fill: 'origin', stack: 'm', width: 1.5, spanGaps: false },
                { label: 'Carbs', data: data.pC, color: C.grey, fill: '-1', stack: 'm', width: 1.5, spanGaps: false },
                { label: 'Fat', data: data.pF, color: C.greyDark, fill: '-1', stack: 'm', width: 1.5, spanGaps: false },
              ]}
              labels={data.labels}
              unit="%"
              stacked
              yMin={0}
              yMax={100}
            />
          </div>
        </>
      )}
    </div>
  );
}

function Tile({ k, v, unit, s, warn }: { k: string; v: string; unit?: string; s: string; warn?: boolean }) {
  return (
    <div className="tile">
      <span className="k">{k}</span>
      <span className={`v ${warn ? 'red' : ''}`}>
        {v}
        {unit && <small>{unit}</small>}
      </span>
      <span className="s">{s}</span>
    </div>
  );
}

function ChartCard({
  main,
  title,
  sub,
  series,
  labels,
  unit,
  y2Unit,
  stacked,
  yMin,
  yMax,
}: {
  main?: boolean;
  title: string;
  sub: string;
  series: Series[];
  labels: string[];
  unit: string;
  y2Unit?: string;
  stacked?: boolean;
  yMin?: number;
  yMax?: number;
}) {
  const hasData = series.some((s) => !s.dashed && s.data.some((v) => v !== null && v !== 0));
  return (
    <div className={`card ${main ? 'chart-main' : ''}`}>
      <div className="card-title">
        <h2>{title}</h2>
        <span className="chart-sub">{sub}</span>
      </div>
      {hasData ? (
        <>
          <LineChart
            labels={labels}
            series={series}
            yUnit={unit}
            y2Unit={y2Unit}
            stacked={stacked}
            yMin={yMin}
            yMax={yMax}
            summary={describe(title, series, labels, unit)}
          />
          <Legend items={series.map((s) => ({ label: s.label, color: s.color, dashed: s.dashed, dot: s.dot }))} />
        </>
      ) : (
        <p className="empty" style={{ height: main ? 320 : 200, display: 'grid', placeItems: 'center' }}>No data in this range yet</p>
      )}
    </div>
  );
}

/** Text alternative for a chart: range, and average / latest of each solid series. */
function describe(title: string, series: Series[], labels: string[], unit: string): string {
  const parts = series
    .filter((s) => !s.dashed)
    .map((s) => {
      const vals = s.data.filter((v): v is number => v !== null);
      if (!vals.length) return `${s.label}: no data`;
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      return `${s.label}: average ${fmtN(avg, 1)} ${unit}, latest ${fmtN(vals[vals.length - 1], 1)} ${unit}`;
    });
  const target = series.find((s) => s.dashed);
  const t = target?.data.find((v) => v !== null);
  return `${title} chart, ${labels[0]} to ${labels[labels.length - 1]}. ${parts.join('. ')}${t != null ? `. ${target!.label} ${fmtN(t, 1)} ${unit}` : ''}`;
}
