// ----------------------------------------------------------------------
// Interaction rules for Divvy charts: hover = contrast only (CSS), click = open a popup, and nothing stays "selected".

/**
 * ApexCharts keeps a clicked slice/bar in an internal list (`selectedDataPoints`) and re-applies that selection on every
 * redraw (that is the "stays zoomed" behaviour). We use a click only to open a popup, so forget the selection right away.
 */
export function clearChartSelection(ctx: any) {
  try {
    const w = ctx?.w;
    if (w?.globals) w.globals.selectedDataPoints = [];
    const root: Element | undefined = w?.globals?.dom?.baseEl;
    root?.querySelectorAll('[selected="true"], [data\\:pieClicked="true"]').forEach((el) => {
      el.setAttribute('selected', 'false');
      el.setAttribute('data:pieClicked', 'false');
    });
  } catch {
    /* purely cosmetic clean-up */
  }
}

/** Builds the `dataPointSelection` handler: report the clicked index, then clear Apex's selection. */
export const onChartClick =
  (pick?: (index: number) => void) => (_event: unknown, ctx: unknown, config: { dataPointIndex: number }) => {
    pick?.(config.dataPointIndex);
    requestAnimationFrame(() => clearChartSelection(ctx));
  };

/** Chart cards stay put on hover (the card-lift effect would move the chart under the pointer while you aim). */
export const NO_LIFT = { '@media (hover: hover)': { '&:hover': { transform: 'none' } } } as const;
