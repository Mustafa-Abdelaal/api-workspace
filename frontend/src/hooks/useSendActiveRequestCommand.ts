import { useEffect, useEffectEvent } from 'react'
import { useUIStore } from '@/lib/store'

/** Runs `send` once for each Search everywhere "Send request" command (`sendActiveRequestTrigger`).
 *  Only the open request tab's panel is mounted, so exactly one panel answers. The handled value
 *  lives in the store, so a panel that mounts after the command — an endpoint tab switched to
 *  its Run view for it — still answers it, and a remount never replays an answered one.
 *  A command is bound to the tab it was picked in: a different tab's panel retires it unsent,
 *  so one left pending (its panel failed to mount) never fires on the next tab opened.
 *  `send` must be the same guarded handler the Send button uses. */
export function useSendActiveRequestCommand(tabId: string, send: () => void) {
  const trigger = useUIStore((s) => s.sendActiveRequestTrigger)
  const onSend = useEffectEvent(send)
  useEffect(() => {
    const { handledSendActiveRequestTrigger, markSendActiveRequestTriggerHandled, sendActiveRequestTabId } =
      useUIStore.getState()
    if (trigger === handledSendActiveRequestTrigger) return
    markSendActiveRequestTriggerHandled(trigger)
    if (sendActiveRequestTabId === tabId) onSend()
  }, [trigger, tabId])
}
