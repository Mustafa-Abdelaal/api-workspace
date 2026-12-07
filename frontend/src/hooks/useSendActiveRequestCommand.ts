import { useEffect, useEffectEvent } from 'react'
import { useUIStore } from '@/lib/store'

/** Runs `send` once for each Search everywhere "Send request" command (`sendActiveRequestTrigger`).
 *  The panel of the tab the command was picked in answers it. The handled value lives in the
 *  store, so a panel that mounts after the command — an endpoint tab switched to its Run view
 *  for it — still answers it, and a remount never replays an answered one.
 *  A command is bound to the tab it was picked in: the active tab's panel, when it is a
 *  different tab, retires it unsent, so one left pending (its panel failed to mount) never
 *  fires on the next tab opened. With a split open the other pane's panel is for a tab that is
 *  not active, so it leaves the command alone for the pane that owns it.
 *  `send` must be the same guarded handler the Send button uses. */
export function useSendActiveRequestCommand(tabId: string, send: () => void) {
  const trigger = useUIStore((s) => s.sendActiveRequestTrigger)
  const onSend = useEffectEvent(send)
  useEffect(() => {
    const { handledSendActiveRequestTrigger, markSendActiveRequestTriggerHandled, sendActiveRequestTabId, activeTabId } =
      useUIStore.getState()
    if (trigger === handledSendActiveRequestTrigger) return
    const mine = sendActiveRequestTabId === tabId
    if (!mine && activeTabId !== null && activeTabId !== tabId) return
    markSendActiveRequestTriggerHandled(trigger)
    if (mine) onSend()
  }, [trigger, tabId])
}
