export function Symbol({ className = 'size-9', light = false }: { className?: string; light?: boolean }) {
  const [tag, bars] = light ? ['#F5F0E5', '#064E3B'] : ['#064E3B', '#F5F0E5']
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path fill={tag} d="M6 2h26l14 14v24a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6V6a4 4 0 0 1 4-4z" />
      <path fill={bars} d="M11 14h6v22h-6zM31 20h6v16h-6z" />
      <path fill={light ? '#10B981' : '#E4D7B8'} d="M17 14l14 14v8L17 22z" />
    </svg>
  )
}
export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span dir="ltr" className="inline-flex items-center gap-2.5" role="img" aria-label="NOTA">
      <Symbol light={light} />
      <svg viewBox="0 0 136 32" className="h-4" aria-hidden="true">
        <path fill={light ? '#F5F0E5' : '#064E3B'} fillRule="evenodd" d="M0 32V0h5.5l15 22V0H26v32h-5.5l-15-22v22zM43 0h14l9 9v14l-9 9H43l-9-9V9zM45.3 5.5l-5.8 5.8v9.4l5.8 5.8h9.4l5.8-5.8v-9.4l-5.8-5.8zM74 0h26v5.5H89.75V32h-5.5V5.5H74zM108 32V10l10-10h8l10 10v22h-5.5V22h-17v10zM113.5 16.5h17v-4.2l-6.8-6.8h-3.4l-6.8 6.8z" />
      </svg>
    </span>
  )
}
