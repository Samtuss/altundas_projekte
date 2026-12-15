<!--
  Fehlstunden: Übersicht pro Fach (mit Limit-Warnung), Fehltag eintragen, Abwesenheits-Planer.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { api, errorText } from '$lib/api';
  import { fmtShort, relDay, todayIso } from '$lib/format';
  import Icon from '$lib/Icon.svelte';
  import Sheet from '$lib/Sheet.svelte';
  import type { Absence, AbsencePlanner, AbsenceSummary } from '$lib/types';

  let summary = $state<AbsenceSummary | null>(null);
  let absences = $state<Absence[]>([]);
  let planner = $state<AbsencePlanner | null>(null);
  let error = $state('');
  let showAllDays = $state(false);
  let showList = $state(false);

  let formOpen = $state(false);
  let dayForm = $state({ date: todayIso(), excused: false });
  let saving = $state(false);
  let formError = $state('');

  async function load() {
    error = '';
    try {
      [summary, absences, planner] = await Promise.all([api.absenceSummary(), api.absences(), api.absencePlanner(21)]);
    } catch (err) {
      error = errorText(err);
    }
  }
  onMount(load);

  async function saveDay(e: SubmitEvent) {
    e.preventDefault();
    saving = true;
    formError = '';
    try {
      await api.absenceDay(dayForm.date, dayForm.excused);
      formOpen = false;
      await load();
    } catch (err) {
      formError = errorText(err);
    } finally {
      saving = false;
    }
  }

  async function toggleExcused(a: Absence) {
    try {
      await api.updateAbsence(a.id, { excused: !a.excused });
      await load();
    } catch (err) {
      error = errorText(err);
    }
  }

  async function remove(a: Absence) {
    if (!confirm(`${a.hours} Stunde(n) ${a.subject?.name ?? ''} vom ${fmtShort(a.date)} löschen?`)) return;
    try {
      await api.deleteAbsence(a.id);
      await load();
    } catch (err) {
      error = errorText(err);
    }
  }

  const withLimit = $derived(summary?.subjects.filter((s) => s.limit != null || s.hours > 0) ?? []);
  const noLimitCount = $derived(summary?.subjects.filter((s) => s.limit == null).length ?? 0);
  const RATING_LABEL = { gut: 'gut geeignet', mittel: 'geht so', schlecht: 'ungünstig', ausgeschlossen: 'nie' } as const;
</script>

<div class="page-head">
  <h1>Fehlstunden</h1>
  <button class="btn primary" onclick={() => ((formOpen = true), (formError = ''))}><Icon name="plus" size={16} /> Fehltag</button>
</div>

