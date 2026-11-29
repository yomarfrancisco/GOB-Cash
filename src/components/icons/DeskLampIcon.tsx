/** Custom desk-lamp mark — solid post silhouette (first A/B trial vs Lucide). */
export function DeskLampIcon({
  className,
  size = 32,
}: {
  className?: string
  size?: number
}) {
  return (
    <span
      className={className}
      style={{
        width: size,
        height: size,
        display: 'inline-block',
        flexShrink: 0,
        backgroundColor: 'currentColor',
        WebkitMaskImage: 'url(/assets/icons/lamp-post-solid-white.png)',
        WebkitMaskRepeat: 'no-repeat',
        WebkitMaskPosition: 'center',
        WebkitMaskSize: 'contain',
        maskImage: 'url(/assets/icons/lamp-post-solid-white.png)',
        maskRepeat: 'no-repeat',
        maskPosition: 'center',
        maskSize: 'contain',
      }}
      aria-hidden
    />
  )
}
