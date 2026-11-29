<!--
  Bottom-Sheet / Dialog auf Basis des nativen <dialog>-Elements.
  Vorteile: Fokus-Falle, Escape zum Schließen und Barrierefreiheit gibt's vom Browser gratis.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  let { open = $bindable(false), title, children }: { open: boolean; title: string; children: Snippet } = $props();
  let dialog: HTMLDialogElement;

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });
</script>

<dialog
  bind:this={dialog}
  onclose={() => (open = false)}
  onclick={(e) => {
    if (e.target === dialog) open = false; // Klick auf den abgedunkelten Hintergrund
  }}
>
  <div class="sheet">
    <header>
      <h2>{title}</h2>
      <button class="btn ghost close" onclick={() => (open = false)} aria-label="Schließen"><Icon name="x" /></button>
    </header>
    {#if open}{@render children()}{/if}
  </div>
</dialog>

<style>
  dialog {
    border: none;
    padding: 0;
    background: transparent;
    color: inherit;
    width: 100%;
    max-width: 520px;
    max-height: 92dvh;
    margin: auto auto 0;
  }
  dialog::backdrop {
    background: rgba(0, 0, 0, 0.55);
  }
  .sheet {
    background: var(--surface);
    border: 1px solid var(--border);
    border-bottom: none;
    border-radius: 20px 20px 0 0;
    padding: 16px 16px calc(20px + env(safe-area-inset-bottom));
    max-height: 92dvh;
    overflow-y: auto;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }
  .close {
    min-height: 36px;
    width: 36px;
    padding: 0;
  }
  @media (min-width: 700px) {
    dialog {
      margin: auto;
    }
    .sheet {
      border-radius: 20px;
      border-bottom: 1px solid var(--border);
    }
  }
</style>
