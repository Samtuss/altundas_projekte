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
      <button class="btn ghost icon" onclick={() => (open = false)} aria-label="Schließen"><Icon name="x" /></button>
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
    background: rgba(0, 0, 0, 0.6);
  }
  .sheet {
    background: var(--surface);
    border: 1px solid var(--line);
    border-bottom: none;
    border-radius: var(--r-panel) var(--r-panel) 0 0;
    padding: 8px 20px calc(24px + env(safe-area-inset-bottom));
    max-height: 92dvh;
    overflow-y: auto;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 48px;
    margin-bottom: 8px;
  }
  h2 {
    font-size: 17px;
  }
  @media (prefers-reduced-motion: no-preference) {
    dialog[open] .sheet {
      animation: rise 320ms var(--ease) both;
    }
    @keyframes rise {
      from {
        opacity: 0;
        transform: translateY(12px);
      }
    }
  }
  @media (min-width: 700px) {
    dialog {
      margin: auto;
    }
    .sheet {
      border-radius: var(--r-panel);
      border-bottom: 1px solid var(--line);
      padding-bottom: 24px;
    }
  }
</style>
