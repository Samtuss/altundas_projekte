<!-- Kompakte Liste der Stunden eines Tages, mit Entfall/Vertretung farbig markiert. -->
<script lang="ts">
  import { STATUS_LABEL } from './format';
  import type { Lesson } from './types';

  let { lessons }: { lessons: Lesson[] } = $props();
</script>

{#if lessons.length === 0}
  <p class="empty">Kein Unterricht 🎉</p>
{:else}
  <ul>
    {#each lessons as l (l.id)}
      <li class="status-{l.status}">
        <span class="time">{l.start}<small>{l.end}</small></span>
        <span class="main">
          <strong class:strike={l.status === 'entfall'}>{l.subject?.name ?? '–'}</strong>
          <span class="muted small">
            {l.room ?? ''}
            {#if l.teacher}· {l.teacher}{/if}
            {#if l.originalTeacher}<span class="was">(statt {l.originalTeacher})</span>{/if}
          </span>
          {#if l.info}<span class="info small">{l.info}</span>{/if}
        </span>
        {#if l.status !== 'normal'}
          <span class="tag">{STATUS_LABEL[l.status]}</span>
        {/if}
      </li>
    {/each}
  </ul>
{/if}

<style>
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  li {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    border-left: 3px solid transparent;
  }
  .time {
    display: flex;
    flex-direction: column;
    width: 44px;
    font-variant-numeric: tabular-nums;
    font-size: 0.9rem;
    font-weight: 600;
  }
  .time small {
    color: var(--muted);
    font-weight: 400;
    font-size: 0.75rem;
  }
  .main {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .strike {
    text-decoration: line-through;
    opacity: 0.75;
  }
  .was {
    text-decoration: line-through;
    opacity: 0.8;
  }
  .info {
    color: var(--muted);
    font-style: italic;
  }
  .tag {
    font-size: 0.72rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }
  .status-entfall {
    background: var(--entfall-bg);
    border-left-color: var(--entfall);
  }
  .status-entfall .tag {
    color: var(--entfall);
  }
  .status-vertretung {
    background: var(--vertretung-bg);
    border-left-color: var(--vertretung);
  }
  .status-vertretung .tag {
    color: var(--vertretung);
  }
  .status-geaendert {
    background: var(--geaendert-bg);
    border-left-color: var(--geaendert);
  }
  .status-geaendert .tag {
    color: var(--geaendert);
  }
</style>