{#if error}<p class="error-box">{error}</p>{/if}

{#if summary}
  <div class="card totals">
    <div><span class="figure num">{summary.totalHours}</span><span class="small secondary">Fehlstunden gesamt</span></div>
    <div><span class="figure num" class:bad={summary.unexcusedHours > 0}>{summary.unexcusedHours}</span><span class="small secondary">davon unentschuldigt</span></div>
  </div>

  <div class="section-title"><h2>Pro Fach</h2></div>
  {#if withLimit.length === 0}
    <p class="empty">Noch keine Fehlstunden und keine Limits. Limits trägst du unter <a class="link" href="/faecher">Fächer</a> ein.</p>
  {:else}
    <div class="card list-card">
      {#each withLimit as s (s.subjectId)}
        <div class="limit-row status-{s.status}">
          <div class="row between">
            <span class="name">{s.subject.name}</span>
            <span class="row">
              {#if s.status === 'limit'}<span class="status neg">Limit erreicht</span>
              {:else if s.status === 'achtung'}<span class="status warn">noch {s.remaining}</span>{/if}
              <span class="num">{s.hours}{s.limit != null ? ` / ${s.limit}` : ''} h</span>
            </span>
          </div>
          {#if s.limit != null}
            <div class="bar"><div style="transform: scaleX({Math.min(100, s.percent ?? 0) / 100})"></div></div>
          {:else}
            <span class="small muted">kein Limit eingetragen</span>
          {/if}
        </div>
      {/each}
    </div>
    {#if noLimitCount}<p class="small muted hint">{noLimitCount} Fächer ohne Limit. Trag es unter <a class="link" href="/faecher">Fächer</a> ein, dann warnt dich die App rechtzeitig.</p>{/if}
  {/if}

  {#if absences.length}
    <button class="btn ghost toggle" onclick={() => (showList = !showList)}>
      {showList ? 'Einträge verbergen' : `Alle ${absences.length} Einträge anzeigen`}
    </button>
    {#if showList}
      <ul class="card list-card plain">
        {#each absences as a (a.id)}
          <li class="list-row">
            <span class="body">
              <span class="title">{a.subject?.name ?? '–'}</span>
              <span class="meta"><span class="num">{fmtShort(a.date)}</span> · {a.hours} h</span>
            </span>
            <button class="chip" class:active={a.excused} onclick={() => toggleExcused(a)}>{a.excused ? 'entschuldigt' : 'offen'}</button>
            <button class="btn ghost icon" onclick={() => remove(a)} aria-label="Eintrag löschen"><Icon name="trash" size={16} /></button>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
{/if}

<!-- Abwesenheits-Planer -->
{#if planner}
  <div class="section-title"><h2>Abwesenheits-Planer</h2></div>
  <p class="small secondary intro">
    Falls du einen Tag fehlen musst, etwa für einen Arzttermin: So teuer wäre jeder Schultag der nächsten {planner.horizonDays} Tage,
    bewertet nach Schwierigkeit, Nähe zu Prüfungen und deinen Fehlstunden. Tage, die ein Fach über sein Limit bringen, schlägt die App nie vor.
  </p>

  {#if planner.best.length === 0}
    <p class="empty">Kein Tag eignet sich gerade, oder es gibt noch keine Stundenplan-Daten</p>
  {:else}
    <div class="card list-card">
      {#each planner.best as d, i (d.date)}
        <div class="best">
          <span class="rank num">{i + 1}</span>
          <span class="body">
            <span class="row between">
              <span class="title"><span class="num">{fmtShort(d.date)}</span> <span class="secondary">{relDay(d.date)}</span></span>
              <span class="num secondary">{d.lessons} h</span>
            </span>
            {#if d.reasons.length}<span class="meta">{d.reasons.slice(0, 2).join(' · ')}</span>{/if}
          </span>
        </div>
      {/each}
    </div>
  {/if}

  <button class="btn ghost toggle" onclick={() => (showAllDays = !showAllDays)}>
    {showAllDays ? 'Weniger anzeigen' : 'Alle Tage anzeigen'}
  </button>
  {#if showAllDays}
    <ul class="card list-card plain">
      {#each planner.days as d (d.date)}
        <li class="list-row rating-{d.rating}">
          <span class="dot"></span>
          <span class="body">
            <span class="title num">{fmtShort(d.date)}</span>
            <span class="meta">{d.excludedBecause ?? d.reasons[0] ?? `${d.lessons} Stunden`}</span>
          </span>
          <span class="status">{RATING_LABEL[d.rating]}</span>
        </li>
      {/each}
    </ul>
  {/if}
{/if}

<Sheet bind:open={formOpen} title="Fehltag eintragen">
  <form class="stack" onsubmit={saveDay}>
    <p class="small secondary">Trägt für jedes Fach dieses Tages die Stunden laut Stundenplan ein, ohne Entfälle</p>
    <label class="field">
      <span>Datum</span>
      <input class="input" type="date" bind:value={dayForm.date} required />
    </label>
    <label class="check">
      <input type="checkbox" bind:checked={dayForm.excused} />
      <span>Entschuldigt</span>
    </label>
    {#if formError}<p class="error-box">{formError}</p>{/if}
    <button class="btn primary" disabled={saving}>{saving ? 'Speichere …' : 'Eintragen'}</button>
  </form>
</Sheet>

<style>
  .totals {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
    padding: 20px;
  }
  .totals > div {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .figure {
    font-size: 28px;
    line-height: 1;
    font-weight: 500;
  }
  .figure.bad {
    color: var(--warn);
  }
  .between {
    justify-content: space-between;
  }
  .link {
    color: var(--text);
    text-decoration: underline;
    text-decoration-color: var(--line-strong);
    text-underline-offset: 3px;
  }
  .limit-row {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 0;
  }
  .limit-row + .limit-row {
    border-top: 1px solid var(--line);
  }
  .name {
    font-weight: 500;
  }
  .bar {
    height: 4px;
    border-radius: 2px;
    background: var(--surface-2);
    overflow: hidden;
  }
  .bar div {
    height: 100%;
    background: var(--text-2);
    transform-origin: left;
  }
  .status-achtung .bar div {
    background: var(--warn);
  }
  .status-limit .bar div {
    background: var(--neg);
  }
  .hint {
    margin: 8px 0 0;
  }
  .toggle {
    margin: 12px 0;
  }
  .plain {
    list-style: none;
    margin: 0;
  }
  .intro {
    margin: 0 0 16px;
    max-width: 36rem;
  }
  .best {
    display: flex;
    align-items: flex-start;
    gap: 16px;
    padding: 12px 0;
  }
  .best + .best {
    border-top: 1px solid var(--line);
  }
  .best .body {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }
  .best .title {
    font-weight: 500;
  }
  .best .meta {
    color: var(--text-2);
    font-size: 13px;
    line-height: 20px;
  }
  .rank {
    width: 24px;
    height: 24px;
    flex: none;
    display: grid;
    place-items: center;
    border-radius: 6px;
    background: var(--surface-2);
    color: var(--text-2);
    font-size: 12px;
  }
  .best:first-child .rank {
    background: var(--accent);
    color: var(--accent-ink);
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex: none;
    background: var(--pos);
  }
  .rating-mittel .dot {
    background: var(--warn);
  }
  .rating-schlecht .dot {
    background: var(--neg);
  }
  .rating-ausgeschlossen .dot {
    background: transparent;
    box-shadow: inset 0 0 0 1.5px var(--muted);
  }
  .rating-ausgeschlossen .title,
  .rating-ausgeschlossen .meta {
    color: var(--muted);
  }
</style>
