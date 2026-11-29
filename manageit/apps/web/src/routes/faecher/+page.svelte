<!--
  Fächer-Einstellungen: Schwierigkeit, Lerntage, max. Fehlstunden, ausblenden.
  Änderungen werden sofort gespeichert.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { api, errorText } from '$lib/api';
  import Icon from '$lib/Icon.svelte';
  import type { Subject } from '$lib/types';

  let subjects = $state<Subject[]>([]);
  let error = $state('');
  let savedId = $state<number | null>(null);
  let showHidden = $state(false);

  onMount(async () => {
    try {
      subjects = await api.subjects();
    } catch (err) {
      error = errorText(err);
    }
  });

  const visible = $derived(subjects.filter((s) => !s.hidden));
  const hidden = $derived(subjects.filter((s) => s.hidden));

  async function save(s: Subject, patch: Partial<Pick<Subject, 'difficulty' | 'studyDays' | 'maxAbsences' | 'hidden'>>) {
    error = '';
    const before = { ...s };
    Object.assign(s, patch); // sofort anzeigen
    try {
      Object.assign(s, await api.updateSubject(s.id, patch));
      savedId = s.id;
      setTimeout(() => savedId === s.id && (savedId = null), 1500);
    } catch (err) {
      Object.assign(s, before);
      error = `${s.name}: ${errorText(err)}`;
    }
  }

  /** Zahlenfeld → Zahl oder null (leer = automatisch / keine Grenze) */
  const num = (v: string) => (v.trim() === '' ? null : Math.max(0, Math.round(Number(v))));

  const DIFF_LABEL = ['', 'sehr leicht', 'leicht', 'mittel', 'schwer', 'sehr schwer'];

</script>

<h1 class="h">Fächer</h1>
<p class="small muted intro">
  Die Schwierigkeit bestimmt, wie früh du lernen solltest (1 = 60 %, 5 = 140 % der Standard-Lerntage). „Lerntage“ überschreibt das für Tests und Schularbeiten.
</p>

{#if error}<p class="error-box">{error}</p>{/if}

<div class="stack">
  {#each visible as s (s.id)}
    {@render subjectCard(s)}
  {/each}
</div>

{#if hidden.length}
  <button class="btn ghost small toggle" onclick={() => (showHidden = !showHidden)}>
    {showHidden ? 'Ausgeblendete verbergen' : `${hidden.length} ausgeblendete Fächer anzeigen`}
  </button>
  {#if showHidden}
    <div class="stack">
      {#each hidden as s (s.id)}
        {@render subjectCard(s)}
      {/each}
    </div>
  {/if}
{/if}


{#snippet subjectCard(s: Subject)}
  <section class="card subject" class:is-hidden={s.hidden}>
    <div class="row top">
      <div class="name">
        <strong>{s.name}</strong>
        {#if s.longName}<span class="small muted">{s.longName}</span>{/if}
      </div>
      {#if savedId === s.id}<span class="saved small"><Icon name="check" size={14} /> gespeichert</span>{/if}
    </div>

    <div class="field">
      <span>Schwierigkeit: <b>{DIFF_LABEL[s.difficulty]}</b></span>
      <div class="seg" role="radiogroup" aria-label="Schwierigkeit {s.name}">
        {#each [1, 2, 3, 4, 5] as d (d)}
          <button class:active={s.difficulty === d} role="radio" aria-checked={s.difficulty === d} onclick={() => save(s, { difficulty: d })}>{d}</button>
        {/each}
      </div>
    </div>

    <div class="two">
      <label class="field">
        <span>Lerntage</span>
        <input
          class="input"
          type="number"
          min="0"
          max="60"
          inputmode="numeric"
          placeholder="auto"
          value={s.studyDays ?? ''}
          onchange={(e) => save(s, { studyDays: num(e.currentTarget.value) })}
        />
      </label>
      <label class="field">
        <span>Max. Fehlstunden</span>
        <input
          class="input"
          type="number"
          min="0"
          max="1000"
          inputmode="numeric"
          placeholder="keine"
          value={s.maxAbsences ?? ''}
          onchange={(e) => save(s, { maxAbsences: num(e.currentTarget.value) })}
        />
      </label>
    </div>

    <label class="row small hide-toggle">
      <input type="checkbox" checked={s.hidden} onchange={(e) => save(s, { hidden: e.currentTarget.checked })} />
      Ausblenden (kein Pflichtfach, z. B. Lernwerkstatt)
    </label>
  </section>
{/snippet}

<style>
  .h {
    margin-top: 6px;
  }
  .intro {
    margin: 6px 0 16px;
  }
  .subject {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .subject.is-hidden {
    opacity: 0.7;
  }
  .top {
    justify-content: space-between;
  }
  .name {
    display: flex;
    flex-direction: column;
  }
  .saved {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--ok);
  }
  .seg {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    overflow: hidden;
  }
  .seg button {
    min-height: 40px;
    border: none;
    background: var(--surface-2);
    cursor: pointer;
    font-weight: 600;
  }
  .seg button + button {
    border-left: 1px solid var(--border);
  }
  .seg button.active {
    background: var(--accent);
    color: var(--accent-contrast);
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .hide-toggle {
    color: var(--muted);
  }
  .hide-toggle input {
    accent-color: var(--accent);
  }
  .toggle {
    margin: 16px 0 10px;
    color: var(--accent);
  }
</style>
