<!--
  Grundgerüst jeder Seite: Kopfzeile + Inhalt + Navigation.
  Handy: Navigation unten (mit dem Daumen erreichbar). Breiter Bildschirm: links.
-->
<script lang="ts">
  import '../app.css';
  import { page } from '$app/state';
  import Icon from '$lib/Icon.svelte';
  import { cycleTheme, theme } from '$lib/theme.svelte';

  let { children } = $props();

  const nav = [
    { href: '/', label: 'Heute', icon: 'home' },
    { href: '/stundenplan', label: 'Stundenplan', icon: 'calendar' },
    { href: '/termine', label: 'Termine', icon: 'list' },
    { href: '/noten', label: 'Noten', icon: 'grade' },
    { href: '/mehr', label: 'Mehr', icon: 'more' },
  ] as const;

  // Diese Seiten erreicht man über "Mehr" → dort soll "Mehr" markiert sein
  const MORE_PAGES = ['/mehr', '/faecher', '/fehlstunden', '/kalender', '/benachrichtigungen'];
  const isActive = (href: string) =>
    href === '/'
      ? page.url.pathname === '/'
      : href === '/mehr'
        ? MORE_PAGES.some((p) => page.url.pathname.startsWith(p))
        : page.url.pathname.startsWith(href);
  const isLogin = $derived(page.url.pathname === '/login');
  const themeIcon = $derived(theme.value === 'auto' ? 'auto' : theme.value === 'dark' ? 'moon' : 'sun');
  const themeLabel = $derived(
    theme.value === 'auto' ? 'Farbschema: automatisch' : theme.value === 'dark' ? 'Farbschema: dunkel' : 'Farbschema: hell',
  );
</script>

{#if isLogin}
  {@render children()}
{:else}
  <div class="shell">
    <nav class="nav" aria-label="Hauptnavigation">
      <div class="brand">ManageIT</div>
      {#each nav as item (item.href)}
        <a href={item.href} class:active={isActive(item.href)} aria-current={isActive(item.href) ? 'page' : undefined}>
          <Icon name={item.icon} />
          <span>{item.label}</span>
        </a>
      {/each}
    </nav>

    <main>
      <header class="top">
        <div class="brand-mobile">ManageIT</div>
        <button class="btn ghost icon-btn" onclick={cycleTheme} title={themeLabel} aria-label={themeLabel}>
          <Icon name={themeIcon} />
        </button>
      </header>
      {@render children()}
    </main>
  </div>
{/if}

<style>
  .shell {
    min-height: 100dvh;
  }
  main {
    max-width: 760px;
    margin: 0 auto;
    padding: 0 16px calc(var(--nav-h) + 24px + env(safe-area-inset-bottom));
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: calc(10px + env(safe-area-inset-top)) 0 4px;
  }
  .brand-mobile {
    font-weight: 750;
    letter-spacing: -0.01em;
    color: var(--accent);
  }
  .icon-btn {
    min-height: 40px;
    width: 40px;
    padding: 0;
    color: var(--muted);
  }

  /* Navigation unten (Handy) */
  .nav {
    position: fixed;
    z-index: 10;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    justify-content: space-around;
    height: calc(var(--nav-h) + env(safe-area-inset-bottom));
    padding-bottom: env(safe-area-inset-bottom);
    background: color-mix(in srgb, var(--surface) 92%, transparent);
    backdrop-filter: blur(12px);
    border-top: 1px solid var(--border);
  }
  .nav .brand {
    display: none;
  }
  .nav a {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    color: var(--muted);
    font-size: 0.72rem;
    font-weight: 550;
  }
  .nav a.active {
    color: var(--accent);
  }

  /* Breiter Bildschirm: Navigation links */
  @media (min-width: 900px) {
    .nav {
      top: 0;
      right: auto;
      width: 220px;
      height: auto;
      flex-direction: column;
      justify-content: flex-start;
      gap: 4px;
      padding: 20px 12px;
      border-top: none;
      border-right: 1px solid var(--border);
    }
    .nav .brand {
      display: block;
      font-weight: 750;
      font-size: 1.2rem;
      color: var(--accent);
      padding: 0 12px 16px;
    }
    .nav a {
      flex: none;
      flex-direction: row;
      justify-content: flex-start;
      gap: 12px;
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      font-size: 0.95rem;
    }
    .nav a.active {
      background: var(--surface-2);
    }
    main {
      margin-left: max(220px, calc((100vw - 760px) / 2));
      padding-bottom: 40px;
    }
    .brand-mobile {
      visibility: hidden;
    }
  }
</style>
