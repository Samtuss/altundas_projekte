<!-- Anmeldung mit dem App-Passwort (APP_PASSWORD in der .env). -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { api, errorText } from '$lib/api';

  let password = $state('');
  let error = $state('');
  let busy = $state(false);

  onMount(async () => {
    // Kein Passwort eingerichtet oder schon angemeldet → direkt zur App
    const s = await api.authStatus().catch(() => null);
    if (s && (!s.required || s.loggedIn)) goto('/');
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    try {
      await api.login(password);
      await goto('/');
    } catch (err) {
      error = errorText(err);
      password = '';
    } finally {
      busy = false;
    }
  }
</script>

<main>
  <form class="card stack" onsubmit={submit}>
    <img src="/icon.svg" alt="" width="48" height="48" />
    <div class="intro">
      <h1>ManageIT</h1>
      <p class="small secondary">Stundenplan, Prüfungen und dein Lernplan</p>
    </div>
    <label class="field">
      <span>App-Passwort</span>
      <!-- svelte-ignore a11y_autofocus -->
      <input class="input" type="password" bind:value={password} autocomplete="current-password" required autofocus />
    </label>
    {#if error}<p class="error-box">{error}</p>{/if}
    <button class="btn primary" disabled={busy}>{busy ? 'Prüfe …' : 'Anmelden'}</button>
  </form>
</main>

<style>
  main {
    min-height: 100dvh;
    display: grid;
    place-items: center;
    padding: 16px;
  }
  form {
    width: 100%;
    max-width: 360px;
    gap: 20px;
    padding: 32px 24px 24px;
    border-radius: var(--r-panel);
  }
  img {
    border-radius: 12px;
  }
  .intro p {
    margin: 4px 0 0;
  }
</style>
