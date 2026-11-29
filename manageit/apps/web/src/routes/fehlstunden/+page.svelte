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

<div class="head">
  <h1>Fehlstunden</h1>
  <button class="btn primary" onclick={() => ((formOpen = true), (formError = ''))}><Icon name="plus" size={18} /> Fehltag</button>
</div>

{#if error}<p class="error-box">{error}</p>{/if}

{#if summary}
  <div class="totals">
    <div class="card total"><span class="num">{summary.totalHours}</span><span class="small muted">Fehlstunden gesamt</span></div>
    <div class="card total"><span class="num" class:bad={summary.unexcusedHours > 0}>{summary.unexcusedHours}</span><span class="small muted">davon unentschuldigt</span></div>
  </div>

  <div class="section-title"><h2>Pro Fach</h2></div>
  {#if withLimit.length === 0}
    <p class="empty">Noch keine Fehlstunden und keine Limits eingetragen. Limits setzt du unter <a href="/faecher">Fächer</a>.</p>
  {:else}
    <div class="card flush">
      {#each withLimit as s (s.subjectId)}
        <div class="limit-row status-{s.status}">
          <div class="row between">
            <strong>{s.subject.name}</strong>
            <span class="small">
              {s.hours}{s.limit != null ? ` / ${s.limit}` : ''} Std.
              {#if s.status === 'limit'}<span class="badge danger">Limit erreicht</span>
              {:else if s.status === 'achtung'}<span class="badge warn">noch {s.remaining}</span>{/if}
            </span>
          </div>
          {#if s.limit != null}
            <div class="bar"><div style="width: {Math.min(100, s.percent ?? 0)}%"></div></div>
          {:else}
            <span class="small muted">kein Limit eingetragen</span>
          {/if}
        </div>
      {/each}
    </div>
    {#if noLimitCount}<p class="small muted hint">{noLimitCount} Fächer ohne Limit – trag es unter <a href="/faecher">Fächer</a> ein, dann warnt dich die App rechtzeitig.</p>{/if}
  {/if}

  {#if absences.length}
    <button class="btn ghost small toggle" onclick={() => (showList = !showList)}>
      {showList ? 'Einträge verbergen' : `Alle ${absences.length} Einträge anzeigen`}
    </button>
    {#if showList}
      <ul class="card flush list">
        {#each absences as a (a.id)}
          <li>
            <span class="body">
              <strong>{a.subject?.name ?? '–'}</strong>
              <span class="small muted">{fmtShort(a.date)} · {a.hours} Std.</span>
            </span>
            <button class="chip small" class:active={a.excused} onclick={() => toggleExcused(a)}>{a.excused ? 'entschuldigt' : 'offen'}</button>
            <button class="btn ghost icon" onclick={() => remove(a)} aria-label="Eintrag löschen"><Icon name="trash" size={18} /></button>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
{/if}

<!-- Abwesenheits-Planer -->
{#if planner}
  <div class="section-title"><h2>Abwesenheits-Planer</h2></div>
  <p class="small muted intro">
    Falls du einen Tag fehlen musst (Arzttermin, Führerschein …): So „teuer“ wäre jeder Schultag der nächsten {planner.horizonDays} Tage –
    bewertet nach Schwierigkeit der Fächer, Nähe zu Prüfungen und deinen Fehlstunden. Tage, die ein Fach über sein Limit bringen würden, schlägt die App nie vor.
  </p>

  {#if planner.best.length === 0}
    <p class="empty">Kein Tag eignet sich gerade – oder es gibt noch keine Stundenplan-Daten.</p>
  {:else}
    <div class="stack">
      {#each planner.best as d, i (d.date)}
        <div class="card day rating-{d.rating}">
          <div class="row between">
            <strong>{i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'} {fmtShort(d.date)} <span class="muted small">{relDay(d.date)}</span></strong>
            <span class="badge">{d.lessons} Std.</span>
          </div>
          {#if d.reasons.length}<ul class="reasons small">{#each d.reasons.slice(0, 3) as r (r)}<li>{r}</li>{/each}</ul>{/if}
        </div>
      {/each}
    </div>
  {/if}

  <button class="btn ghost small toggle" onclick={() => (showAllDays = !showAllDays)}>
    {showAllDays ? 'Weniger anzeigen' : 'Alle Tage anzeigen'}
  </button>
  {#if showAllDays}
    <ul class="card flush list">
      {#each planner.days as d (d.date)}
        <li class="rating-{d.rating}">
          <span class="dot"></span>
          <span class="body">
            <strong>{fmtShort(d.date)}</strong>
            <span class="small muted">{d.excludedBecause ?? d.reasons[0] ?? `${d.lessons} Stunden`}</span>
          </span>
          <span class="small rating-label">{RATING_LABEL[d.rating]}</span>
        </li>
      {/each}
    </ul>
  {/if}
{/if}

<Sheet bind:open={formOpen} title="Fehltag eintragen">
  <form class="stack" onsubmit={saveDay}>
    <p class="small muted">Trägt für jedes Fach dieses Tages die Stunden laut Stundenplan ein (ohne Entfälle).</p>
    <label class="field">
      <span>Datum</span>
      <input class="input" type="date" bind:value={dayForm.date} required />
    </label>
    <label class="row check">
      <input type="checkbox" bind:checked={dayForm.excused} />
      <span>Entschuldigt</span>
    </label>
    {#if formError}<p class="error-box">{formError}</p>{/if}
    <button class="btn primary" disabled={saving}>{saving ? 'Speichere …' : 'Eintragen'}</button>
  </form>
</Sheet>

<style>
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 6px 0 14px;
  }
  .totals {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .total {
    display: flex;
    flex-direction: column;
  }
  .num {
    font-size: 1.7rem;
    font-weight: 750;
  }
  .num.bad {
    color: var(--warn);
  }
  .flush {
    padding: 4px 12px;
  }
  .between {
    justify-content: space-between;
  }
  .limit-row {
    padding: 10px 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .limit-row + .limit-row {
    border-top: 1px solid var(--border);
  }
  .bar {
    height: 6px;
    border-radius: 3px;
    background: var(--surface-2);
    overflow: hidden;
  }
  .bar div {
    height: 100%;
    background: var(--ok);
    border-radius: 3px;
  }
  .status-achtung .bar div {
    background: var(--warn);
  }
  .status-limit .bar div {
    background: var(--danger);
  }
  .hint {
    margin: 8px 2px 0;
  }
  .toggle {
    margin: 10px 0;
    color: var(--accent);
  }
  .list {
    list-style: none;
    margin: 0;
  }
  .list li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 0;
  }
  .list li + li {
    border-top: 1px solid var(--border);
  }
  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .chip.small {
    padding: 4px 10px;
    font-size: 0.78rem;
  }
  .icon {
    min-height: 36px;
    width: 36px;
    padding: 0;
    color: var(--muted);
  }
  .intro {
    margin: 0 2px 12px;
  }
  .day {
    border-left: 4px solid var(--ok);
  }
  .day.rating-mittel {
    border-left-color: var(--warn);
  }
  .day.rating-schlecht {
    border-left-color: var(--danger);
  }
  .reasons {
    margin: 6px 0 0;
    padding-left: 18px;
    color: var(--muted);
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex: none;
    background: var(--ok);
  }
  .rating-mittel .dot {
    background: var(--warn);
  }
  .rating-schlecht .dot {
    background: var(--danger);
  }
  .rating-ausgeschlossen .dot {
    background: var(--muted);
  }
  .rating-ausgeschlossen {
    opacity: 0.7;
  }
  .rating-label {
    color: var(--muted);
    white-space: nowrap;
  }
  .check input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
</style>
