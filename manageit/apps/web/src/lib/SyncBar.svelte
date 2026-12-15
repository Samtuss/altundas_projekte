<!-- Wann zuletzt mit Untis abgeglichen wurde, und "Aktualisieren". -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { api, ApiError, errorText } from './api';
  import { ago } from './format';
  import Icon from './Icon.svelte';
  import type { SyncStatus } from './types';

  let { onSynced }: { onSynced?: () => void } = $props();

  let status = $state<SyncStatus | null>(null);
  let busy = $state(false);
  let note = $state('');

  const load = async () => {
    try {
      status = await api.syncStatus();
    } catch {
      status = null;
    }
  };
  onMount(load);

  async function syncNow() {
    busy = true;
    note = '';
    try {
      await api.sync();
      onSynced?.();
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        const next = (await api.syncStatus()).nextAllowedAt;
        note = next
          ? `Untis wird höchstens stündlich abgefragt, wieder ab ${new Date(next).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' })}`
          : err.message;
      } else note = errorText(err);
    } finally {
      busy = false;
      await load();
    }
  }
</script>

{#if status}
  <div class="sync">
    {#if !status.configured}
      <span class="small muted">Untis ist nicht verbunden, prüf die .env</span>
    {:else}
      <span class="small secondary row">
        {#if status.lastRun?.status === 'error'}
          <span class="dot err"></span> Letzter Abgleich fehlgeschlagen
        {:else if status.lastSuccessAt}
          <span class="dot ok"></span> Untis-Stand {ago(status.lastSuccessAt)}
        {:else}
          Noch nie abgeglichen
        {/if}
      </span>
      <button class="btn ghost" onclick={syncNow} disabled={busy}>
        <span class:spin={busy}><Icon name="sync" size={16} /></span> Aktualisieren
      </button>
    {/if}
  </div>
  {#if note}<p class="small muted note">{note}</p>{/if}
  {#if status.lastRun?.status === 'error' && status.lastRun.message}
    <p class="small muted note">{status.lastRun.message}</p>
  {/if}
{/if}

<style>
  .sync {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-top: 16px;
    border-top: 1px solid var(--line);
  }
  .sync .btn {
    min-height: 32px;
    padding: 0 8px;
    font-size: 13px;
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }
  .dot.ok {
    background: var(--pos);
  }
  .dot.err {
    background: var(--neg);
  }
  .note {
    margin: 4px 0 0;
  }
  .spin {
    display: inline-flex;
    animation: spin 1s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
