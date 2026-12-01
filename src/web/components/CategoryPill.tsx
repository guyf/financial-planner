// A category tag, coloured by its type. The colours follow the household's order of types.
const COLOURS = [
  { pill: 'bg-blue-100 text-blue-800', stripe: '%2393c5fd' },
  { pill: 'bg-amber-100 text-amber-800', stripe: '%23fcd34d' },
  { pill: 'bg-green-100 text-green-800', stripe: '%2386efac' },
  { pill: 'bg-purple-100 text-purple-800', stripe: '%23c4b5fd' },
  { pill: 'bg-pink-100 text-pink-800', stripe: '%23f9a8d4' },
  { pill: 'bg-cyan-100 text-cyan-800', stripe: '%2367e8f9' },
]
const UNKNOWN = { pill: 'bg-gray-100 text-gray-700', stripe: '%23d1d5db' }

const stripes = (colour: string) =>
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='6' height='6'%3E%3Cline x1='0' y1='6' x2='6' y2='0' stroke='${colour}' stroke-width='1.5'/%3E%3C/svg%3E")`

export function CategoryPill({ label, typeCode, typeCodes, striped }: {
  label: string
  typeCode: string
  typeCodes: readonly string[]
  /** Marks a category that still needs sorting out. */
  striped?: boolean
}) {
  const index = typeCodes.indexOf(typeCode)
  const colour = index === -1 ? UNKNOWN : COLOURS[index % COLOURS.length]!
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${colour.pill}`}
      style={striped ? { backgroundImage: stripes(colour.stripe) } : undefined}>
      <span className="mr-1 opacity-60">{typeCode}</span>
      {label}
    </span>
  )
}
