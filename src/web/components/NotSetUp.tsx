import { Card } from './ui.tsx'

export function NotSetUp({ missing }: { missing: string[] }) {
  return (
    <Card className="p-5 text-sm text-gray-600">
      The forecast will appear once there are {missing.join(', ')}.
    </Card>
  )
}
