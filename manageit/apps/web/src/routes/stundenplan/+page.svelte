<!--
  Stundenplan-Wochenansicht: Zeilen = Unterrichtsbeginn, Spalten = Tage.
  Entfall rot (durchgestrichen), Vertretung orange, Änderungen lila. Antippen zeigt Details.
-->
<script lang="ts">
  import { api, errorText } from '$lib/api';
  import { addDays, fmtShort, fmtWeekday, isoWeek, STATUS_LABEL, todayIso } from '$lib/format';
  import Icon from '$lib/Icon.svelte';
  import Sheet from '$lib/Sheet.svelte';
  import type { Lesson, Timetable } from '$lib/types';

  const today = todayIso();
  // Am Wochenende interessiert die kommende Woche → Montag anzeigen
  const weekday = new Date(`${today}T12:00:00`).getDay(); // 0 = So, 6 = Sa
  const defaultAnchor = weekday === 6 ? addDays(today, 2) : weekday === 0 ? addDays(today, 1) : today;
  let anchor = $state(defaultAnchor); // irgendein Tag der angezeigten Woche
  let tt = $state<Timetable | null>(null);
  let error = $state('');
  let selected = $state<Lesson | null>(null);
  let detailOpen = $state(false);

  $effect(() => {
    const date = anchor;
    error = '';
    api
      .timetable(date)
      .then((r) => (tt = r))
      .catch((err) => (error = errorText(err)));
  });

  // Alle Anfangszeiten der Woche = Zeilen des Rasters
  const slots = $derived(tt ? [...new Set(tt.days.flatMap((d) => d.lessons.map((l) => l.start)))].sort() : []);
  const cell = (date: string, start: string) => tt?.days.find((d) => d.date === date)?.lessons.filter((l) => l.start === start) ?? [];
  const counts = $derived.by(() => {
    const all = tt?.days.flatMap((d) => d.lessons) ?? [];
    return { entfall: all.filter((l) => l.status === 'entfall').length, vertretung: all.filter((l) => l.status === 'vertretung').length };
  });

  function show(l: Lesson) {
    selected = l;
    detailOpen = true;
  }
</script>

