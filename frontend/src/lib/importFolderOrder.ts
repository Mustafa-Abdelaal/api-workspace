import type { ImportPlanFolder } from './importPostman'

/**
 * Maps each folder's `_id` to its index among folders with the same `parentId`,
 * counted in `plan.folders` array order (the Postman collection order).
 *
 * This preserves the collection's folder order when creating folders during import.
 * The backend `CreateFolderPayload.order` and `StoreFolderRequest` already accept
 * an optional `order` field; passing it here keeps the sidebar in the collection's
 * order without any backend change.
 */
export function folderSiblingOrders(folders: ImportPlanFolder[]): Map<string, number> {
  const orders = new Map<string, number>()
  const countsByParent = new Map<string | null, number>()

  for (const folder of folders) {
    const parentKey = folder.parentId
    const currentCount = countsByParent.get(parentKey) ?? 0
    orders.set(folder._id, currentCount)
    countsByParent.set(parentKey, currentCount + 1)
  }

  return orders
}