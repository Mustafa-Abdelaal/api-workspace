import { useSyncExternalStore } from 'react'
import { getEyeState, subscribeEye, type EyeState } from '@/lib/sharingan'

/** The Sharingan's state (on or off, red stars clicked), shared by the eye, its triggers and the stage. */
export function useSharingan(): EyeState {
  return useSyncExternalStore(subscribeEye, getEyeState, getEyeState)
}
