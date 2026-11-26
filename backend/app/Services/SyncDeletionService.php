<?php

namespace App\Services;

use App\Models\AuthAreaTarget;
use App\Models\AuthLogin;
use App\Models\Endpoint;
use App\Models\Field;
use App\Models\Folder;
use App\Models\Resource;
use App\Models\ScenarioStep;
use App\Models\ScenarioSuite;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;

/**
 * The one path by which sync deletes (ADR 037 §5): the project-code push, removing a contract on the
 * Integrations tab, a personal push dropping its member's own local-only rows (§3) and member
 * removal. Only rows an import made (`source_key` set) are touched, never hand-made endpoints,
 * folders or Resources (`docs/source-sync.md` §6.3).
 *
 * An endpoint goes with its request DTO and fields, examples, request history and saved chain
 * rules. Workflow steps bound to it keep their own request, unlinked, with `detached_from` naming
 * it; a Login Token Automation that logged in through it is switched off with the same marker.
 * Generated Resources no remaining row references, and generated folders left empty, go too.
 *
 * Runs inside the caller's transaction and project lock. It has no service dependencies, so
 * `ProjectMemberService` can use it without a constructor cycle; it reaches the rows hanging off an
 * endpoint through their models, as `ProjectMemberService::deleteLocalWork` does.
 */
class SyncDeletionService extends BaseService
{
    /** A deletion of more than this share (%) of the project's synced endpoints… */
    public const MASS_DELETE_PERCENT = 25;

    /** …and of more than this many of them is refused without `allow_mass_delete` (ADR 037 §5). */
    public const MASS_DELETE_MIN = 10;

    public function __construct(private readonly Endpoint $endpoint) {}

    public function getModel(): Model
    {
        return $this->endpoint;
    }

    /** Whether deleting `$deleted` of the project's `$synced` shared synced endpoints trips the safety net. */
    public static function isMassDelete(int $deleted, int $synced): bool
    {
        return $deleted > self::MASS_DELETE_MIN && $deleted * 100 > $synced * self::MASS_DELETE_PERCENT;
    }

    /**
     * Deletes the given synced endpoints of the project that are shared (`$localOwnerId` null) or local
     * to `$localOwnerId`, and everything that goes with them.
     *
     * @param  list<string>  $endpointIds
     * @param  array<string, true>  $keptResourceKeys  Resource keys a current contract still has; those stay
     * @return array{deleted: list<array{key: string, name: string}>, detached_steps: list<array{step_id: string, label: string, workflow_id: string, workflow: string, endpoint: string}>}
     */
    public function deleteEndpoints(string $projectId, array $endpointIds, array $keptResourceKeys, ?string $localOwnerId): array
    {
        $report = ['deleted' => [], 'detached_steps' => []];
        if ($endpointIds === []) {
            return $report;
        }

        /** @var Collection<int, Endpoint> $endpoints */
        $endpoints = $this->getQuery()
            ->where('project_id', $projectId)
            ->whereIn('id', $endpointIds)
            ->whereNotNull('source_key')
            ->where('local_owner_id', $localOwnerId)
            ->with(['requestDTO.fields', 'responseFields', 'scenarioSteps.suite', 'loginAuthLogins'])
            ->orderBy('order')
            ->get();

        $resourceIds = [];
        $folderIds = [];
        foreach ($endpoints as $endpoint) {
            $label = $endpoint->getRawOriginal('method').' '.$endpoint->path;

            foreach ($endpoint->scenarioSteps->sortBy('sort_order') as $step) {
                /** @var ScenarioStep $step */
                $step->update([
                    'endpoint_id' => null,
                    'detached_from' => $label,
                    'detached_dismissed_by' => null,
                    'detached_dismissed_at' => null,
                ]);
                // A step of a deleted Workflow (still restorable by Undo) is detached too, so it comes
                // back detached, but it is not reported: nobody can see that Workflow now.
                /** @var ScenarioSuite|null $suite */
                $suite = $step->suite;
                if ($suite === null) {
                    continue;
                }
                $report['detached_steps'][] = [
                    'step_id' => $step->id,
                    'label' => $step->label,
                    'workflow_id' => $step->scenario_suite_id,
                    'workflow' => $suite->name,
                    'endpoint' => $label,
                ];
            }
            foreach ($endpoint->loginAuthLogins as $login) {
                /** @var AuthLogin $login */
                $login->update(['login_endpoint_id' => null, 'login_endpoint_detached_from' => $label]);
            }

            $resourceIds[] = $endpoint->resource_id;
            foreach ($endpoint->responseFields as $field) {
                $resourceIds[] = $field->resource_id;
            }
            $folderIds[] = $endpoint->folder_id;

            // A request DTO another endpoint (outside this deletion) uses as its request schema is kept:
            // it moves to that endpoint, which then owns it instead of pointing at it. Otherwise it is
            // deleted through the model, so its fields go too.
            $dto = $endpoint->requestDTO;
            $heir = $dto === null ? null : $dto->referencingEndpoints()
                ->whereNotIn('id', $endpointIds)
                ->whereDoesntHave('requestDTO')
                ->orderBy('id')
                ->first();
            if ($dto !== null && $heir instanceof Endpoint) {
                $dto->update(['endpoint_id' => $heir->id]);
                $heir->update(['request_schema_id' => null]);
            } elseif ($dto !== null) {
                foreach ($dto->fields as $field) {
                    $resourceIds[] = $field->resource_id;
                }
                $dto->delete();
            }
            // The endpoint's own fields go by its `deleting` hook; examples and request history cascade.
            $endpoint->delete();
            $report['deleted'][] = ['key' => (string) $endpoint->source_key, 'name' => $endpoint->name ?? (string) $endpoint->source_key];
        }

        $this->deleteOrphanedResources($projectId, array_values(array_filter($resourceIds)), $keptResourceKeys, $localOwnerId);
        $this->deleteEmptyFolders($projectId, array_values(array_filter($folderIds)));

        return $report;
    }

