import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError } from '@/lib/api'
import { clearLegacyGlobalVariables, readLegacyGlobalVariables } from '@/lib/store'
import { createGlobalVariable } from '@/features/variables/api'
import { globalVariableQueryKey, useGlobalVariableList } from '@/features/variables/queries/usePersonalVariables'

/**
 * One-time move of any Global variables this browser still holds in localStorage (from
 * before they were stored on the account) into the signed-in user's account. Keys the
 * account already has are left alone — the account copy wins. The legacy entry is only
 * cleared once every row either imported or was rejected as a duplicate (422), so a
 * network failure mid-way retries on the next load instead of losing the rest.
 */
export function useImportLegacyGlobalVariables() {
  const queryClient = useQueryClient()
  const { data: accountRows, isSuccess } = useGlobalVariableList()
  const started = useRef(false)

  useEffect(() => {
    if (!isSuccess || started.current) return
    started.current = true

    const existingKeys = new Set(accountRows.map((r) => r.key))
    const seen = new Set<string>()
    const toImport = readLegacyGlobalVariables().filter((row) => {
      const key = row.key.trim()
      if (!key || existingKeys.has(key) || seen.has(key)) return false
      seen.add(key)
      return true
    })

    void (async () => {
      for (const row of toImport) {
        try {
          await createGlobalVariable({ key: row.key.trim(), value: row.value || null })
        } catch (error) {
          if (!(error instanceof ApiError && error.status === 422)) return
        }
      }
      clearLegacyGlobalVariables()
      if (toImport.length > 0) void queryClient.invalidateQueries({ queryKey: globalVariableQueryKey })
    })()
  }, [isSuccess, accountRows, queryClient])
}
