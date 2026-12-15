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
  const [weekday, ...rest] = fmtLong(today).split(', ');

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
  /** Fach nur voranstellen, wenn es nicht schon im Titel steht (Untis macht das oft) */
  const label = (subject: string | null | undefined, title: string) => (subject && !title.includes(subject) ? `${subject} ${title}` : title);
</script>

<div class="page-head">
  <h1>{weekday}, <span class="marker">{rest.join(', ')}</span></h1>
</div>

{#if error}<p class="error-box">{error}</p>{/if}

{#if loading}
  <p class="empty">Lade …</p>
{:else if plan}
  <!-- Heute lernen -->
  <div class="section-title first"><h2>Heute lernen</h2></div>
  {#if plan.studyToday.length === 0}
    <p class="empty">Heute steht nichts zum Lernen an</p>
  {:else}
    <div class="card list-card">
      {#each plan.studyToday as item, i (item.eventId)}
        <a class="list-row type-{item.type}" href="/termine#e{item.eventId}">
          <span class="type-dot"></span>
          <span class="body">
            <span class="title"><span class:marker={i === 0}>{label(item.subjectName, item.title)}</span></span>
            <span class="meta">{TYPE_LABEL[item.type]} {relDay(item.date)} · Tag {item.dayNumber} von {item.totalDays}</span>
          </span>
          <span class="side">
            <span class="num">{hours(item.hoursPerDay)}</span>
            {#if item.late}<span class="status neg">spät dran</span>{:else if item.startsToday}<span class="status accent">heute starten</span>{/if}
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
          <h2>{day === today ? 'Heute' : 'Morgen'} <span class="num muted">{fmtShort(day)}</span></h2>
          {#if changes(lessonsByDay[day])}<span class="status">{changes(lessonsByDay[day])} {changes(lessonsByDay[day]) === 1 ? 'Änderung' : 'Änderungen'}</span>{/if}
        </div>
        <div class="card list-card"><LessonList lessons={lessonsByDay[day] ?? []} /></div>
      </section>
    {/each}
  </div>

  <!-- Lernlast -->
  <div class="section-title"><h2>Lernlast</h2></div>
  <div class="card chart-card">
    <LoadChart load={plan.load} maxPerDay={plan.settings.maxHoursPerDay} />
  </div>

  <!-- Nächste Termine -->
  <div class="section-title">
    <h2>Nächste Termine</h2>
    <a href="/termine">Alle</a>
  </div>
  {#if events.length === 0}
    <p class="empty">Keine Termine in den nächsten 30 Tagen</p>
  {:else}
    <div class="card list-card">
      {#each events.slice(0, 5) as e (e.id)}
        <a class="list-row type-{e.type}" href="/termine#e{e.id}">
          <span class="type-dot"></span>
          <span class="body">
            <span class="title">{label(e.subject?.name, e.title)}</span>
            <span class="meta">{TYPE_LABEL[e.type]}</span>
          </span>
          <span class="side">
            <span class="num">{fmtShort(e.date)}</span>
            <span class="status">{relDay(e.date)}</span>
          </span>
        </a>
      {/each}
    </div>
  {/if}
{/if}

<div class="footer"><SyncBar onSynced={load} /></div>

<style>
  .section-title.first {
    margin-top: 0;
  }
  .side {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 4px;
    flex: none;
  }
  .side .num {
    color: var(--text);
  }
  .days {
    display: grid;
    gap: 0 24px;
  }
  @media (min-width: 700px) {
    .days {
      grid-template-columns: 1fr 1fr;
    }
  }
  .chart-card {
    padding: 20px;
  }
  .footer {
    margin-top: 40px;
  }
</style>
