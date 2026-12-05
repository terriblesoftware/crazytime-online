<script lang="ts">
  import { session } from "$app/session.svelte";
  import type { ErrorMessage } from "$protocol/generated/ErrorMessage";
  import { tag } from "$protocol/tagged";
  import { t } from "$i18n/en";

  interface Toast {
    readonly id: number;
    readonly text: string;
  }
  let toasts: Toast[] = $state([]);
  let seen = 0;

  function describe(error: ErrorMessage): string {
    const e = tag(error);
    return e.type === "InvalidSettings" ? t.errors.InvalidSettings(e.value) : t.errors[e.type];
  }

  $effect(() => {
    const last = session.model.lastError;
    if (!last || last.seq === seen) return;
    seen = last.seq;
    // NotInRound / NoCards are expected during play; keep those quiet but still visible
    const toast = { id: last.seq, text: describe(last.error) };
    toasts = [...toasts.slice(-2), toast];
    setTimeout(() => {
      toasts = toasts.filter((x) => x.id !== toast.id);
    }, 3500);
  });
</script>

<div class="toasts" aria-live="polite">
  {#each toasts as toast (toast.id)}
    <div class="toast pix">{toast.text}</div>
  {/each}
</div>

<style>
  .toasts {
    position: fixed;
    left: 50%;
    bottom: 16px;
    transform: translateX(-50%);
    z-index: 80;
    display: grid;
    gap: 8px;
    justify-items: center;
    pointer-events: none;
  }
  .toast {
    padding: 8px 14px;
    font-size: 14px;
    background: #2a1420;
    border-color: #7a3040;
    animation: in 200ms steps(4);
  }
  @keyframes in {
    from {
      transform: translateY(12px);
      opacity: 0;
    }
  }
</style>
