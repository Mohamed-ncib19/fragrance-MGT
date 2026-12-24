/** Still life of the login screen, drawn so that it stays sharp at any size. */
export function BottleArt() {
  return (
    <svg viewBox="0 0 480 720" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="size-full">
      <defs>
        <linearGradient id="wall" x1="0" y1="0" x2="1" y2="0.35">
          <stop offset="0" stopColor="#c9b29f" />
          <stop offset="0.55" stopColor="#dcc8b7" />
          <stop offset="1" stopColor="#b99f8b" />
        </linearGradient>
        <linearGradient id="juice" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#a9691f" />
          <stop offset="0.2" stopColor="#d79a45" />
          <stop offset="0.75" stopColor="#c98834" />
          <stop offset="1" stopColor="#8f5616" />
        </linearGradient>
        <linearGradient id="cap" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#0d0c0b" />
          <stop offset="0.22" stopColor="#4a4541" />
          <stop offset="0.36" stopColor="#1b1918" />
          <stop offset="1" stopColor="#0a0909" />
        </linearGradient>
        <filter id="soft"><feGaussianBlur stdDeviation="14" /></filter>
      </defs>
      <rect width="480" height="720" fill="url(#wall)" />
      <path d="M300 0h95L250 555H120Z" fill="#fff" opacity="0.13" filter="url(#soft)" />
      <rect y="556" width="480" height="164" fill="#d8c0ac" />
      <rect y="556" width="480" height="3" fill="#ecdccd" />
      <ellipse cx="262" cy="575" rx="150" ry="13" fill="#4b2f16" opacity="0.4" filter="url(#soft)" />
      <rect x="204" y="222" width="72" height="50" rx="3" fill="url(#cap)" />
      <rect x="184" y="150" width="112" height="78" rx="9" fill="url(#cap)" />
      <rect x="132" y="268" width="216" height="304" rx="24" fill="#f3e4d3" opacity="0.6" />
      <rect x="132" y="268" width="216" height="304" rx="24" fill="none" stroke="#fff8ef" strokeWidth="3" opacity="0.85" />
      <path d="M150 318h180v212a16 16 0 0 1-16 16H166a16 16 0 0 1-16-16Z" fill="url(#juice)" />
      <path d="M150 318h180v7H150Z" fill="#f2c787" opacity="0.75" />
      <rect x="159" y="334" width="7" height="190" rx="3.5" fill="#fff" opacity="0.3" />
      <rect x="185" y="352" width="110" height="138" rx="3" fill="#ecc78f" />
      <g transform="translate(222 372) scale(0.225)" fill="#7a4c14">
        <path d="M85 2C82 32 49 52 50 90c1 22 17 34 27 52 1-20-14-34-14-57 0-26 20-38 22-62 8 36 30 58 25 96-4 34-36 45-35 87 6-28 43-43 46-87C124 75 89 52 85 2Z" />
        <path d="M25 82C5 103-4 134 8 159c9 19 26 28 41 33-13-10-28-24-32-46-4-24 2-46 8-64Z" />
        <path d="M121 78c14 14 25 30 25 52 0 26-22 46-41 66 25-10 51-30 53-62 2-28-20-46-37-56Z" />
      </g>
      <text x="240" y="452" textAnchor="middle" fill="#6b4210" className="font-display" fontSize="29">Misk</text>
    </svg>
  )
}
