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
      <path d={pixels + 'M118 38h7v-7h3v10h-10z'} />
      <path d="M42 44v-2h8v-2h29v2h6v2z" fill="url(#dots)" />
      {/* Boots, terminal and claws */}
      <path d="M49 33h12v6h-4v4H46v-4h3zM65 34h10v5h4v4H68v-4h-3z" />
      <path fill="var(--bg)" d="M50 39h5v2h-5zM70 39h5v2h-5z" />
      <path d="M50 28h24v8h-3v2H53v-2h-3zM55 25h14v4H55z" />
      <path fill="var(--bg)" d="M56 29h2v1h1v1h1v1h1v2h-1v1h-1v1h-1v1h-2v-2h1v-1h1v-2h-1v-1h-1zM62 35h6v2h-6z" />
      <path d="M49 28v7h-9v-2h-5v-2h-3v-8h-3v-3h-2v-6h2v-2h3v5h5v-5h3v2h2v6h-2v3h-3v5z" />
      <path d="M75 28h8v2h4v4h3v3h2v5h-4v-4h-5v4h-4v-6h2v-2h-2v-1h-4z" />
      {/* Face and hard hat */}
      <path d="M46 12h32v4h3v7h-3v1h-1v2h-2v1h-2v1H51v-1h-2v-1h-2v-2h-1v-1h-3v-7h3z" />
      <path fill="var(--bg)" d="M48 13h28v10h-1v2h-2v1H51v-1h-2v-2h-1zM44 17h2v5h-2zM78 17h2v5h-2z" />
      <path opacity=".14" d="M48 13h2v10h1v2h-2v-2h-1zM74 13h2v10h-1v2h-2v-2h1z" />
      <path d="M58 22h2v1h4v-1h2v2h-1v1h-6v-1h-1z" />
      <g className="eyes" fill="var(--accent)">
        <path d="M54 15h3v1h1v1h1v3h-1v1h-1v1h-3v-1h-1v-1h-1v-3h1v-1h1zM67 15h3v1h1v1h1v3h-1v1h-1v1h-3v-1h-1v-1h-1v-3h1v-1h1z" />
        <path fill="#fff" d="M56 16h1v2h-1zM69 16h1v2h-1z" />
      </g>
      <path d="M44 10h3V7h2V5h2V3h3V2h4V0h8v2h4v1h3v2h2v2h2v3h3v1h1v2H43v-2h1z" />
      <path fill="#fff" d="M49 11V8h2V6h2V5h2V4h2v4h2V2h6v6h2V4h2v1h2v1h2v2h2v3z" />
      <path fill="#ccc" d="M63 2h2v6h2V4h2v1h2v1h2v2h2v3H63z" />
      <path fill="#e2e2e2" d="M52 8h2V6h2v2h-2v1h-2z" />
      <path fill="#000" d="M57 3h2v5h-2zM65 3h2v5h-2zM55 9h14v1H55z" />
      <path d="M36 39h3v2h-3zM41 37h2v2h-2zM34 34h2v2h-2zM93 39h3v2h-3zM97 36h2v2h-2z" />
    </svg>
  )
}
