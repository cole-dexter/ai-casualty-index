// A little ticker-wrecking automaton, on a 132 x 54 pixel canvas.
const terrain = [
  [6, 45, 9],
  [13, 41, 5],
  [22, 48, 13],
  [37, 43, 6],
  [47, 46, 14],
  [71, 46, 10],
  [84, 43, 15],
  [102, 47, 9],
  [121, 44, 5],
  [46, 51, 6],
  [64, 49, 6],
  [95, 51, 3],
  [8, 50, 2],
  [27, 44, 3],
  [31, 40, 1],
  [109, 44, 3],
  [127, 48, 2],
  [80, 51, 3],
]
const trace = [
  [1, 11],
  [8, 11],
  [14, 5],
  [27, 18],
  [33, 12],
  [44, 23],
  [51, 16],
  [67, 32],
  [74, 25],
  [84, 35],
  [97, 22],
  [109, 34],
  [115, 28],
  [126, 39],
]
const pixels = trace
  .slice(1)
  .flatMap(([x, y], i) => {
    const [a, b] = trace[i]
    return Array.from(
      { length: x - a },
      (_, j) => 'M' + (a + j) + ' ' + (b + j * Math.sign(y - b) - 1) + 'h2v3h-2z',
    )
  })
  .join('')

export default function Robot() {
  return (
    <svg
      className="robot"
      viewBox="0 0 132 54"
      fill="currentColor"
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      <defs>
        <path id="spark" d="M0 2h2V0h1v2h2v1H3v2H2V3H0z" />
        <path id="cloud" d="M0 4h2V2h4V0h6v2h2v2h4v1H0z" />
        <pattern id="dots" width="2" height="2" patternUnits="userSpaceOnUse">
          <path d="M0 0h1v1H0zM1 1h1v1H1z" />
        </pattern>
        <pattern id="windows" width="3" height="4" patternUnits="userSpaceOnUse">
          <path fill="var(--bg)" d="M0 0h1v2H0z" />
        </pattern>
      </defs>
      <g opacity=".2">
        <use href="#cloud" x="11" y="25" />
        <use href="#cloud" x="101" y="8" />
        <path d="M16 42V36h4v-3h7v9M28 42V28h3v-3h1v3h3v14M36 42v-7h4v-3h6v10M86 42V28h5v14h1V30h6v12h1V18h2v-3h1v3h3v24h1V29h6v13h1v-6h4v6" />
        <path fill="url(#windows)" d="M15 42v-9h32v9M28 42V27h7v15M85 42V18h32v24" />
      </g>
      <g opacity=".4">
        {terrain.map(([x, y, w]) => (
          <rect key={x} x={x} y={y} width={w} height="1" />
        ))}
        <use href="#spark" x="28" y="2" />
        <use href="#spark" x="89" y="11" />
        <use href="#spark" x="5" y="30" />
        <use href="#spark" x="121" y="18" />
        <path d="M18 19h2v2h-2zM37 7h1v1h-1zM111 20h1v1h-1zM79 4h2v2h-2zM86 20h1v1h-1z" />
      </g>
      <path fill="var(--accent)" d={pixels + 'M118 38h7v-7h3v10h-10z'} />
      <path d="M42 44v-2h8v-2h29v2h6v2z" fill="url(#dots)" />
      <path d="M49 33h12v6h-4v4H46v-4h3zM66 34h9v5h4v4H68v-4h-2z" />
      <path d="M50 39h5v2h-5zM70 39h5v2h-5z" fill="var(--bg)" />
      <path d="M49 27h27v9H49zM55 23h15v4H55z" />
      <path fill="var(--bg)" d="M51 28h23v6H51z" />
      <path d="M53 30h2v2h-2zm4 0h2v2h-2zm9 0h6v2h-6z" />
      <path d="M48 27v7h-8v-3h-7v-8h-3v-3h-2v-6h2v-2h3v5h5v-5h3v2h2v6h-2v3h-3v4zM77 26h6v3h4v5h3v3h2v5h-4v-4h-5v4h-4v-6h2v-3h-4z" />
      {/* Face and stepped hard hat */}
      <path d="M47 12H77V23H75V25H73V26H51V25H49V23H47zM44 14h3v8h-3zM77 14h3v8h-3z" />
      <path fill="var(--bg)" d="M49 13h26v9h-2v2H51v-2h-2zM46 15h1v6h-1zM77 15h1v6h-1z" />
      <path d="M59 20h1v1h4v-1h1v2h-1v1h-4v-1h-1z" />
      <path
        fillRule="evenodd"
        d="M54 15h3v1h1v3h-1v1h-3v-1h-1v-3h1zM56 16h1v1h-1zM67 15h3v1h1v3h-1v1h-3v-1h-1v-3h1zM69 16h1v1h-1z"
      />
      <path d="M45 11h3V8h2V5h3V3h5V1h8v2h5v2h3v3h2v3h3v2H45z" />
      <path fill="var(--bg)" d="M57 3h1v5h-1zM66 3h1v5h-1zM51 10h22v1H51z" />
      <path fill="var(--accent)" d="M60 3h4v5h-4z" />
      <path d="M36 39h3v2h-3zM41 37h2v2h-2zM34 34h2v2h-2zM93 39h3v2h-3zM97 36h2v2h-2z" />
    </svg>
  )
}
