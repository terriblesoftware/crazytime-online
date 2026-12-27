<script lang="ts">
  import type { JudgeList } from "$protocol/generated/judge/JudgeList";
  import type { ErrorReason } from "$protocol/generated/ErrorReason";
  import { t } from "$i18n/en";
  import { j } from "$i18n/judge";
  import { groupsOf, inTab, type Group, type Tab } from "./steps";

  let {
    list,
    tab = $bindable(),
    chosen,
    open,
  }: { list: JudgeList; tab: Tab; chosen: string | null; open: (id: string) => void } = $props();

  const TABS: readonly Tab[] = ["todo", "judged", "all"];
  const groups = $derived(groupsOf(list, tab));

  const when = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  function heading(group: Group): string {
    if (group.status !== "Open") return j.groups[group.status];
    const kind = group.kind ?? "";
    if (kind.includes("(not the same)")) return j.otherReason;
    // the server names a mistake by its code
    const said = kind.replace(/\((\w+)\)/g, (whole, code: string) =>
      code in t.verdict.errorReasons ? `(${t.verdict.errorReasons[code as ErrorReason]})` : whole,
    );
    return said.charAt(0).toUpperCase() + said.slice(1);
  }
</script>

<div class="m-seg" role="radiogroup">
  {#each TABS as each (each)}
    <button role="radio" aria-checked={tab === each} onclick={() => (tab = each)}>
      {j.tabs[each]}
      <small>{list.rounds.filter((r) => inTab(r, each)).length}</small>
    </button>
  {/each}
</div>

<div class="list">
  {#each groups as group (group.key)}
    <h2 class:bad={group.status === "Against"}>{heading(group)}</h2>
    {#each group.rows as row (row.id)}
      <button class="round" aria-current={row.id === chosen} onclick={() => open(row.id)}>
        <span>{when.format(new Date(row.id))}</span>
        <small>{j.actions(row.actions)}</small>
        {#if row.reports.length > 0}<b title={j.reported}>!</b>{/if}
      </button>
    {/each}
  {:else}
    <p class="m-note">{j.nothing[tab]}</p>
  {/each}
  {#if list.left_out.length > 0}
    <p class="m-note" title={list.left_out.join("\n")}>{j.leftOut(list.left_out.length)}</p>
  {/if}
</div>

<style>
  .m-seg {
    flex: none;
  }
  :global(html.min) .m-seg > button {
    flex: 1 1 auto;
    padding: 0 6px;
    font-size: 14px;
  }
  .m-seg small {
    font-weight: 500;
    opacity: 0.75;
  }
  .list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    margin: 6px -6px -6px;
    padding: 0 6px 6px;
    scrollbar-width: thin;
    scrollbar-color: var(--m-line) transparent;
  }
  h2 {
    margin: 16px 6px 6px;
    font: 600 13.5px/1.35 var(--m-font);
    color: var(--m-muted);
  }
  h2.bad {
    color: var(--m-danger);
  }
  .round {
    display: flex;
    align-items: baseline;
    gap: 8px;
    width: 100%;
    min-height: 38px;
    padding: 8px 10px;
    border: 0;
    border-radius: 11px;
    background: none;
    color: var(--m-text);
    font: 600 14.5px var(--m-font);
    text-align: left;
    cursor: pointer;
  }
  .round:hover {
    background: color-mix(in srgb, var(--m-raised) 50%, transparent);
  }
  .round[aria-current="true"] {
    background: var(--m-raised);
  }
  .round:focus-visible {
    outline: 2px solid var(--m-accent);
    outline-offset: -2px;
  }
  .round small {
    margin-left: auto;
    font: 500 13px var(--m-font);
    color: var(--m-muted);
  }
  .round b {
    order: -1;
    color: var(--m-danger);
  }
  .m-note {
    margin: 16px 6px;
  }
</style>
