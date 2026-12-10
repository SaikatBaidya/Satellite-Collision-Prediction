'use client'

import { SignInButton } from '@clerk/nextjs'
import { useActionState } from 'react'
import { addSatellite, removeSatellite } from './actions'

const initialState = { message: '' }
const button = 'min-h-11 rounded-md border border-edge bg-panel px-4 text-sm font-medium hover:bg-raised disabled:opacity-50'

export function SignInPrompt() {
  return <SignInButton mode="modal"><button className={`${button} mt-4`}>Sign in to your account</button></SignInButton>
}

export function AddSatellite() {
  const [state, action, pending] = useActionState(addSatellite, initialState)
  return <form action={action} className="grid gap-3 sm:flex sm:flex-wrap sm:items-end">
    <div className="grid gap-1">
      <label htmlFor="satelliteId" className="text-sm font-medium">NORAD ID</label>
      <input id="satelliteId" name="satelliteId" type="text" inputMode="numeric" pattern="[1-9][0-9]*" required className="min-h-11 rounded-md border border-edge bg-base px-3 text-ink" />
    </div>
    <button className={button} disabled={pending}>{pending ? 'Adding…' : 'Add satellite'}</button>
    <p role="status" className="w-full text-sm text-muted">{state.message}</p>
  </form>
}

export function RemoveSatellite({ satelliteId, name }: { satelliteId: number; name: string }) {
  const [state, action, pending] = useActionState(removeSatellite, initialState)
  return <form action={action}>
    <input type="hidden" name="satelliteId" value={satelliteId} />
    <button className={button} disabled={pending} aria-label={`Remove ${name} from watchlist`}>{pending ? 'Removing…' : 'Remove'}</button>
    <p role="status" className="text-sm text-muted">{state.message}</p>
  </form>
}
