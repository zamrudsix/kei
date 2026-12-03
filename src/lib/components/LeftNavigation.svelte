<script lang="ts">
  import { projectStore } from '../stores/project.svelte';
  import { featureRegistry } from '../../app/registry/featureRegistry';
  import { Download } from '@lucide/svelte';
  import { KieIcon } from '../../features/kiestudio';

  const items = [
    ...featureRegistry.map((f) => ({
      id: f.id,
      label: f.label,
      icon: f.icon,
    })),
    {
      id: 'tracklist-png',
      label: 'PNG Export',
      icon: Download,
    },
  ];

  // Kie Studio: halaman sendiri (bukan bagian playlist), ikon khusus di bawah PNG Export.
  const kieActive = $derived(projectStore.activeTab === 'kie-studio');
  // Lirik Studio: pembuat lirik + style AI, diletakkan tepat di bawah Kie Studio.
  const lirikActive = $derived(projectStore.activeTab === 'lirik-studio');
</script>

<aside class="w-[72px] shrink-0 bg-neutral-950/90 border-r border-neutral-800/80 flex flex-col items-center py-3 gap-1 z-20 select-none backdrop-blur-md overflow-y-auto no-scrollbar">
  {#each items as item}
    {@const Icon = item.icon}
    {@const isActive = projectStore.activeTab === item.id}
    {@const colorClass = 
      item.id === 'background' ? 'text-emerald-400' :
      item.id === 'spectrum' ? 'text-fuchsia-400' :
      item.id === 'particles' ? 'text-amber-400' :
      item.id === 'images' ? 'text-sky-400' :
      item.id === 'texts' ? 'text-rose-400' :
      item.id === 'lyrics' ? 'text-violet-400' :
      item.id === 'tracklist-overlay' ? 'text-lime-400' :
      item.id === 'export' ? 'text-cyan-400' :
      'text-neutral-400'}
    <button
      onclick={() => projectStore.activeTab = item.id as any}
      class={`w-[60px] h-[58px] rounded-xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer relative group ${
        isActive
          ? 'bg-neutral-900 text-cyan-400 shadow-md shadow-cyan-500/10 border border-neutral-800'
          : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900/50'
      }`}
      title={item.label}
    >
      {#if isActive}
        <!-- Active indicator bar on the left -->
        <span class="absolute left-0 top-2 bottom-2 w-1 bg-gradient-to-b from-cyan-400 to-blue-500 rounded-r-full shadow-sm shadow-cyan-400/50"></span>
      {/if}

      <Icon class={`w-5 h-5 transition-transform group-hover:scale-110 ${isActive ? 'text-cyan-400' : colorClass}`} />
      <span class={`text-[10px] font-medium tracking-tight truncate max-w-[56px] text-center ${isActive ? 'text-cyan-300 font-semibold' : 'text-neutral-400'}`}>
        {item.label}
      </span>
    </button>
  {/each}

  <div class="w-9 h-px bg-neutral-800/90 my-1.5 shrink-0"></div>

  <button
    onclick={() => (projectStore.activeTab = 'kie-studio')}
    class={`w-[60px] h-[58px] rounded-xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer relative group shrink-0 ${
      kieActive
        ? 'bg-neutral-900 shadow-md shadow-amber-500/10 border border-amber-500/30'
        : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900/50'
    }`}
    title="Kie Studio — buat lagu AI (Kie.ai)"
  >
    {#if kieActive}
      <span class="absolute left-0 top-2 bottom-2 w-1 bg-gradient-to-b from-amber-300 to-amber-500 rounded-r-full shadow-sm shadow-amber-400/50"></span>
    {/if}
    <KieIcon name="logo" class={`w-5 h-5 transition-transform group-hover:scale-110 ${kieActive ? 'text-amber-300' : 'text-amber-400/80'}`} />
    <span class={`text-[10px] font-medium tracking-tight truncate max-w-[56px] text-center ${kieActive ? 'text-amber-200 font-semibold' : 'text-neutral-400'}`}>
      Kie Studio
    </span>
  </button>

  <button
    onclick={() => (projectStore.activeTab = 'lirik-studio')}
    class={`w-[60px] h-[58px] rounded-xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer relative group shrink-0 ${
      lirikActive
        ? 'bg-neutral-900 shadow-md shadow-violet-500/10 border border-violet-500/30'
        : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900/50'
    }`}
    title="Lirik Studio — buat lirik & style lagu dengan AI"
  >
    {#if lirikActive}
      <span class="absolute left-0 top-2 bottom-2 w-1 bg-gradient-to-b from-violet-300 to-violet-500 rounded-r-full shadow-sm shadow-violet-400/50"></span>
    {/if}
    <KieIcon name="lyrics" class={`w-5 h-5 transition-transform group-hover:scale-110 ${lirikActive ? 'text-violet-300' : 'text-violet-400/80'}`} />
    <span class={`text-[10px] font-medium tracking-tight truncate max-w-[56px] text-center ${lirikActive ? 'text-violet-200 font-semibold' : 'text-neutral-400'}`}>
      Buat Lirik
    </span>
  </button>
</aside>
