/** Visible text tag beside a production-like environment's name (see `isProductionLikeEnvironment`). */
export function ProductionTag() {
  return (
    <span className="shrink-0 rounded-sm border border-red-700/40 px-1 text-[10px] font-semibold leading-3.5 tracking-wide text-red-700 dark:border-red-400/40 dark:text-red-400">
      PROD
    </span>
  )
}
