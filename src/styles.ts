import { css } from "lit";

// Colours come from three variables a theme or card-mod can set, each falling
// back to the theme's own colours:
//   --nuki-ring-color      the ring and the bright arc
//   --nuki-ring-dim-color  the dim ring (door open, blocked, unavailable)
//                          default: the ring colour at 15 % (door open, as in
//                          the Nuki app) or 40 % (blocked, unavailable)
//   --nuki-warning-color   the door sensor warning line
export const cardStyles = css`
  :host {
    display: block;
    --_ring: var(--nuki-ring-color, var(--primary-text-color));
    --_dim: var(--nuki-ring-dim-color, var(--disabled-text-color, #8a8a8a));
    --_muted: var(--_dim);
    --_warning: var(--nuki-warning-color, var(--warning-color, #ffa600));
  }
  @supports (color: color-mix(in srgb, red 50%, blue)) {
    :host {
      --_dim: var(--nuki-ring-dim-color, color-mix(in srgb, var(--_ring) 15%, transparent));
      --_muted: var(--nuki-ring-dim-color, color-mix(in srgb, var(--_ring) 40%, transparent));
    }
  }
  :host([layout="grid"]),
  :host([layout="panel"]) {
    height: 100%;
  }

  ha-card {
    height: 100%;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .container {
    flex: 1 1 auto;
    min-height: 0;
    box-sizing: border-box;
    padding: 12px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    user-select: none;
    -webkit-user-select: none;
    -webkit-tap-highlight-color: transparent;
    /* Scrolling still works; double-tap zoom and the long-press menu do not. */
    touch-action: manipulation;
    -webkit-touch-callout: none;
  }
  /* The ring is a button: tap, double tap, hold, Enter or Space. The name and
     the door line are a second one, or belong to the ring. */
  .target {
    cursor: pointer;
    outline: none;
    border-radius: var(--ha-card-border-radius, 12px);
  }
  .target:focus-visible {
    outline: 2px solid var(--primary-color, currentColor);
    outline-offset: -2px;
  }
  .text {
    max-width: 100%;
    min-width: 0;
    box-sizing: border-box;
    padding: 0 8px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
  }

  /* The ring is a square as large as this area allows. Where the view gives
     the card a height (sections with a number of rows, panel), the area takes
     what is left over; elsewhere (masonry) it has a fixed height. */
  .ring-area {
    width: 100%;
    height: 180px;
    container-type: size;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  :host([layout="grid"]) .ring-area,
  :host([layout="panel"]) .ring-area {
    flex: 1 1 0;
    min-height: 0;
    height: auto;
  }

  .ring-box {
    position: relative;
    /* The label's size follows the ring's. */
    container-type: inline-size;
    /* Fallback for browsers without container queries. */
    width: 150px;
    height: 150px;
    width: 100cqmin;
    height: 100cqmin;
  }

  /* Sections view with rows: auto. The grid gives the card no height, so the
     ring takes the card's width and the card grows to fit it. A neighbour in
     the same row may be taller (one more text line): the area does not grow,
     so ring and name stay level with the neighbour's and the space is left at
     the bottom. */
  :host([layout="grid"][auto-rows]) .ring-area {
    flex: none;
    height: auto;
    container-type: normal;
  }
  :host([layout="grid"][auto-rows]) .ring-box {
    width: 100%;
    height: auto;
    aspect-ratio: 1;
  }

  .ring {
    display: block;
    width: 100%;
    height: 100%;
    fill: none;
    stroke-width: 5;
  }
  .ring .bright {
    stroke: var(--_ring);
  }
  .ring .dim {
    stroke: var(--_dim);
  }
  .ring .muted {
    stroke: var(--_muted);
  }
  .ring-box[data-ring="unavailable"] .ring {
    opacity: 0.45;
  }

  .label {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0 16%;
    text-align: center;
    font-size: 15px;
    /* 9.1 % of the ring's outer diameter, as in the Nuki app. */
    font-size: max(11px, 8.5cqi);
    font-weight: 400;
    line-height: 1.15;
    text-wrap: balance;
    overflow-wrap: anywhere;
    color: var(--primary-text-color);
  }
  .ring-box[data-ring="unavailable"] .label {
    color: var(--secondary-text-color);
  }

  .name,
  .secondary {
    max-width: 100%;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .name {
    margin-top: 4px;
    font-size: var(--ha-font-size-m, 14px);
    font-weight: 500;
    line-height: 20px;
    color: var(--primary-text-color);
  }
  .secondary {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: var(--ha-font-size-s, 12px);
    line-height: 16px;
    color: var(--secondary-text-color);
  }
  .secondary.empty {
    height: 16px;
  }
  .secondary span {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* The warning is told apart by its icon, not by colour alone. */
  .secondary.warning {
    color: var(--_warning);
  }
  .secondary svg {
    flex: none;
    width: 14px;
    height: 14px;
    fill: currentColor;
  }

  /* The debug option. Text can be selected; it is not part of the button. */
  .debug {
    flex: 0 1 auto;
    min-height: 0;
    max-height: 50%;
    overflow: auto;
    padding: 8px 12px;
    border-top: 1px solid var(--divider-color, rgba(128, 128, 128, 0.3));
    font-size: 11px;
    line-height: 1.4;
  }
  .debug pre {
    margin: 6px 0 0;
    font-family: var(--ha-font-family-code, monospace);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    user-select: text;
    -webkit-user-select: text;
  }
  .debug button {
    font: inherit;
    color: var(--primary-color);
    background: none;
    border: 1px solid currentColor;
    border-radius: 4px;
    padding: 2px 8px;
    cursor: pointer;
  }

  /* An action is on its way: the ring blinks. */
  @keyframes nuki-ring-blink {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.25;
    }
  }
  .ring.flash {
    animation: nuki-ring-blink 1s ease-in-out infinite;
  }
  /* Without motion, a dashed ring says the same. */
  @media (prefers-reduced-motion: reduce) {
    .ring.flash {
      animation: none;
      stroke-dasharray: 4 4;
    }
  }
`;
