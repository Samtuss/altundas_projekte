<!-- iCal-Abo: Termine (und Lernstarts) in Google/Apple/Outlook-Kalender anzeigen. -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { api, errorText } from '$lib/api';
  import Icon from '$lib/Icon.svelte';

  let path = $state('');
  let withStudy = $state(true);
  let copied = $state(false);
  let error = $state('');

  onMount(async () => {
    try {
      path = (await api.calendar()).path;
    } catch (err) {
      error = errorText(err);
    }
  });

  const url = $derived(path ? `${location.origin}${path}${withStudy ? '' : '?lernen=0'}` : '');
  // webcal:// öffnet auf iPhone/Mac direkt den Kalender-Dialog
  const webcal = $derived(url.replace(/^https?:/, 'webcal:'));
  const isLocal = $derived(['localhost', '127.0.0.1'].includes(location.hostname));

  async function copy() {
    await navigator.clipboard.writeText(url);
    copied = true;
    setTimeout(() => (copied = false), 1500);
  }

  async function rotate() {
    if (!confirm('Neuen Link erzeugen? Kalender, die den alten Link abonniert haben, bekommen dann keine Updates mehr.')) return;
    try {
      path = (await api.rotateCalendar()).path;
    } catch (err) {
      error = errorText(err);
    }
  }
</script>

<div class="page-head"><h1>Kalender-Abo</h1></div>
<p class="small secondary intro">
  Abonniere deine Tests, Schularbeiten und HÜs in deinem Kalender. Änderungen aus Untis kommen automatisch nach
</p>

{#if error}<p class="error-box">{error}</p>{/if}

{#if path}
  <div class="card stack">
    <label class="check">
      <input type="checkbox" bind:checked={withStudy} />
      <span>Lernstarts als Ganztages-Einträge</span>
    </label>
    <code class="url mono">{url}</code>
    <div class="actions">
      <button class="btn primary" onclick={copy}><Icon name={copied ? 'check' : 'link'} size={16} /> {copied ? 'Kopiert' : 'Link kopieren'}</button>
      <a class="btn" href={webcal}>In Kalender öffnen</a>
      <a class="btn" href={url} download="manageit.ics">.ics herunterladen</a>
    </div>
  </div>

  <div class="section-title"><h2>So geht's</h2></div>
  <div class="card stack small secondary">
    <p><span class="lead">iPhone und Mac</span> „In Kalender öffnen“ tippen → Abonnieren. Oder: Einstellungen → Kalender → Accounts → Abonnierten Kalender hinzufügen → Link einfügen.</p>
    <p><span class="lead">Google Kalender</span> calendar.google.com → „Weitere Kalender“ (+) → „Per URL“ → Link einfügen. Google aktualisiert nur alle paar Stunden.</p>
    <p><span class="lead">Outlook</span> Kalender hinzufügen → „Aus dem Internet abonnieren“ → Link einfügen.</p>
    {#if isLocal}
      <p class="note-box">Du nutzt gerade <code>localhost</code> – dieser Link funktioniert nur auf diesem PC. Öffne ManageIT über deine Tailscale-Adresse, dann bekommst du einen Link fürs Handy.
        Google kann private Adressen gar nicht abrufen – dort hilft nur „.ics herunterladen“ und importieren (ohne automatische Updates).</p>
    {/if}
  </div>

  <div class="section-title"><h2>Sicherheit</h2></div>
  <div class="card stack small secondary">
    <p>Der Link enthält einen geheimen Schlüssel: Wer ihn kennt, sieht deine Termine (sonst nichts). Nicht weitergeben. Falls doch passiert: neuen Link erzeugen.</p>
    <button class="btn danger" onclick={rotate}>Neuen Link erzeugen</button>
  </div>
{/if}

<style>
  .intro {
    margin: -12px 0 24px;
    max-width: 36rem;
  }
  .url {
    display: block;
    padding: 12px;
    border-radius: var(--r-control);
    background: var(--surface-2);
    font-size: 12px;
    line-height: 16px;
    color: var(--text-2);
    word-break: break-all;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .stack p {
    margin: 0;
  }
  .lead {
    display: block;
    color: var(--text);
    font-weight: 500;
  }
</style>
