<script>
  // "Вуху!" stamp: shown over the map at the win moment (animate) and on the end screen (static after a reload).
  let { title = 'Вуху!', sub = '', note = '', animate = false } = $props();
</script>

<div class="stamp" class:animate>
  <div class="title">{title}</div>
  {#if sub}<div class="sub">{sub}</div>{/if}
  {#if note}<div class="note">{note}</div>{/if}
</div>

<style>
  .stamp {
    display: inline-block;
    padding: 10px 26px 12px;
    background: var(--accent);
    color: #111;
    border: var(--border);
    border-color: #111;
    box-shadow: var(--shadow);
    border-radius: 14px;
    transform: rotate(-4deg);
    text-align: center;
  }
  .title {
    font-size: 46px;
    font-weight: 800;
    line-height: 1.05;
    letter-spacing: -0.5px;
  }
  .sub {
    font-size: 18px;
    font-weight: 600;
    margin-top: 2px;
  }
  .note {
    display: inline-block;
    margin-top: 6px;
    padding: 2px 10px;
    font-size: 14px;
    font-weight: 600;
    background: #a855f7;
    color: #fff;
    border-radius: 999px;
  }
  .animate {
    animation: slap 0.32s cubic-bezier(0.3, 1.6, 0.5, 1) both;
  }
  @keyframes slap {
    0% { transform: rotate(-4deg) scale(0.6); opacity: 0; }
    60% { transform: rotate(-4deg) scale(1.08); opacity: 1; }
    100% { transform: rotate(-4deg) scale(1); opacity: 1; }
  }
  @media (prefers-reduced-motion: reduce) {
    .animate { animation: fade 0.15s ease-out both; }
    @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
  }
</style>
