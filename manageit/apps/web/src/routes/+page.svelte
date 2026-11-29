<!--
  Startseite: Heute lernen · Heute + Morgen · Nächste Termine · Lernlast
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { api, errorText } from '$lib/api';
  import { addDays, fmtLong, fmtShort, hours, relDay, todayIso, TYPE_LABEL } from '$lib/format';
  import LessonList from '$lib/LessonList.svelte';
  import LoadChart from '$lib/LoadChart.svelte';
  import SyncBar from '$lib/SyncBar.svelte';
  import type { Lesson, Plan, SchoolEvent } from '$lib/types';

  const today = todayIso();
  const tomorrow = addDays(today, 1);

  let plan = $state<Plan | null>(null);
  let events = $state<SchoolEvent[]>([]);
  let lessonsByDay = $state<Record<string, Lesson[]>>({});
  let error = $state('');
  let loading = $state(true);

  async function load() {
    error = '';
    try {
      const [p, ev, ttToday] = await Promise.all([api.plan(7), api.events({ from: today, to: addDays(today, 30), done: false }), api.timetable(today)]);
      // Ist morgen schon nächste Woche (Sonntag → Montag), die nächste Woche extra laden
      const ttTomorrow = tomorrow > ttToday.weekEnd ? await api.timetable(tomorrow) : ttToday;
      const map: Record<string, Lesson[]> = {};
      for (const d of [...ttToday.days, ...ttTomorrow.days]) map[d.date] = d.lessons;
      plan = p;
      events = ev;
      lessonsByDay = map;
    } catch (err) {
      error = errorText(err);
    } finally {
      loading = false;
    }
  }
  onMount(load);

  const changes = (ls: Lesson[] = []) => ls.filter((l) => l.status !== 'normal').length;
</script>

<h1>{fmtLong(today)}</h1>

{#if error}
  <p class="error-box">{error}</p>
{/if}

{#if loading}
  <p class="muted">Lade …</p>
{:else if plan}
  <!-- Heute lernen -->
  <div class="section-title"><h2>📚 Heute lernen</h2></div>
  {#if plan.studyToday.length === 0}
    <p class="empty">Heute steht nichts an. Genieß den Tag!</p>
  {:else}
    <div class="stack">
      {#each plan.studyToday as item (item.eventId)}
        <a class="card study type-{item.type}" href="/termine#e{item.eventId}">
          <span class="type-dot"></span>
          <span class="body">
            <span class="row title">
              <!-- Fach nur voranstellen, wenn es nicht schon im Titel steht (Untis macht das oft) -->
              <strong>{item.subjectName && !item.title.includes(item.subjectName) ? `${item.subjectName} ` : ''}{item.title}</strong>
            </span>
            <span class="small muted">
              {TYPE_LABEL[item.type]} {relDay(item.date)} · Tag {item.dayNumber}/{item.totalDays} · ca. {hours(item.hoursPerDay)}
            </span>
          </span>
          <span class="flags">
            {#if item.late}<span class="badge danger">spät dran</span>{:else if item.startsToday}<span class="badge warn">heute starten</span>{/if}
          </span>
        </a>
      {/each}
    </div>
  {/if}

  <!-- Heute & morgen -->
  <div class="days">
    {#each [today, tomorrow] as day (day)}
      <section>
        <div class="section-title">
          <h2>{day === today ? 'Heute' : 'Morgen'} <span class="muted small">{fmtShort(day)}</span></h2>
          {#if changes(lessonsByDay[day])}<span class="badge warn">{changes(lessonsByDay[day])} Änderung(en)</span>{/if}
        </div>
        <div class="card flush"><LessonList lessons={lessonsByDay[day] ?? []} /></div>
      </section>
    {/each}
  </div>

  <!-- Nächste Termine -->
  <div class="section-title">
    <h2>Nächste Termine</h2>
    <a href="/termine" class="small">alle</a>
  </div>
  {#if events.length === 0}
    <p class="empty">Keine Termine in den nächsten 30 Tagen.</p>
  {:else}
    <div class="card flush">
      {#each events.slice(0, 5) as e (e.id)}
        <a class="event type-{e.type}" href="/termine#e{e.id}">
          <span class="type-dot"></span>
          <span class="body">
            <strong>{e.title}</strong>
            <span class="small muted">{e.subject?.name ?? ''} · {TYPE_LABEL[e.type]}</span>
          </span>
          <span class="when small">
            <span>{fmtShort(e.date)}</span>
            <span class="muted">{relDay(e.date)}</span>
          </span>
        </a>
      {/each}
    </div>
  {/if}

  <!-- Lernlast -->
  <div class="section-title"><h2>Lernlast diese Woche</h2></div>
  <div class="card">
    <LoadChart load={plan.load} maxPerDay={plan.settings.maxHoursPerDay} />
  </div>
{/if}

<div class="footer"><SyncBar onSynced={load} /></div>

<style>
  h1 {
    margin-top: 6px;
  }
  .study {
    display: flex;
    align-items: center;
    gap: 12px;
    color: inherit;
    border-left: 4px solid var(--type);
  }
  .study .type-dot {
    display: none;
  }
  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .flags {
    flex: none;
  }
  .flush {
    padding: 6px;
  }
  .days {
    display: grid;
    gap: 0 16px;
  }
  @media (min-width: 700px) {
    .days {
      grid-template-columns: 1fr 1fr;
    }
  }
  .event {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px;
    color: inherit;
    border-radius: var(--radius-sm);
  }
  .event + .event {
    border-top: 1px solid var(--border);
    border-radius: 0;
  }
  .when {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    white-space: nowrap;
  }
  .footer {
    margin-top: 24px;
  }
</style>
