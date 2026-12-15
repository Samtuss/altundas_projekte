<!--
  Stundenplan-Wochenansicht: Zeilen = Unterrichtsbeginn, Spalten = Tage.
  Das Raster liegt auf Karopapier. Status als dünne Linie links an der Stunde:
  Entfall rot (durchgestrichen), Vertretung blau, Änderung lila. Antippen zeigt Details.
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
    return {
      entfall: all.filter((l) => l.status === 'entfall').length,
      vertretung: all.filter((l) => l.status === 'vertretung').length,
      geaendert: all.filter((l) => l.status === 'geaendert').length,
    };
  });

  function show(l: Lesson) {
    selected = l;
    detailOpen = true;
  }
</script>

<div class="page-head">
  <div class="title">
    <h1>{tt ? `KW ${isoWeek(tt.weekStart)}` : 'Stundenplan'}</h1>
    {#if tt}<span class="num secondary">{fmtShort(tt.weekStart)} – {fmtShort(addDays(tt.weekStart, 4))}</span>{/if}
  </div>
  <div class="row">
    {#if tt && (tt.weekStart > defaultAnchor || addDays(tt.weekStart, 6) < defaultAnchor)}
      <button class="btn ghost" onclick={() => (anchor = defaultAnchor)}>Diese Woche</button>
    {/if}
    <button class="btn icon" onclick={() => (anchor = addDays(anchor, -7))} aria-label="Vorige Woche"><Icon name="left" /></button>
    <button class="btn icon" onclick={() => (anchor = addDays(anchor, 7))} aria-label="Nächste Woche"><Icon name="right" /></button>
  </div>
</div>

{#if error}<p class="error-box">{error}</p>{/if}

{#if tt}
  {#if slots.length === 0}
    <p class="empty">Kein Unterricht in dieser Woche. Entweder Ferien, oder Untis hat noch keine Daten dafür.</p>
  {:else}
    <div class="sheet-paper graph-paper">
      <div class="grid" style="--days: {tt.days.length}">
        <div class="corner"></div>
        {#each tt.days as d (d.date)}
          <div class="day-head" class:today={d.date === today}>
            <span class:marker={d.date === today}>{fmtWeekday(d.date)}</span>
            <span class="num">{d.date.slice(8)}.</span>
          </div>
        {/each}

        {#each slots as start (start)}
          <div class="time num">{start}</div>
          {#each tt.days as d (d.date)}
            <div class="cell">
              {#each cell(d.date, start) as l (l.id)}
                <button class="lesson status-{l.status}" class:today={d.date === today} onclick={() => show(l)}>
                  <span class="subj">{l.subject?.name ?? '–'}</span>
                  <span class="room">{l.room ?? ''}</span>
                </button>
              {/each}
            </div>
          {/each}
        {/each}
      </div>
    </div>

    <div class="legend small">
      <span><i class="sw status-entfall"></i>Entfall <span class="num muted">{counts.entfall}</span></span>
      <span><i class="sw status-vertretung"></i>Vertretung <span class="num muted">{counts.vertretung}</span></span>
      <span><i class="sw status-geaendert"></i>Geändert <span class="num muted">{counts.geaendert}</span></span>
    </div>
  {/if}
{/if}

<Sheet bind:open={detailOpen} title={selected?.subject?.longName ?? selected?.subject?.name ?? 'Stunde'}>
  {#if selected}
    <dl>
      <dt>Wann</dt>
      <dd><span class="num">{fmtShort(selected.date)}, {selected.start}–{selected.end}</span></dd>
      {#if selected.status !== 'normal'}
        <dt>Status</dt>
        <dd class="status-text-{selected.status}">{STATUS_LABEL[selected.status]}</dd>
      {/if}
      <dt>Raum</dt>
      <dd>{selected.room ?? '–'}</dd>
      <dt>Lehrer</dt>
      <dd>
        {selected.teacher ?? '–'}
        {#if selected.originalTeacher}<span class="muted">statt {selected.originalTeacher}</span>{/if}
      </dd>
      {#if selected.info}
        <dt>Info</dt>
        <dd>{selected.info}</dd>
      {/if}
    </dl>
  {/if}
</Sheet>

<style>
  .title {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .sheet-paper {
    border: 1px solid var(--line);
    border-radius: var(--r-card);
    background-color: var(--surface);
    padding: 12px 8px 12px 4px;
  }
  .grid {
    display: grid;
    grid-template-columns: 40px repeat(var(--days), minmax(0, 1fr));
    gap: 4px;
  }
  .day-head {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0;
    padding: 0 0 8px;
    font-size: 13px;
    color: var(--text-2);
  }
  .day-head .num {
    font-size: 12px;
    color: var(--muted);
  }
  .day-head.today {
    color: var(--text);
  }
  .time {
    font-size: 11px;
    color: var(--muted);
    padding: 8px 0 0 4px;
  }
  .cell {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-height: 48px;
  }
  .lesson {
    --rule: transparent;
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 0;
    min-width: 0;
    padding: 4px 4px 4px 8px;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: var(--surface-2);
    cursor: pointer;
    text-align: left;
    box-shadow: inset 2px 0 0 var(--rule);
    transition: border-color 150ms var(--ease);
  }
  .lesson:hover {
    border-color: var(--line-strong);
  }
  .lesson.today {
    border-color: var(--line-strong);
  }
  .subj {
    font-weight: 500;
    font-size: 12px;
    line-height: 16px;
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  .room {
    font-family: var(--mono);
    font-size: 11px;
    line-height: 16px;
    color: var(--muted);
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .status-entfall {
    --rule: var(--entfall);
    background: transparent;
  }
  .status-entfall .subj {
    text-decoration: line-through;
    color: var(--muted);
  }
  .status-vertretung {
    --rule: var(--vertretung);
  }
  .status-geaendert {
    --rule: var(--geaendert);
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    margin-top: 16px;
    color: var(--text-2);
  }
  .legend > span {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .sw {
    display: inline-block;
    width: 2px;
    height: 12px;
    border-radius: 1px;
    background: var(--rule);
  }

  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 12px 24px;
    margin: 0;
    font-size: 15px;
  }
  dt {
    color: var(--text-2);
  }
  dd {
    margin: 0;
  }
  .status-text-entfall {
    color: var(--entfall);
  }
  .status-text-vertretung {
    color: var(--vertretung);
  }
  .status-text-geaendert {
    color: var(--geaendert);
  }
</style>
