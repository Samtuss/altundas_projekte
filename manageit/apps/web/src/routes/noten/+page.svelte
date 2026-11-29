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
      formError = 'Bitte Fach und Note wählen.';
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

<div class="head">
  <h1>Noten</h1>
  <button class="btn primary" onclick={() => openForm()}><Icon name="plus" size={18} /> Note</button>
</div>

{#if error}<p class="error-box">{error}</p>{/if}

{#if critical.length}
  <div class="card warn-card">
    <strong>⚠ {critical.length === 1 ? '1 Fach braucht' : `${critical.length} Fächer brauchen`} Aufmerksamkeit</strong>
    <ul>
      {#each critical as s (s.subjectId)}
        <li><b>{s.subject?.name}</b> – {s.reason} (Schnitt {fmtAvg(s.average)})</li>
      {/each}
    </ul>
  </div>
{/if}

{#if loading}
  <p class="muted">Lade …</p>
{:else if summary.length === 0}
  <p class="empty">Noch keine Noten. Mit „+ Note“ trägst du die erste ein – dann siehst du hier deinen Schnitt pro Fach.</p>
{:else}
  <div class="stack">
    {#each summary as s (s.subjectId)}
      <section class="card subject status-{s.status}">
        <button class="row top" onclick={() => (open = open === s.subjectId ? null : s.subjectId)} aria-expanded={open === s.subjectId}>
          <span class="avg">{fmtAvg(s.average)}</span>
          <span class="name">
            <strong>{s.subject?.name}</strong>
            <span class="small muted">{s.subject?.longName ?? ''} · {s.count} Note{s.count === 1 ? '' : 'n'}</span>
          </span>
          {#if s.status !== 'gut'}<span class="badge {s.status === 'kritisch' ? 'danger' : 'warn'}">{s.status}</span>{/if}
        </button>
        {#if open === s.subjectId}
          <ul class="grades">
            {#each gradesOf(s.subjectId) as g (g.id)}
              <li>
                <span class="g g{g.grade}">{g.grade}</span>
                <span class="body small">
                  <span>{g.kind ?? 'Note'} · {GRADE_NAME[g.grade]}</span>
                  <span class="muted">{fmtShort(g.date)} · Gewichtung {g.weight.toLocaleString('de-AT')}</span>
                </span>
                <button class="btn ghost icon" onclick={() => remove(g)} aria-label="Note löschen"><Icon name="trash" size={18} /></button>
              </li>
            {/each}
          </ul>
          <button class="btn ghost small add" onclick={() => openForm(s.subjectId)}><Icon name="plus" size={16} /> Note in {s.subject?.name}</button>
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
        <option value="">– wählen –</option>
        {#each subjects.filter((s) => !s.hidden) as s (s.id)}
          <option value={String(s.id)}>{s.name}{s.longName ? ` – ${s.longName}` : ''}</option>
        {/each}
      </select>
    </label>

    <div class="field">
      <span>Note{form.grade ? `: ${GRADE_NAME[form.grade]}` : ''}</span>
      <div class="seg" role="radiogroup" aria-label="Note">
        {#each [1, 2, 3, 4, 5] as n (n)}
          <button type="button" class="g{n}" class:active={form.grade === n} role="radio" aria-checked={form.grade === n} onclick={() => (form.grade = n)}>{n}</button>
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
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 6px 0 14px;
  }
  .warn-card {
    border-color: var(--warn);
    background: var(--vertretung-bg);
    margin-bottom: 14px;
  }
  .warn-card ul {
    margin: 6px 0 0;
    padding-left: 18px;
  }
  .subject {
    padding: 10px 12px;
    border-left: 4px solid var(--ok);
  }
  .subject.status-achtung {
    border-left-color: var(--warn);
  }
  .subject.status-kritisch {
    border-left-color: var(--danger);
  }
  .top {
    width: 100%;
    padding: 4px 0;
    border: none;
    background: none;
    text-align: left;
    cursor: pointer;
    gap: 14px;
  }
  .avg {
    font-size: 1.5rem;
    font-weight: 750;
    font-variant-numeric: tabular-nums;
    min-width: 62px;
  }
  .status-achtung .avg {
    color: var(--warn);
  }
  .status-kritisch .avg {
    color: var(--danger);
  }
  .name {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .grades {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
    border-top: 1px solid var(--border);
  }
  .grades li {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 0;
  }
  .grades li + li {
    border-top: 1px solid var(--border);
  }
  .g {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 9px;
    font-weight: 750;
    background: var(--surface-2);
  }
  .g1,
  .g2 {
    color: var(--ok);
  }
  .g4 {
    color: var(--warn);
  }
  .g5 {
    color: var(--danger);
  }
  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
  }
  .icon {
    min-height: 36px;
    width: 36px;
    padding: 0;
    color: var(--muted);
  }
  .add {
    margin-top: 4px;
    color: var(--accent);
  }
  .seg {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    overflow: hidden;
  }
  .seg button {
    min-height: 44px;
    border: none;
    background: var(--surface-2);
    cursor: pointer;
    font-weight: 700;
    font-size: 1.05rem;
  }
  .seg button + button {
    border-left: 1px solid var(--border);
  }
  .seg button.active {
    background: var(--accent);
    color: var(--accent-contrast);
  }
  .chips.wrap {
    flex-wrap: wrap;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
</style>
