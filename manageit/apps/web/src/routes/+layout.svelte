<!--
  Grundgerüst jeder Seite: Kopfzeile + Inhalt + Navigation.
  Handy: Navigation unten (mit dem Daumen erreichbar). Breiter Bildschirm: links.
-->
<script lang="ts">
  import '@fontsource-variable/geist';
  import '@fontsource-variable/geist-mono';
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
      <a class="brand" href="/">ManageIT</a>
      {#each nav as item (item.href)}
        <a href={item.href} class="nav-item" class:active={isActive(item.href)} aria-current={isActive(item.href) ? 'page' : undefined}>
          <Icon name={item.icon} size={20} />
          <span>{item.label}</span>
        </a>
      {/each}
    </nav>

    <main>
      <header class="top">
        <a class="brand-mobile" href="/">ManageIT</a>
        <button class="btn ghost icon" onclick={cycleTheme} title={themeLabel} aria-label={themeLabel}>
          <Icon name={themeIcon} size={18} />
        </button>
      </header>
      <div class="enter">
        {@render children()}
      </div>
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
    padding: 0 16px calc(var(--nav-h) + 32px + env(safe-area-inset-bottom));
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 56px;
    padding-top: env(safe-area-inset-top);
  }
  .brand-mobile,
  .brand {
    font-weight: 600;
    font-size: 16px;
    letter-spacing: -0.01em;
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
    padding: 0 4px env(safe-area-inset-bottom);
    background: color-mix(in srgb, var(--deep) 92%, transparent);
    backdrop-filter: blur(12px);
    border-top: 1px solid var(--line);
  }
  .nav .brand {
    display: none;
  }
  .nav-item {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    color: var(--muted);
    font-size: 11px;
    line-height: 16px;
    transition: color 150ms var(--ease);
  }
  .nav-item:hover {
    color: var(--text-2);
  }
  .nav-item.active {
    color: var(--text);
  }
  .nav-item.active :global(svg) {
    color: var(--accent-text);
  }

  /* Breiter Bildschirm: Navigation links */
  @media (min-width: 900px) {
    .nav {
      top: 0;
      right: auto;
      width: 240px;
      height: auto;
      flex-direction: column;
      justify-content: flex-start;
      gap: 2px;
      padding: 16px 12px;
      border-top: none;
      border-right: 1px solid var(--line);
      background: var(--deep);
      backdrop-filter: none;
    }
    .nav .brand {
      display: block;
      padding: 8px 12px 24px;
    }
    .nav-item {
      flex: none;
      flex-direction: row;
      justify-content: flex-start;
      gap: 12px;
      height: 36px;
      padding: 0 12px;
      border-radius: 8px;
      font-size: 14px;
      color: var(--text-2);
      transition:
        background-color 150ms var(--ease),
        color 150ms var(--ease);
    }
    .nav-item:hover {
      background: var(--surface);
      color: var(--text);
    }
    .nav-item.active {
      background: var(--surface-2);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
    }
    main {
      margin-left: max(240px, calc((100vw - 760px) / 2));
      padding: 0 32px 48px;
    }
    .brand-mobile {
      visibility: hidden;
    }
  }
</style>