<div class="head">
  <button class="btn ghost nav-btn" onclick={() => (anchor = addDays(anchor, -7))} aria-label="Vorige Woche"><Icon name="left" /></button>
  <div class="title">
    {#if tt}
      <h1>KW {isoWeek(tt.weekStart)}</h1>
      <span class="small muted">{fmtShort(tt.weekStart)} – {fmtShort(addDays(tt.weekStart, 4))}</span>
    {:else}
      <h1>Stundenplan</h1>
    {/if}
  </div>
  <button class="btn ghost nav-btn" onclick={() => (anchor = addDays(anchor, 7))} aria-label="Nächste Woche"><Icon name="right" /></button>
</div>

{#if tt && (tt.weekStart > defaultAnchor || addDays(tt.weekStart, 6) < defaultAnchor)}
  <div class="center"><button class="chip" onclick={() => (anchor = defaultAnchor)}>Zurück zur aktuellen Woche</button></div>
{/if}

{#if error}<p class="error-box">{error}</p>{/if}

{#if tt}
  {#if slots.length === 0}
    <p class="empty center">Kein Unterricht in dieser Woche – Ferien? Oder Untis hat für diese Woche noch keine Daten.</p>
  {:else}
    <div class="grid" style="--days: {tt.days.length}">
      <div class="corner"></div>
      {#each tt.days as d (d.date)}
        <div class="day-head" class:today={d.date === today}>
          <strong>{fmtWeekday(d.date)}</strong>
          <span>{d.date.slice(8)}.</span>
        </div>
      {/each}

      {#each slots as start (start)}
        <div class="time">{start}</div>
        {#each tt.days as d (d.date)}
          <div class="cell" class:today={d.date === today}>
            {#each cell(d.date, start) as l (l.id)}
              <button class="lesson status-{l.status}" onclick={() => show(l)}>
                <span class="subj">{l.subject?.name ?? '–'}</span>
                <span class="room">{l.room ?? ''}</span>
              </button>
            {/each}
          </div>
        {/each}
      {/each}
    </div>

    <div class="legend small">
      <span><i class="sw status-entfall"></i> Entfall{counts.entfall ? ` (${counts.entfall})` : ''}</span>
      <span><i class="sw status-vertretung"></i> Vertretung{counts.vertretung ? ` (${counts.vertretung})` : ''}</span>
      <span><i class="sw status-geaendert"></i> Geändert</span>
    </div>
  {/if}
{/if}

<Sheet bind:open={detailOpen} title={selected?.subject?.longName ?? selected?.subject?.name ?? 'Stunde'}>
  {#if selected}
    <dl>
      <dt>Wann</dt>
      <dd>{fmtShort(selected.date)}, {selected.start}–{selected.end}</dd>
      {#if selected.status !== 'normal'}
        <dt>Status</dt>
        <dd class="status-text-{selected.status}">{STATUS_LABEL[selected.status]}</dd>
      {/if}
      <dt>Raum</dt>
      <dd>{selected.room ?? '–'}</dd>
      <dt>Lehrer</dt>
      <dd>
        {selected.teacher ?? '–'}
        {#if selected.originalTeacher}<span class="muted">(statt {selected.originalTeacher})</span>{/if}
      </dd>
      {#if selected.info}
        <dt>Info</dt>
        <dd>{selected.info}</dd>
      {/if}
    </dl>
  {/if}
</Sheet>

<style>
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 4px 0 12px;
  }
  .title {
    text-align: center;
  }
  .nav-btn {
    width: 44px;
    padding: 0;
  }
  .center {
    text-align: center;
    margin-bottom: 12px;
  }

  .grid {
    display: grid;
    grid-template-columns: 40px repeat(var(--days), minmax(0, 1fr));
    gap: 3px;
  }
  .day-head {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 4px 0 6px;
    font-size: 0.8rem;
    color: var(--muted);
    border-radius: var(--radius-sm);
  }
  .day-head.today {
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, transparent);
  }
  .time {
    font-size: 0.72rem;
    color: var(--muted);
    padding-top: 6px;
    font-variant-numeric: tabular-nums;
  }
  .cell {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-height: 44px;
  }
  .cell.today .lesson.status-normal {
    border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
  }
  .lesson {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 1px;
    min-width: 0;
    padding: 4px 4px 4px 5px;
    border-radius: 7px;
    border: 1px solid var(--border);
    background: var(--surface);
    cursor: pointer;
    text-align: left;
    border-left-width: 3px;
  }
  .subj {
    font-weight: 650;
    font-size: 0.74rem;
    line-height: 1.15;
    letter-spacing: -0.01em;
    max-width: 100%;
    /* Lange Kürzel (NSCS_1) umbrechen statt abschneiden */
    overflow-wrap: anywhere;
  }
  .room {
    font-size: 0.66rem;
    color: var(--muted);
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .status-entfall {
    background: var(--entfall-bg);
    border-color: var(--entfall);
  }
  .lesson.status-entfall .subj {
    text-decoration: line-through;
  }
  .status-vertretung {
    background: var(--vertretung-bg);
    border-color: var(--vertretung);
  }
  .status-geaendert {
    background: var(--geaendert-bg);
    border-color: var(--geaendert);
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    margin-top: 14px;
    color: var(--muted);
  }
  .sw {
    display: inline-block;
    width: 12px;
    height: 12px;
    border-radius: 3px;
    border-width: 1px;
    border-style: solid; /* Farbe kommt von .status-… */
    vertical-align: -1px;
  }

  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 8px 16px;
    margin: 0;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
  }
  .status-text-entfall {
    color: var(--entfall);
    font-weight: 650;
  }
  .status-text-vertretung {
    color: var(--vertretung);
    font-weight: 650;
  }
  .status-text-geaendert {
    color: var(--geaendert);
    font-weight: 650;
  }
</style>
