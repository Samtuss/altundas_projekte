<!--
  Kleine Inline-Icons (SVG). Inline statt Icon-Bibliothek: keine Abhängigkeit, funktioniert offline.
-->
<script lang="ts">
  type Name =
    | 'home' | 'calendar' | 'list' | 'book' | 'plus' | 'sync' | 'sun' | 'moon' | 'auto' | 'check' | 'x' | 'left' | 'right'
    | 'logout' | 'untis' | 'edit' | 'grade' | 'more' | 'absence' | 'bell' | 'link' | 'trash';
  let { name, size = 18 }: { name: Name; size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  {#if name === 'home'}
    <path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /><path d="M10 21v-6h4v6" />
  {:else if name === 'calendar'}
    <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" /><path d="M3 9.5h18M8 2.5v4M16 2.5v4" />
  {:else if name === 'list'}
    <path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" />
  {:else if name === 'book'}
    <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5Z" /><path d="M4 19a2 2 0 0 1 2-2h13" />
  {:else if name === 'plus'}
    <path d="M12 5v14M5 12h14" />
  {:else if name === 'sync'}
    <path d="M20 11a8 8 0 0 0-14.6-4.4L4 8" /><path d="M4 3v5h5" /><path d="M4 13a8 8 0 0 0 14.6 4.4L20 16" /><path d="M20 21v-5h-5" />
  {:else if name === 'sun'}
    <circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  {:else if name === 'moon'}
    <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" />
  {:else if name === 'auto'}
    <circle cx="12" cy="12" r="9" /><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18" fill="currentColor" />
  {:else if name === 'check'}
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  {:else if name === 'x'}
    <path d="M6 6l12 12M18 6 6 18" />
  {:else if name === 'left'}
    <path d="m15 5-7 7 7 7" />
  {:else if name === 'right'}
    <path d="m9 5 7 7-7 7" />
  {:else if name === 'logout'}
    <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l-5-5 5-5M5 12h11" />
  {:else if name === 'untis'}
    <rect x="4" y="4" width="16" height="16" rx="4" /><path d="M9 8v5a3 3 0 0 0 6 0V8" />
  {:else if name === 'edit'}
    <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
  {:else if name === 'grade'}
    <path d="M12 3 3 8l9 5 9-5-9-5Z" /><path d="M7 10.5V16c2.5 2 7.5 2 10 0v-5.5" />
  {:else if name === 'more'}
    <circle cx="5" cy="12" r="1.6" fill="currentColor" /><circle cx="12" cy="12" r="1.6" fill="currentColor" /><circle cx="19" cy="12" r="1.6" fill="currentColor" />
  {:else if name === 'absence'}
    <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
  {:else if name === 'bell'}
    <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2Z" /><path d="M10 20a2 2 0 0 0 4 0" />
  {:else if name === 'link'}
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  {:else if name === 'trash'}
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
  {/if}
</svg>
