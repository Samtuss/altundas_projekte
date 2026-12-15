<!--
  Noten: Schnitt pro Fach (gewichtet), Warnung bei kritischen Fächern, Noten eintragen.
  Österreich: 1 = Sehr gut … 5 = Nicht genügend.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { api, errorText } from '$lib/api';
  import { fmtShort, todayIso } from '$lib/format';
  import Icon from '$lib/Icon.svelte';
  import Sheet from '$lib/Sheet.svelte';
  import type { GradeRow, GradeSummary, Subject } from '$lib/types';

  const GRADE_NAME = ['', 'Sehr gut', 'Gut', 'Befriedigend', 'Genügend', 'Nicht genügend'];
  // Typische Gewichtungen – du kannst sie beim Eintragen ändern
  const KINDS = [
    { kind: 'Schularbeit', weight: 2 },
    { kind: 'Test', weight: 1 },
    { kind: 'Mitarbeit', weight: 0.5 },
    { kind: 'Sonstiges', weight: 1 },
  ];
  const STATUS_LABEL = { gut: '', achtung: 'Achtung', kritisch: 'Kritisch' } as const;

  let summary = $state<GradeSummary[]>([]);
  let grades = $state<GradeRow[]>([]);
  let subjects = $state<Subject[]>([]);
  let open = $state<number | null>(null);
  let error = $state('');
  let loading = $state(true);

  let formOpen = $state(false);
  let form = $state({ subjectId: '', grade: 0, kind: 'Test', weight: 1, date: todayIso() });
  let saving = $state(false);
  let formError = $state('');

  async function load() {
    try {
      [summary, grades, subjects] = await Promise.all([api.gradeSummary(), api.grades(), api.subjects()]);
    } catch (err) {
      error = errorText(err);
    } finally {
      loading = false;
    }
  }
  onMount(load);

  const critical = $derived(summary.filter((s) => s.status !== 'gut'));
  const gradesOf = (subjectId: number) => grades.filter((g) => g.subjectId === subjectId);
  const fmtAvg = (n: number) => n.toLocaleString('de-AT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function openForm(subjectId?: number) {
    form = { subjectId: subjectId ? String(subjectId) : '', grade: 0, kind: 'Test', weight: 1, date: todayIso() };
    formError = '';
    formOpen = true;
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (!form.subjectId || !form.grade) {
      formError = 'Bitte Fach und Note wählen';
      return;
    }
    saving = true;
    formError = '';
    try {
      await api.createGrade({ subjectId: Number(form.subjectId), grade: form.grade, weight: Number(form.weight), date: form.date, kind: form.kind });
      formOpen = false;
      open = Number(form.subjectId);
      await load();
    } catch (err) {
      formError = errorText(err);
    } finally {
      saving = false;
    }
  }

  async function remove(g: GradeRow) {
    if (!confirm(`${g.grade}er (${g.kind ?? 'Note'}) vom ${fmtShort(g.date)} löschen?`)) return;
    try {
      await api.deleteGrade(g.id);
      await load();
    } catch (err) {
      error = errorText(err);
    }
  }
</script>

<div class="page-head">
  <h1>Noten</h1>
  <button class="btn primary" onclick={() => openForm()}><Icon name="plus" size={16} /> Note</button>
</div>

