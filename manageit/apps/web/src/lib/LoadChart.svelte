<!--
  Lernlast pro Tag – der "Moment" der Startseite.
  Karopapier wie im Schulheft, Balken in Grau, heute in Textmarker-Gelb.
  Was über dem Tageslimit liegt, wird rot (das ist die Warnung).
-->
<script lang="ts">
  import { fmtWeekday, hours, todayIso } from './format';
  import type { DayLoad } from './types';

  let { load, maxPerDay }: { load: DayLoad[]; maxPerDay: number } = $props();

  // Skala: mindestens bis 1,5 × Tageslimit, damit die Limit-Linie immer sichtbar ist
  const scale = $derived(Math.max(maxPerDay * 1.5, ...load.map((d) => d.hours)));
  const pct = (h: number) => (h / scale) * 100;
  const today = todayIso();
  const total = $derived(load.reduce((s, d) => s + d.hours, 0));
  const overDays = $derived(load.filter((d) => d.overloaded).length);
  const fmt = (n: number) => n.toLocaleString('de-AT', { maximumFractionDigits: 1 });
</script>

<div class="head">
  <div>
    <span class="figure num">{fmt(total)} h</span>
    <span class="small secondary">Lernzeit in den nächsten {load.length} Tagen</span>
  </div>
  {#if overDays}<span class="status neg">{overDays} {overDays === 1 ? 'Tag' : 'Tage'} über {hours(maxPerDay)}</span>{/if}
</div>

<div class="plot graph-paper" role="img" aria-label="Lernlast der nächsten Tage">
  <div class="limit" style="bottom: {pct(maxPerDay)}%"><span class="num">{fmt(maxPerDay)} h</span></div>
  {#each load as d (d.date)}
    {@const base = Math.min(d.hours, maxPerDay)}
    <div class="col" title={d.items.map((i) => `${i.title}: ${hours(i.hours)}`).join('\n') || 'nichts geplant'}>
      <span class="val num" style="bottom: calc({pct(d.hours)}% + 4px)">{d.hours ? fmt(d.hours) : ''}</span>
      <div class="bar" class:today={d.date === today} style="height: {pct(base)}%"></div>
      {#if d.hours > maxPerDay}
        <div class="over" style="bottom: {pct(maxPerDay)}%; height: {pct(d.hours - maxPerDay)}%"></div>
      {/if}
    </div>
  {/each}
</div>
<div class="labels">
  {#each load as d (d.date)}
    <span class="num" class:today={d.date === today}><span class:marker={d.date === today}>{fmtWeekday(d.date)}</span></span>
  {/each}
</div>

<style>
  .head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 20px;
  }
  .head > div {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .figure {
    font-size: 28px;
    line-height: 1;
    font-weight: 500;
    color: var(--text);
  }
  .plot {
    position: relative;
    display: flex;
    gap: 8px;
    height: 132px;
    padding-top: 20px;
    border-bottom: 1px solid var(--line-strong);
  }
  .limit {
    position: absolute;
    left: 0;
    right: 0;
    border-top: 1px dashed var(--muted);
    opacity: 0.7;
    pointer-events: none;
  }
  .limit span {
    position: absolute;
    right: 0;
    bottom: 2px;
    font-size: 11px;
    color: var(--muted);
    background: var(--surface);
    padding-left: 4px;
  }
  .col {
    position: relative;
    flex: 1;
    display: flex;
    align-items: flex-end;
  }
  .bar {
    width: 100%;
    min-height: 2px;
    border-radius: 4px 4px 0 0;
    background: color-mix(in srgb, var(--text) 22%, transparent);
  }
  .bar.today {
    background: var(--accent);
  }
  .over {
    position: absolute;
    left: 0;
    right: 0;
    border-radius: 4px 4px 0 0;
    background: var(--neg);
    opacity: 0.85;
  }
  .val {
    position: absolute;
    left: 0;
    right: 0;
    text-align: center;
    font-size: 11px;
    color: var(--text-2);
  }
  .labels {
    display: flex;
    gap: 8px;
    margin-top: 8px;
  }
  .labels > span {
    flex: 1;
    text-align: center;
    font-size: 12px;
    color: var(--muted);
  }
  .labels .today {
    color: var(--text);
  }
</style>
