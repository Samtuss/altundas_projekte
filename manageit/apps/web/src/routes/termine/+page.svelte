<!--
  Terminliste: Filter nach Typ, Abhaken, Anlegen und Bearbeiten.
-->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { api, errorText } from '$lib/api';
  import EventForm from '$lib/EventForm.svelte';
  import { EVENT_TYPES, fmtShort, relDay, todayIso, TYPE_LABEL, TYPE_PLURAL } from '$lib/format';
  import Icon from '$lib/Icon.svelte';
  import Sheet from '$lib/Sheet.svelte';
  import type { EventType, PlanItem, SchoolEvent, Subject } from '$lib/types';

  let events = $state<SchoolEvent[]>([]);
  let subjects = $state<Subject[]>([]);
  let planById = $state<Map<number, PlanItem>>(new Map());
  let filter = $state<EventType | 'alle'>('alle');
  let showDone = $state(false);
  let error = $state('');
  let loading = $state(true);

  let formOpen = $state(false);
  let editing = $state<SchoolEvent | null>(null);

  async function load() {
    error = '';
    try {
      const [ev, subs, plan] = await Promise.all([api.events({ from: todayIso() }), api.subjects(), api.plan(1)]);
      events = ev;
      subjects = subs;
      planById = new Map(plan.items.map((i) => [i.eventId, i]));
    } catch (err) {
      error = errorText(err);
    } finally {
      loading = false;
    }
  }

  onMount(async () => {
    await load();
    // Link wie /termine#e12 (von der Startseite) → zum Termin scrollen und kurz hervorheben
    const id = location.hash.match(/^#e(\d+)$/)?.[1];
    if (id) {
      showDone = true;
      await tick();
      document.getElementById(`e${id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  });

  const shown = $derived(events.filter((e) => (filter === 'alle' || e.type === filter) && (showDone || !e.done)));
  const countFor = (t: EventType) => events.filter((e) => e.type === t && !e.done).length;
  const label = (e: SchoolEvent) => (e.subject && !e.title.includes(e.subject.name) ? `${e.subject.name} ${e.title}` : e.title);

  async function toggleDone(e: SchoolEvent) {
    const done = !e.done;
    e.done = done; // sofort anzeigen ("optimistisch"), bei Fehler zurück
    try {
      await api.updateEvent(e.id, { done });
      planById = new Map((await api.plan(1)).items.map((i) => [i.eventId, i]));
    } catch (err) {
      e.done = !done;
      error = errorText(err);
    }
  }

  function openNew() {
    editing = null;
    formOpen = true;
  }
  function openEdit(e: SchoolEvent) {
    editing = e;
    formOpen = true;
  }
  async function afterSave() {
    formOpen = false;
    await load();
  }
</script>

<div class="page-head">
  <h1>Termine</h1>
  <button class="btn primary" onclick={openNew}><Icon name="plus" size={16} /> Neu</button>
</div>

<div class="chips">
  <button class="chip" class:active={filter === 'alle'} onclick={() => (filter = 'alle')}>Alle</button>
  {#each EVENT_TYPES as t (t)}
    <button class="chip type-{t}" class:active={filter === t} onclick={() => (filter = t)}>
      <span class="type-dot"></span>{TYPE_PLURAL[t]}{#if countFor(t)}<span class="count">{countFor(t)}</span>{/if}
    </button>
  {/each}
</div>
<label class="check small secondary done-toggle">
  <input type="checkbox" bind:checked={showDone} /> Erledigte anzeigen
</label>

{#if error}<p class="error-box">{error}</p>{/if}

{#if loading}
  <p class="empty">Lade …</p>
{:else if shown.length === 0}
  <p class="empty">Keine Termine{filter !== 'alle' ? ` vom Typ ${TYPE_LABEL[filter]}` : ''}. Mit „Neu“ legst du einen an.</p>
{:else}
  <ul class="card list-card list">
    {#each shown as e (e.id)}
      {@const p = planById.get(e.id)}
      <li id="e{e.id}" class="item type-{e.type}" class:done={e.done}>
        <button class="check-box" class:on={e.done} onclick={() => toggleDone(e)} aria-label={e.done ? 'Als offen markieren' : 'Als erledigt markieren'}>
          {#if e.done}<Icon name="check" size={14} />{/if}
        </button>
        <button class="main" onclick={() => openEdit(e)}>
          <span class="row top">
            <span class="type-dot"></span>
            <span class="title">{label(e)}</span>
            {#if e.source === 'untis'}<span class="tag">Untis</span>{/if}
          </span>
          <span class="meta">
            <span class="num">{fmtShort(e.date)}{e.startTime ? `, ${e.startTime}` : ''}</span> · {relDay(e.date)} · {TYPE_LABEL[e.type]}
          </span>
          {#if p && !e.done}
            <span class="plan" class:late={p.late}>
              {#if p.late}Lernstart war <span class="num">{fmtShort(p.plannedStart)}</span>, jetzt anfangen
              {:else if p.studyDays === 0}Keine Lernzeit eingeplant
              {:else}Lernen ab <span class="num">{fmtShort(p.start)}</span> · {p.studyDays} {p.studyDays === 1 ? 'Tag' : 'Tage'}{p.movedEarlierBy ? `, ${p.movedEarlierBy} früher wegen Stau` : ''}{/if}
            </span>
          {/if}
        </button>
      </li>
    {/each}
  </ul>
{/if}

<Sheet bind:open={formOpen} title={editing ? 'Termin bearbeiten' : 'Neuer Termin'}>
  {#key editing?.id}
    <EventForm event={editing} {subjects} onSaved={afterSave} onDeleted={afterSave} />
  {/key}
</Sheet>

<style>
  .done-toggle {
    margin: 8px 0 16px;
    width: fit-content;
  }
  .list {
    list-style: none;
    margin: 0;
  }
  .item {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 12px 0;
    scroll-margin: 80px;
  }
  .item + .item {
    border-top: 1px solid var(--line);
  }
  .item:target .title {
    background: var(--marker);
    border-radius: 2px;
  }
  .item.done {
    opacity: 0.5;
  }
  .item.done .title {
    text-decoration: line-through;
  }
  .check-box {
    flex: none;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    margin-top: 2px;
    border-radius: 6px;
    border: 1.5px solid var(--line-strong);
    background: transparent;
    cursor: pointer;
    color: var(--primary-fg);
    transition:
      background-color 150ms var(--ease),
      border-color 150ms var(--ease);
  }
  .check-box:hover {
    border-color: var(--text-2);
  }
  .check-box.on {
    background: var(--text);
    border-color: var(--text);
  }
  .main {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    min-width: 0;
    padding: 0;
    border: none;
    background: none;
    text-align: left;
    cursor: pointer;
  }
  .top {
    max-width: 100%;
  }
  .title {
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .meta {
    color: var(--text-2);
    font-size: 13px;
    line-height: 20px;
  }
  .plan {
    font-size: 13px;
    line-height: 20px;
    color: var(--text-2);
  }
  .plan.late {
    color: var(--neg);
  }
</style>
