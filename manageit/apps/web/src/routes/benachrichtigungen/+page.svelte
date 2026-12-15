<!--
  Push-Benachrichtigungen an diesem Gerät ein-/ausschalten.
  Jedes Gerät (Handy, Laptop …) meldet sich einzeln an.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { api, errorText } from '$lib/api';
  import Icon from '$lib/Icon.svelte';
  import type { PushStatus } from '$lib/types';

  let status = $state<PushStatus | null>(null);
  let subscribed = $state(false);
  let permission = $state<NotificationPermission | 'unsupported'>('default');
  let busy = $state(false);
  let message = $state('');
  let error = $state('');

  const supported = typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const isIos = /iPhone|iPad/.test(navigator.userAgent);
  const isStandalone = matchMedia('(display-mode: standalone)').matches;

  /** Der öffentliche Schlüssel kommt als Base64url-Text, der Browser will Bytes */
  function keyToBytes(base64url: string): Uint8Array<ArrayBuffer> {
    const base64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(base64);
    const bytes = new Uint8Array(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  async function refresh() {
    try {
      status = await api.pushStatus();
      if (!supported) {
        permission = 'unsupported';
        return;
      }
      permission = Notification.permission;
      const reg = await navigator.serviceWorker.getRegistration();
      subscribed = Boolean(await reg?.pushManager.getSubscription());
    } catch (err) {
      error = errorText(err);
    }
  }
  onMount(refresh);

  async function enable() {
    busy = true;
    error = '';
    message = '';
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') throw new Error('Benachrichtigungen wurden nicht erlaubt. Du kannst das in den Browser-Einstellungen ändern.');
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(status!.publicKey) }));
      await api.pushSubscribe(sub.toJSON());
      message = 'Aktiviert. Tipp auf „Test senden“, um es auszuprobieren';
    } catch (err) {
      error = errorText(err);
    } finally {
      busy = false;
      await refresh();
    }
  }

  async function disable() {
    busy = true;
    error = '';
    try {
      const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
      if (sub) {
        await api.pushUnsubscribe(sub.endpoint);
        await sub.unsubscribe();
      }
      message = 'Für dieses Gerät ausgeschaltet';
    } catch (err) {
      error = errorText(err);
    } finally {
      busy = false;
      await refresh();
    }
  }

  async function test() {
    busy = true;
    error = '';
    try {
      const r = await api.pushTest();
      message = r.sent ? `Gesendet an ${r.sent} Gerät(e)` : 'Kein Gerät angemeldet';
    } catch (err) {
      error = errorText(err);
    } finally {
      busy = false;
    }
  }
</script>

<div class="page-head"><h1>Benachrichtigungen</h1></div>
<p class="small secondary intro">
  Jeden Abend ab <span class="num">{status?.notifyTime ?? '19:00'}</span> eine Zusammenfassung: Prüfungen und fällige HÜs morgen, wie viele Stunden, was entfällt
  oder vertreten wird, und womit du lernen solltest. Ist morgen nichts los, kommt nichts
</p>

{#if error}<p class="error-box">{error}</p>{/if}
{#if message}<p class="note-box msg">{message}</p>{/if}

{#if !supported}
  <div class="card small">
    Dieser Browser unterstützt keine Push-Benachrichtigungen.
    {#if isIos && !isStandalone}<br />Auf dem iPhone geht es nur, wenn ManageIT über „Zum Home-Bildschirm“ installiert ist (iOS 16.4 oder neuer).{/if}
  </div>
{:else}
  <div class="card stack">
    <div class="row between">
      <span>
        <span class="device">Dieses Gerät</span>
        <span class="small secondary">
          {#if permission === 'denied'}Im Browser blockiert – in den Website-Einstellungen erlauben.
          {:else if subscribed}Bekommt Benachrichtigungen
          {:else}Aus{/if}
        </span>
      </span>
      {#if subscribed}
        <button class="btn" onclick={disable} disabled={busy}>Ausschalten</button>
      {:else}
        <button class="btn primary" onclick={enable} disabled={busy || permission === 'denied'}><Icon name="bell" size={16} /> Einschalten</button>
      {/if}
    </div>
    {#if status}
      <p class="small muted">Insgesamt angemeldet: {status.devices} Gerät(e){status.lastSentDate ? ` · zuletzt gesendet am ${status.lastSentDate}` : ''}</p>
    {/if}
    <button class="btn" onclick={test} disabled={busy || !status?.devices}>Test senden</button>
  </div>
  {#if isIos && !isStandalone}
    <p class="small muted hint">iPhone: Benachrichtigungen funktionieren nur in der installierten App (Teilen → „Zum Home-Bildschirm“).</p>
  {/if}
{/if}

<p class="small muted hint">Die Uhrzeit stellst du mit <code>NOTIFY_TIME</code> in der .env ein. Der PC mit dem Server muss laufen.</p>

<style>
  .intro {
    margin: -12px 0 24px;
    max-width: 36rem;
  }
  .between {
    justify-content: space-between;
    align-items: center;
  }
  .between > span {
    display: flex;
    flex-direction: column;
  }
  .device {
    font-weight: 500;
  }
  .stack p {
    margin: 0;
  }
  .msg {
    margin: 0 0 16px;
  }
  .hint {
    margin: 16px 0 0;
  }
</style>
