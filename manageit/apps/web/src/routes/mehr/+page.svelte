<!-- Sammelseite für alles, was nicht in die untere Leiste passt. -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { api } from '$lib/api';
  import Icon from '$lib/Icon.svelte';
  import type { AuthStatus } from '$lib/types';

  let auth = $state<AuthStatus | null>(null);
  onMount(async () => (auth = await api.authStatus().catch(() => null)));

  const links = [
    { href: '/fehlstunden', icon: 'absence', title: 'Fehlstunden', text: 'Übersicht pro Fach, Fehltag eintragen, Abwesenheits-Planer' },
    { href: '/faecher', icon: 'book', title: 'Fächer', text: 'Schwierigkeit, Lerntage, max. Fehlstunden, ausblenden' },
    { href: '/kalender', icon: 'link', title: 'Kalender-Abo', text: 'Termine in Google, Apple oder Outlook anzeigen' },
    { href: '/benachrichtigungen', icon: 'bell', title: 'Benachrichtigungen', text: 'Am Abend: was morgen ansteht' },
  ] as const;

  async function logout() {
    await api.logout().catch(() => {});
    // Offline-Kopien der Daten im Browser löschen
    if ('caches' in window) for (const k of await caches.keys()) if (k.startsWith('api')) await caches.delete(k);
    await goto('/login');
  }
</script>

<h1 class="h">Mehr</h1>

<nav class="stack">
  {#each links as l (l.href)}
    <a class="card link" href={l.href}>
      <span class="ic"><Icon name={l.icon} /></span>
      <span class="body">
        <strong>{l.title}</strong>
        <span class="small muted">{l.text}</span>
      </span>
      <Icon name="right" size={18} />
    </a>
  {/each}
</nav>

{#if auth?.required}
  <div class="logout"><button class="btn" onclick={logout}><Icon name="logout" size={18} /> Abmelden</button></div>
{/if}

<style>
  .h {
    margin: 6px 0 16px;
  }
  .link {
    display: flex;
    align-items: center;
    gap: 14px;
    color: inherit;
  }
  .ic {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: var(--surface-2);
    color: var(--accent);
    flex: none;
  }
  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
  }
  .link > :global(svg:last-child) {
    color: var(--muted);
  }
  .logout {
    margin-top: 32px;
    display: flex;
    justify-content: center;
  }
</style>
