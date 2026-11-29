<!-- Balkendiagramm: geplante Lernstunden pro Tag. Rot = überladen, gestrichelte Linie = Tageslimit. -->
<script lang="ts">
  import { fmtWeekday, hours, todayIso } from './format';
  import type { DayLoad } from './types';

  let { load, maxPerDay }: { load: DayLoad[]; maxPerDay: number } = $props();

  // Skala: mindestens bis 1,5 × Tageslimit, damit die Limit-Linie immer sichtbar ist
  const scale = $derived(Math.max(maxPerDay * 1.5, ...load.map((d) => d.hours)));
  const pct = (h: number) => (h / scale) * 100;
  const today = todayIso();
</script>

<div class="plot" role="img" aria-label="Lernlast der nächsten Tage">
  <div class="limit" style="bottom: {pct(maxPerDay)}%"></div>
  {#each load as d (d.date)}
    <div class="col" title={d.items.map((i) => `${i.title}: ${hours(i.hours)}`).join('\n') || 'nichts geplant'}>
      <div class="bar" class:over={d.overloaded} class:zero={d.hours === 0} style="height: {pct(d.hours)}%">
        <span class="val">{d.hours ? d.hours.toLocaleString('de-AT') : ''}</span>
      </div>
    </div>
  {/each}
</div>
<div class="labels">
  {#each load as d (d.date)}
    <span class:today={d.date === today}>{fmtWeekday(d.date)}</span>
  {/each}
</div>
<p class="legend small muted">Lernstunden pro Tag · Linie = Limit ({hours(maxPerDay)})</p>

<style>
  /* Oben 18px Platz für die Zahlen über dem höchsten Balken */
  .plot {
    position: relative;
    display: flex;
    align-items: flex-end;
    gap: 6px;
    height: 110px;
    margin-top: 18px;
  }
  .limit {
    position: absolute;
    left: 0;
    right: 0;
    border-top: 1px dashed var(--muted);
    opacity: 0.6;
    pointer-events: none;
  }
  .col {
    flex: 1;
    height: 100%;
    display: flex;
    align-items: flex-end;
  }
  .bar {
    position: relative;
    width: 100%;
    min-height: 3px;
    border-radius: 6px 6px 2px 2px;
    background: var(--accent);
    transition: height 0.3s;
  }
  .bar.zero {
    background: var(--border);
  }
  .bar.over {
    background: var(--danger);
  }
  .val {
    position: absolute;
    bottom: 100%;
    left: 0;
    right: 0;
    text-align: center;
    font-size: 0.75rem;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    padding-bottom: 2px;
  }
  .labels {
    display: flex;
    gap: 6px;
    margin-top: 6px;
  }
  .labels span {
    flex: 1;
    text-align: center;
    font-size: 0.8rem;
    color: var(--muted);
  }
  .labels .today {
    color: var(--accent);
    font-weight: 700;
  }
  .legend {
    margin: 8px 0 0;
  }
</style>