    /**
     * Generated Resources (shared, or local to `$localOwnerId`) that a deleted row referenced and that
     * no contract and nothing else references any more; each one deleted frees the Resources its own
     * fields and parent pointed at, which are checked in turn.
     *
     * @param  list<string>  $resourceIds
     * @param  array<string, true>  $keptResourceKeys
     */
    private function deleteOrphanedResources(string $projectId, array $resourceIds, array $keptResourceKeys, ?string $localOwnerId): void
    {
        $queue = array_unique($resourceIds);
        while ($queue !== []) {
            /** @var \App\Models\Resource|null $resource */
            $resource = Resource::query()
                ->where('project_id', $projectId)
                ->whereKey(array_pop($queue))
                ->whereNotNull('source_key')
                ->where('local_owner_id', $localOwnerId)
                ->with('fields')
                ->first();
            if ($resource === null || isset($keptResourceKeys[$resource->source_key])) {
                continue;
            }
            $referenced = $resource->endpoints()->exists()
                || $resource->children()->exists()
                || Field::query()
                    ->where('resource_id', $resource->id)
                    ->where(fn ($q) => $q->where('fieldable_type', '!=', $resource->getMorphClass())->orWhere('fieldable_id', '!=', $resource->id))
                    ->exists();
            if ($referenced) {
                continue;
            }

            $freed = [...$resource->fields->pluck('resource_id')->filter()->all(), $resource->parent_id];
            $resource->delete();
            $queue = array_values(array_unique([...$queue, ...array_filter($freed)]));
        }
    }

    /** Folders the importer created that are left with no endpoint of any kind and no subfolder, then
     *  their parents likewise. A hand-made folder is never deleted, and neither is one a login area
     *  targets (deleting it would delete the target with it). Also called by the importer for
     *  folders its moved endpoints left.
     *
     *  @param  list<string>  $folderIds */
    public function deleteEmptyFolders(string $projectId, array $folderIds): void
    {
        $queue = array_unique($folderIds);
        while ($queue !== []) {
            /** @var Folder|null $folder */
            $folder = Folder::query()
                ->where('project_id', $projectId)
                ->whereKey(array_pop($queue))
                ->where('generated', true)
                ->first();
            if ($folder === null || $folder->endpoints()->exists() || $folder->children()->exists()
                || AuthAreaTarget::query()->where('folder_id', $folder->id)->exists()) {
                continue;
            }
            $parentId = $folder->parent_id;
            $folder->delete();
            if ($parentId !== null) {
                $queue[] = $parentId;
            }
        }
    }
}
