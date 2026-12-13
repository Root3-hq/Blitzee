import { useId } from 'react'

/**
 * Blitzee brand mark.
 *
 * The glyph is the geometric lowercase "b" from the wordmark, drawn as vector
 * paths instead of a font letter so it renders identically everywhere (no
 * fallback-font drift) and stays crisp from the 32px navbar tile up to the
 * larger sign-in tile.
 *
 * The browser tab icon (public/favicon.svg, the bolt) is a separate asset and
 * is intentionally not touched by this component.
 */
export default function BlitzeeLogo({
  className = 'h-8 w-8 rounded-lg',
  glyphClassName = 'h-[64%] w-[64%]',
}) {
  // useId can contain characters that are illegal inside url(#...), so strip them.
  const rawId = useId()
  const maskId = `blitzee-b-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`

  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center bg-slate-900 text-yellow-400 ${className}`}
    >
      <svg viewBox="0 0 32 32" fill="none" className={glyphClassName}>
        <defs>
          <mask
            id={maskId}
            x="0"
            y="0"
            width="32"
            height="32"
            maskUnits="userSpaceOnUse"
          >
            <rect width="32" height="32" fill="#fff" />
            <circle cx="19" cy="21" r="4.1" fill="#000" />
          </mask>
        </defs>
        <g mask={`url(#${maskId})`} fill="currentColor">
          <rect x="4.5" y="2.5" width="7" height="27" rx="3.5" />
          <circle cx="19" cy="21" r="8.5" />
        </g>
      </svg>
    </span>
  )
}
