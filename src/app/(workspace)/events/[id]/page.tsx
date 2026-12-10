import { notFound } from 'next/navigation'
import { Detail } from '@/App'
import { events } from '@/analysis'

export const dynamicParams = false

export function generateStaticParams() {
  return events.map(({ id }) => ({ id }))
}

export async function generateMetadata({ params }: PageProps<'/events/[id]'>) {
  const { id } = await params
  return { title: `Encounter ${id}` }
}

export default async function Page({ params }: PageProps<'/events/[id]'>) {
  const { id } = await params
  const event = events.find(e => e.id === id)
  if (!event) notFound()
  return <Detail event={event} />
}
