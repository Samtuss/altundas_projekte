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

<div class="page-head"><h1>Mehr</h1></div>

<nav class="card list-card">
  {#each links as l (l.href)}
    <a class="list-row link" href={l.href}>
      <span class="ic"><Icon name={l.icon} size={18} /></span>
      <span class="body">
        <span class="title">{l.title}</span>
        <span class="meta">{l.text}</span>
      </span>
      <span class="chev"><Icon name="right" size={16} /></span>
    </a>
  {/each}
</nav>

{#if auth?.required}
  <div class="logout"><button class="btn" onclick={logout}><Icon name="logout" size={16} /> Abmelden</button></div>
{/if}

<style>
  .link {
    min-height: 64px;
    gap: 16px;
  }
  .title {
    font-weight: 500;
  }
  .ic {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 10px;
    background: var(--surface-2);
    color: var(--text-2);
    flex: none;
  }
  .chev {
    color: var(--muted);
    display: inline-flex;
  }
  .logout {
    margin-top: 32px;
    display: flex;
    justify-content: center;
  }
</style>
