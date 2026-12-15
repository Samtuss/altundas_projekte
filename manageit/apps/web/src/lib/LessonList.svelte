<!-- Stunden eines Tages. Entfall/Vertretung/Änderung: dünne Linie links + kurzer Text, sonst ruhig. -->
<script lang="ts">
  import { STATUS_LABEL } from './format';
  import type { Lesson } from './types';

  let { lessons }: { lessons: Lesson[] } = $props();
</script>

{#if lessons.length === 0}
  <p class="empty pad">Kein Unterricht</p>
{:else}
  <ul>
    {#each lessons as l (l.id)}
      <li class="status-{l.status}">
        <span class="time mono">{l.start}<span>{l.end}</span></span>
        <span class="main">
          <span class="subject" class:strike={l.status === 'entfall'}>{l.subject?.name ?? '–'}</span>
          <span class="meta">
            {[l.room, l.teacher].filter(Boolean).join(' · ')}
            {#if l.originalTeacher}<span class="was">statt {l.originalTeacher}</span>{/if}
          </span>
          {#if l.info}<span class="meta info">{l.info}</span>{/if}
        </span>
        {#if l.status !== 'normal'}
          <span class="label">{STATUS_LABEL[l.status]}</span>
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
  }
  li {
    --rule: transparent;
    position: relative;
    display: flex;
    align-items: center;
    gap: 16px;
    min-height: 52px;
    padding: 8px 0 8px 12px;
  }
  li + li {
    border-top: 1px solid var(--line);
  }
  li::before {
    content: '';
    position: absolute;
    left: 0;
    top: 12px;
    bottom: 12px;
    width: 2px;
    border-radius: 1px;
    background: var(--rule);
  }
  .time {
    display: flex;
    flex-direction: column;
    width: 40px;
    flex: none;
    color: var(--text);
    line-height: 16px;
  }
  .time span {
    color: var(--muted);
    font-size: 12px;
  }
  .main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .subject {
    font-weight: 500;
  }
  .meta {
    color: var(--text-2);
    font-size: 13px;
    line-height: 20px;
  }
  .was {
    color: var(--muted);
    text-decoration: line-through;
    margin-left: 4px;
  }
  .info {
    color: var(--muted);
  }
  .label {
    font-size: 12px;
    color: var(--rule);
    white-space: nowrap;
  }
  .status-entfall {
    --rule: var(--entfall);
  }
  .status-entfall .subject,
  .status-entfall .meta {
    color: var(--muted);
  }
  .strike {
    text-decoration: line-through;
  }
  .status-vertretung {
    --rule: var(--vertretung);
  }
  .status-geaendert {
    --rule: var(--geaendert);
  }
  .pad {
    padding: 12px 0;
  }
</style>
