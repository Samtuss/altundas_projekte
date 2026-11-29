<!--
  Formular zum Anlegen/Bearbeiten eines Termins.
  Bei Untis-Terminen sind nur "Lerntage" und "erledigt" änderbar (der Rest kommt aus Untis).
-->
<script lang="ts">
  import { api, ApiError, errorText } from './api';
  import { EVENT_TYPES, todayIso, TYPE_LABEL } from './format';
  import type { EventInput, SchoolEvent, Subject } from './types';

  let {
    event = null,
    subjects,
    onSaved,
    onDeleted,
  }: { event?: SchoolEvent | null; subjects: Subject[]; onSaved: (e: SchoolEvent) => void; onDeleted?: () => void } = $props();

  // svelte-ignore state_referenced_locally (Startwerte bewusst nur einmal aus dem Termin übernehmen)
  const fromUntis = event?.source === 'untis';
  // svelte-ignore state_referenced_locally
  let form = $state({
    type: event?.type ?? 'test',
    date: event?.date ?? todayIso(),
    title: event?.title ?? '',
    startTime: event?.startTime ?? '',
    subjectId: event?.subjectId ? String(event.subjectId) : '',
    description: event?.description ?? '',
    studyDays: event?.studyDays != null ? String(event.studyDays) : '',
    done: event?.done ?? false,
  });
  let saving = $state(false);
  let error = $state('');
  let fieldErrors = $state<Record<string, string>>({});

  const visibleSubjects = $derived(subjects.filter((s) => !s.hidden || String(s.id) === form.subjectId));

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    saving = true;
    error = '';
    fieldErrors = {};
    const studyDays = form.studyDays === '' ? null : Number(form.studyDays);
    const payload: Partial<EventInput> = fromUntis
      ? { studyDays, done: form.done }
      : {
          type: form.type,
          date: form.date,
          title: form.title,
          startTime: form.startTime || null,
          subjectId: form.subjectId ? Number(form.subjectId) : null,
          description: form.description.trim() || null,
          studyDays,
          done: form.done,
        };
    try {
      const saved = event ? await api.updateEvent(event.id, payload) : await api.createEvent(payload as EventInput);
      onSaved(saved);
    } catch (err) {
      error = errorText(err);
      if (err instanceof ApiError) for (const i of err.issues) fieldErrors[i.path] = i.message;
    } finally {
      saving = false;
    }
  }

  async function remove() {
    if (!event || !confirm(`„${event.title}“ wirklich löschen?`)) return;
    try {
      await api.deleteEvent(event.id);
      onDeleted?.();
    } catch (err) {
      error = errorText(err);
    }
  }
</script>

<form class="stack" onsubmit={submit}>
  {#if fromUntis}
    <p class="small muted untis-note">
      Dieser Termin kommt aus Untis. Titel, Datum und Fach werden beim Sync aktualisiert, deshalb kannst du hier nur Lerntage und „erledigt“ ändern.
    </p>
  {/if}

  <fieldset disabled={fromUntis} class="stack">
    <div class="types" role="radiogroup" aria-label="Typ">
      {#each EVENT_TYPES as t (t)}
        <button type="button" class="chip type-{t}" class:active={form.type === t} onclick={() => (form.type = t)} role="radio" aria-checked={form.type === t}>
          <span class="type-dot"></span>{TYPE_LABEL[t]}
        </button>
      {/each}
    </div>

    <label class="field">
      <span>Titel</span>
      <input class="input" bind:value={form.title} required maxlength="200" placeholder="z. B. Mathe-HÜ S. 42" />
      {#if fieldErrors.title}<small class="err">{fieldErrors.title}</small>{/if}
    </label>

    <div class="two">
      <label class="field">
        <span>Datum</span>
        <input class="input" type="date" bind:value={form.date} required />
      </label>
      <label class="field">
        <span>Uhrzeit (optional)</span>
        <input class="input" type="time" bind:value={form.startTime} />
      </label>
    </div>

    <label class="field">
      <span>Fach</span>
      <select class="input" bind:value={form.subjectId}>
        <option value="">– kein Fach –</option>
        {#each visibleSubjects as s (s.id)}
          <option value={String(s.id)}>{s.name}{s.longName ? ` – ${s.longName}` : ''}</option>
        {/each}
      </select>
    </label>

    <label class="field">
      <span>Notiz</span>
      <textarea class="input" bind:value={form.description} maxlength="5000" placeholder="Stoff, Seiten, Kapitel …"></textarea>
    </label>
  </fieldset>

  <label class="field">
    <span>Lerntage (leer = automatisch aus Typ und Schwierigkeit)</span>
    <input class="input" type="number" min="0" max="60" inputmode="numeric" bind:value={form.studyDays} placeholder="automatisch" />
  </label>

  <label class="row check">
    <input type="checkbox" bind:checked={form.done} />
    <span>Erledigt</span>
  </label>

  {#if error}<p class="error-box">{error}</p>{/if}

  <div class="actions">
    {#if event && !fromUntis}
      <button type="button" class="btn danger" onclick={remove}>Löschen</button>
    {/if}
    <span class="spacer"></span>
    <button class="btn primary" disabled={saving}>{saving ? 'Speichere …' : 'Speichern'}</button>
  </div>
</form>

<style>
  fieldset {
    border: none;
    padding: 0;
    margin: 0;
  }
  fieldset:disabled {
    opacity: 0.6;
  }
  .types {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .types .chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .check {
    min-height: 40px;
  }
  .check input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
  .actions {
    display: flex;
    gap: 10px;
  }
  .spacer {
    flex: 1;
  }
  .err {
    color: var(--danger);
  }
  .untis-note {
    margin: 0;
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }
</style>
