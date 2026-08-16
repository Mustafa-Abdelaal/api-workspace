import type { Resource } from '@/types/resource'

/**
 * Candidate parents for a Resource's "Parent resource" picker.
 * Excludes the resource itself and any resource that already has its own
 * parent — mirrors `ResourceService.php`'s `$parent->parent_id !== null`
 * single-level inheritance rule, so the UI can't offer a choice the backend
 * would reject anyway.
 */
export function getEligibleParentResources(
  allResources: Resource[],
  currentResourceId?: string,
): Resource[] {
  return allResources.filter((r) => r.id !== currentResourceId && r.parent_id === null)
}
