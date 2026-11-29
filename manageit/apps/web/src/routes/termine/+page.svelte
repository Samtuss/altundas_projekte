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

<div class="head">
  <h1>Termine</h1>
  <button class="btn primary" onclick={openNew}><Icon name="plus" size={18} /> Neu</button>
</div>

<div class="chips">
  <button class="chip" class:active={filter === 'alle'} onclick={() => (filter = 'alle')}>Alle</button>
  {#each EVENT_TYPES as t (t)}
    <button class="chip" class:active={filter === t} onclick={() => (filter = t)}>
      {TYPE_PLURAL[t]}{countFor(t) ? ` · ${countFor(t)}` : ''}
    </button>
  {/each}
</div>
<label class="row small muted done-toggle">
  <input type="checkbox" bind:checked={showDone} /> Erledigte anzeigen
</label>

{#if error}<p class="error-box">{error}</p>{/if}

{#if loading}
  <p class="muted">Lade …</p>
{:else if shown.length === 0}
  <p class="empty">Keine Termine{filter !== 'alle' ? ` vom Typ „${TYPE_LABEL[filter]}“` : ''}. Mit „Neu“ legst du einen an.</p>
{:else}
  <ul class="list">
    {#each shown as e (e.id)}
      {@const p = planById.get(e.id)}
      <li id="e{e.id}" class="card item type-{e.type}" class:done={e.done}>
        <button class="check" class:on={e.done} onclick={() => toggleDone(e)} aria-label={e.done ? 'Als offen markieren' : 'Als erledigt markieren'}>
          {#if e.done}<Icon name="check" size={16} />{/if}
        </button>
        <button class="main" onclick={() => openEdit(e)}>
          <span class="row top">
            <span class="type-dot"></span>
            <strong class="title">{e.title}</strong>
            {#if e.source === 'untis'}<span class="badge" title="aus Untis"><Icon name="untis" size={12} /> Untis</span>{/if}
          </span>
          <span class="small muted">
            {fmtShort(e.date)}{e.startTime ? `, ${e.startTime}` : ''} · {relDay(e.date)} · {TYPE_LABEL[e.type]}{e.subject ? ` · ${e.subject.name}` : ''}
          </span>
          {#if p && !e.done}
            <span class="small plan" class:late={p.late}>
              {#if p.late}⚠ Lernstart war {fmtShort(p.plannedStart)} – jetzt anfangen
              {:else if p.studyDays === 0}Keine Lernzeit eingeplant
              {:else}Lernen ab {fmtShort(p.start)} · {p.studyDays} {p.studyDays === 1 ? 'Tag' : 'Tage'}{p.movedEarlierBy ? ` (${p.movedEarlierBy} früher wegen Stau)` : ''}{/if}
            </span>
          {/if}
          {#if e.description}<span class="small desc">{e.description}</span>{/if}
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
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 6px 0 14px;
  }
  .done-toggle {
    margin: 10px 2px 14px;
    width: fit-content;
  }
  .done-toggle input {
    accent-color: var(--accent);
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .item {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 12px;
    border-left: 4px solid var(--type);
    scroll-margin: 80px;
  }
  .item:target {
    box-shadow: 0 0 0 2px var(--accent);
  }
  .item.done {
    opacity: 0.55;
  }
  .item.done .title {
    text-decoration: line-through;
  }
  .check {
    flex: none;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    margin-top: 2px;
    border-radius: 8px;
    border: 2px solid var(--border);
    background: transparent;
    cursor: pointer;
    color: var(--accent-contrast);
  }
  .check.on {
    background: var(--ok);
    border-color: var(--ok);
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
    gap: 8px;
    max-width: 100%;
  }
  .title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .plan {
    color: var(--accent);
  }
  .plan.late {
    color: var(--danger);
  }
  .desc {
    color: var(--muted);
    white-space: pre-line;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
</style>
