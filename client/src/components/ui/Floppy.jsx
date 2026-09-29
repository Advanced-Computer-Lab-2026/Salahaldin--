export default function Floppy({ size = 64 }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} shapeRendering="crispEdges" aria-hidden="true">
      <path fill="#1B1A2E" d="M0 0h13l3 3v13H0z" />
      <path fill="#2B59C3" d="M1 1h12l2 2v12H1z" />
      <path fill="#C9CDD8" d="M4 1h8v5H4z" />
      <path fill="#1B1A2E" d="M9 2h2v3H9z" />
      <path fill="#F4EBD3" d="M3 9h10v6H3z" />
      <path fill="#1B1A2E" d="M5 11h1v2H5zM10 11h1v2h-1zM6 13h4v1H6z" />
    </svg>
  );
}