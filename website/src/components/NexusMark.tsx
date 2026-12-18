type NexusMarkProps = { large?: boolean };

export function NexusMark({ large = false }: NexusMarkProps) {
  return (
    <svg className={`nexus-mark${large ? " large" : ""}`} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <path d="M9 38V10l30 28V10" stroke="currentColor" strokeWidth="4.5" strokeLinecap="square" strokeLinejoin="miter" />
      <path d="M9 10h8M31 38h8" stroke="#9fdcf4" strokeWidth="2" />
    </svg>
  );
}