{#if error}<p class="error-box">{error}</p>{/if}

{#if critical.length}
  <div class="card alert">
    <span class="row"><span class="dot"></span>{critical.length === 1 ? '1 Fach braucht Aufmerksamkeit' : `${critical.length} Fächer brauchen Aufmerksamkeit`}</span>
    <ul>
      {#each critical as s (s.subjectId)}
        <li><span class="name">{s.subject?.name}</span> · {s.reason}, Schnitt <span class="num">{fmtAvg(s.average)}</span></li>
      {/each}
    </ul>
  </div>
{/if}

{#if loading}
  <p class="empty">Lade …</p>
{:else if summary.length === 0}
  <p class="empty">Noch keine Noten. Mit „Note“ trägst du die erste ein, dann siehst du hier deinen Schnitt pro Fach.</p>
{:else}
  <div class="card list-card">
    {#each summary as s (s.subjectId)}
      <section class="subject status-{s.status}">
        <button class="head-row" onclick={() => (open = open === s.subjectId ? null : s.subjectId)} aria-expanded={open === s.subjectId}>
          <span class="avg num">{fmtAvg(s.average)}</span>
          <span class="body">
            <span class="title">{s.subject?.name}</span>
            <span class="meta">{s.subject?.longName ?? ''} · {s.count} {s.count === 1 ? 'Note' : 'Noten'}</span>
          </span>
          {#if s.status !== 'gut'}<span class="status {s.status === 'kritisch' ? 'neg' : 'warn'}">{STATUS_LABEL[s.status]}</span>{/if}
        </button>
        {#if open === s.subjectId}
          <ul class="grades">
            {#each gradesOf(s.subjectId) as g (g.id)}
              <li>
                <span class="g num g{g.grade}">{g.grade}</span>
                <span class="body">
                  <span>{g.kind ?? 'Note'} · {GRADE_NAME[g.grade]}</span>
                  <span class="meta"><span class="num">{fmtShort(g.date)}</span> · Gewichtung <span class="num">{g.weight.toLocaleString('de-AT')}</span></span>
                </span>
                <button class="btn ghost icon" onclick={() => remove(g)} aria-label="Note löschen"><Icon name="trash" size={16} /></button>
              </li>
            {/each}
          </ul>
          <button class="btn ghost add" onclick={() => openForm(s.subjectId)}><Icon name="plus" size={16} /> Note in {s.subject?.name}</button>
        {/if}
      </section>
    {/each}
  </div>
{/if}

<Sheet bind:open={formOpen} title="Note eintragen">
  <form class="stack" onsubmit={save}>
    <label class="field">
      <span>Fach</span>
      <select class="input" bind:value={form.subjectId} required>
        <option value="">Fach wählen</option>
        {#each subjects.filter((s) => !s.hidden) as s (s.id)}
          <option value={String(s.id)}>{s.name}{s.longName ? ` – ${s.longName}` : ''}</option>
        {/each}
      </select>
    </label>

    <div class="field">
      <span>Note{form.grade ? ` · ${GRADE_NAME[form.grade]}` : ''}</span>
      <div class="seg" role="radiogroup" aria-label="Note">
        {#each [1, 2, 3, 4, 5] as n (n)}
          <button type="button" class:active={form.grade === n} role="radio" aria-checked={form.grade === n} onclick={() => (form.grade = n)}>{n}</button>
        {/each}
      </div>
    </div>

    <div class="field">
      <span>Art</span>
      <div class="chips wrap">
        {#each KINDS as k (k.kind)}
          <button type="button" class="chip" class:active={form.kind === k.kind} onclick={() => ((form.kind = k.kind), (form.weight = k.weight))}>{k.kind}</button>
        {/each}
      </div>
    </div>

    <div class="two">
      <label class="field">
        <span>Gewichtung</span>
        <input class="input" type="number" min="0.1" max="10" step="0.5" bind:value={form.weight} required />
      </label>
      <label class="field">
        <span>Datum</span>
        <input class="input" type="date" bind:value={form.date} required />
      </label>
    </div>

    {#if formError}<p class="error-box">{formError}</p>{/if}
    <button class="btn primary" disabled={saving}>{saving ? 'Speichere …' : 'Speichern'}</button>
  </form>
</Sheet>

<style>
  .alert {
    margin-bottom: 24px;
    font-size: 14px;
  }
  .alert .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--neg);
  }
  .alert ul {
    margin: 8px 0 0;
    padding-left: 16px;
    color: var(--text-2);
    font-size: 13px;
  }
  .alert .name {
    color: var(--text);
  }
  .subject + .subject {
    border-top: 1px solid var(--line);
  }
  .head-row {
    display: flex;
    align-items: center;
    gap: 16px;
    width: 100%;
    min-height: 64px;
    padding: 8px 0;
    border: none;
    background: none;
    text-align: left;
    cursor: pointer;
  }
  .avg {
    font-size: 24px;
    line-height: 1;
    font-weight: 500;
    width: 64px;
    flex: none;
    color: var(--text);
  }
  .status-achtung .avg {
    color: var(--warn);
  }
  .status-kritisch .avg {
    color: var(--neg);
  }
  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .title {
    font-weight: 500;
  }
  .meta {
    color: var(--text-2);
    font-size: 13px;
    line-height: 20px;
  }
  .grades {
    list-style: none;
    margin: 0 0 0 80px;
    padding: 0;
  }
  .grades li {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 48px;
    border-top: 1px solid var(--line);
    font-size: 14px;
  }
  .g {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 6px;
    background: var(--surface-2);
    font-size: 14px;
    flex: none;
  }
  .g4 {
    color: var(--warn);
  }
  .g5 {
    color: var(--neg);
  }
  .add {
    margin: 0 0 12px 72px;
  }
  .chips.wrap {
    flex-wrap: wrap;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  @media (max-width: 420px) {
    .grades {
      margin-left: 0;
    }
    .add {
      margin-left: -8px;
    }
  }
</style>
