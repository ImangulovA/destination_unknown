<script>
  // Win overlay (PARTY_MS long): two party horns slide in from the bottom corners and "toot" (confetti flies from
  // their bells, see celebrate.js), the "Вуху!" stamp slaps onto the middle. A tap anywhere skips to the results.
  // Horns are our own SVG (no third-party art). Reduced motion: no horns, the stamp only fades in.
  import WinStamp from './WinStamp.svelte';
  import { PARTY_MS } from './celebrate.js';

  let { stamp, onskip } = $props();
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<div class="party" role="presentation" onclick={() => onskip?.()} style="--party-ms:{PARTY_MS}ms">
  {#each ['left', 'right'] as side}
    <div class="horn {side}" aria-hidden="true">
      <div class="slide">
        <svg viewBox="0 0 150 84" width="100%" height="100%">
          <defs>
            <clipPath id="horn-body-{side}"><path d="M14 37 L122 8 L122 76 L14 47 Z" /></clipPath>
          </defs>
          <rect x="2" y="36" width="16" height="12" rx="3" fill="#111" />
          <g clip-path="url(#horn-body-{side})">
            <rect x="10" y="0" width="120" height="84" fill="#a855f7" />
            {#each [30, 54, 78, 102] as x}
              <path d="M{x} 0 L{x + 14} 0 L{x - 6} 84 L{x - 20} 84 Z" fill="#fdc800" />
            {/each}
          </g>
          <path d="M14 37 L122 8 L122 76 L14 47 Z" fill="none" stroke="#111" stroke-width="3.5" stroke-linejoin="round" />
          <ellipse cx="122" cy="42" rx="11" ry="34" fill="#fdc800" stroke="#111" stroke-width="3.5" />
          <ellipse cx="122" cy="42" rx="5" ry="22" fill="#111" opacity="0.85" />
        </svg>
      </div>
    </div>
  {/each}
  <div class="center"><WinStamp {...stamp} animate /></div>
</div>

<style>
  .party {
    position: fixed;
    inset: 0;
    z-index: 900;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .center {
    position: absolute;
    left: 50%;
    top: 38%;
    transform: translate(-50%, -50%);
    animation: stamp-in 0.01s linear 0.35s both;
  }
  @keyframes stamp-in { from { visibility: hidden; } to { visibility: visible; } }
  .horn {
    position: absolute;
    bottom: 2vh;
    width: min(36vw, 190px);
    aspect-ratio: 150 / 84;
  }
  .horn.left { left: 1vw; transform: rotate(-38deg); }
  .horn.right { right: 1vw; transform: scaleX(-1) rotate(-38deg); }
  .slide {
    width: 100%;
    height: 100%;
    animation: horn var(--party-ms) cubic-bezier(0.3, 1.4, 0.5, 1) both;
  }
  /* enter 0..250 ms, toot at ~300 ms (when confetti fires), hold, leave in the last ~300 ms */
  @keyframes horn {
    0% { transform: translateX(-160%); }
    14% { transform: translateX(0) scale(1); }
    18% { transform: translateX(6%) scale(1.14); }
    24% { transform: translateX(0) scale(1); }
    34% { transform: translateX(4%) scale(1.07); }
    40% { transform: translateX(0) scale(1); }
    82% { transform: translateX(0) scale(1); }
    100% { transform: translateX(-170%); }
  }
  @media (prefers-reduced-motion: reduce) {
    .horn { display: none; }
    .center { animation: none; }
  }
</style>
