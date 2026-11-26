<?php

namespace App\Services;

use App\Models\Endpoint;
use App\Models\Environment;
use App\Models\IntegrationContract;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;

/** Each push source's stored contract (ADR 031 §2). The `*ForImport` methods run on the push, inside
 *  the import's transaction and under the project's row lock, which also keeps the Manual push (a null
 *  environment) to one row; removing a contract takes the same lock. */
class IntegrationContractService extends BaseService
{
    /** How many endpoints a readiness gap lists; its count covers them all. */
    public const READINESS_LIST_CAP = 50;

    public function __construct(
        private readonly IntegrationContract $integrationContract,
        private readonly ProjectService $projectService,
        private readonly EndpointService $endpointService,
        private readonly SyncDeletionService $syncDeletionService,
    ) {}

    public function getModel(): Model
    {
        return $this->integrationContract;
    }

    /** Import path: the source's current contract, or null before its first push. */
    public function findForImport(ProjectIntegration $integration, ?string $environmentId): ?IntegrationContract
    {
        /** @var IntegrationContract|null */
        return $this->getQuery()
            ->where('project_integration_id', $integration->id)
            ->where('environment_id', $environmentId)
            ->first();
    }

    /** Import path: every endpoint key in the integration's **shared** contracts other than
     *  `$except`'s. A member's local contract never keeps a shared row (ADR 037 §3).
     *
     *  @return array<string, true> */
    public function otherEndpointKeysForImport(ProjectIntegration $integration, ?IntegrationContract $except): array
    {
        $keys = [];
        foreach ($this->otherSharedContracts($integration, $except) as $contract) {
            foreach (array_keys($contract->contract['endpoints'] ?? []) as $key) {
                $keys[$key] = true;
            }
        }

        return $keys;
    }

    /** Import path: the query keys each endpoint has in the integration's **shared** contracts other
     *  than `$except`'s, so a key one source dropped isn't taken off a row another still documents
     *  (ADR 038 §3).
     *
     *  @return array<string, array<string, true>> endpoint key => query key => true */
    public function otherQueryKeysForImport(ProjectIntegration $integration, ?IntegrationContract $except): array
    {
        $keys = [];
        foreach ($this->otherSharedContracts($integration, $except) as $contract) {
            foreach ($contract->contract['endpoints'] ?? [] as $endpointKey => $endpoint) {
                foreach ($endpoint['query_params'] ?? [] as $param) {
                    $keys[$endpointKey][$param['key']] = true;
                }
            }
        }

        return $keys;
    }

    /** Import path: the folder path each endpoint has before collapse in the integration's **shared**
     *  contracts other than the source's own (ADR 037 keeps a member's local push on its own
     *  document), so a shared push counts the folders the other shared environments still hold and an
     *  endpoint doesn't flip folders between deploys (UX-sync-folder-counts-across-environments). The
     *  source's own contract is found by environment name; the first path per key wins, from the
     *  contract with the smallest id; an endpoint stored before folders were kept has no `folder` and
     *  is not counted.
     *
     *  @return array<string, list<string>> endpoint key => folder path before collapse */
    public function otherFolderPathsForImport(ProjectIntegration $integration, ?string $environmentName): array
    {
        $paths = [];
        $contracts = $this->otherSharedContracts($integration, null);
        $contracts->load('environment');
        foreach ($contracts->sortBy('id') as $contract) {
            $own = $environmentName === null
                ? $contract->environment_id === null
                : ($contract->environment !== null && $contract->environment->name === $environmentName);
            if ($own) {
                continue;
            }
            foreach ($contract->contract['endpoints'] ?? [] as $key => $endpoint) {
                if (! is_array($endpoint['folder'] ?? null)) {
                    continue;
                }
                $paths[$key] ??= $endpoint['folder'];
            }
        }

        return $paths;
    }

    /** @return Collection<int, IntegrationContract> every shared contract of the integration but `$except` */
    private function otherSharedContracts(ProjectIntegration $integration, ?IntegrationContract $except): Collection
    {
        /** @var Collection<int, IntegrationContract> */
        return $this->getQuery()
            ->where('project_integration_id', $integration->id)
            ->where(fn ($query) => $query->whereNull('environment_id')->orWhereHas('environment', fn ($q) => $q->whereNull('owner_id')))
            ->when($except !== null, fn ($query) => $query->whereKeyNot($except->id))
            ->get();
    }

    /** Import path: replaces (or creates) the source's contract after a push that isn't a dry run,
     *  whatever its status. */
    public function saveForImport(
        ProjectIntegration $integration,
        ?IntegrationContract $current,
        ?string $environmentId,
        array $contract,
        ?array $source,
        array $summary,
    ): IntegrationContract {
        $attributes = ['contract' => $contract, 'source' => $source, 'summary' => $summary, 'synced_at' => now()];
        if ($current !== null) {
            $current->update($attributes);

            return $current;
        }

        /** @var IntegrationContract */
        return $this->getQuery()->create([
            ...$attributes,
            'project_integration_id' => $integration->id,
            'environment_id' => $environmentId,
        ]);
    }

    /** The project's stored contracts, most recently synced first (ADR 031 §6). Sorted here, not in
     *  SQL: a MySQL sort carries each row's whole `contract`, which for a large push overflows the
     *  server's sort buffer ("Out of sort memory"); a project has only a handful of rows. The caller
     *  has checked membership. Another member's local contract is left out (ADR 037 §3).
     *
     *  @return Collection<int, IntegrationContract> */
    public function listForProject(Project $project, User $viewer): Collection
    {
        /** @var Collection<int, IntegrationContract> $contracts */
        $contracts = $this->getQuery()
            ->whereHas('integration', fn ($query) => $query->where('project_id', $project->id))
            ->where(fn ($query) => $query->whereNull('environment_id')->orWhereHas('environment', Environment::visibleTo($viewer)))
            ->with('environment')
            ->get();

        return $contracts->sortBy([['synced_at', 'desc'], ['id', 'asc']])->values();
    }

    /**
     * The endpoint's stored contract in each of its project's contracts that has its key, with its
     * response Resource's own fields from that contract (ADR 031 §6), most recently synced first. An
     * endpoint no import made has none. The caller has checked membership.
     *
     * @return list<array{contract: IntegrationContract, endpoint: array<string, mixed>, resource_fields: list<array<string, mixed>>}>
     */
    public function listForEndpoint(Endpoint $endpoint, User $viewer): array
    {
        if ($endpoint->source_key === null) {
            return [];
        }

        $entries = [];
        foreach ($this->listForProject($endpoint->project, $viewer) as $contract) {
            /** @var IntegrationContract $contract */
            /** @var array<string, mixed>|null $stored */
            $stored = $contract->contract['endpoints'][$endpoint->source_key] ?? null;
            if ($stored === null) {
                continue;
            }
            /** @var string|null $resourceKey */
            $resourceKey = $stored['response']['resource'] ?? null;
            $entries[] = [
                'contract' => $contract,
                'endpoint' => $stored,
                'resource_fields' => $resourceKey === null ? [] : ($contract->contract['resources'][$resourceKey]['fields'] ?? []),
            ];
        }

        return $entries;
    }

    /**
     * What the integration's latest shared push leaves its readers without, read from the stored
     * contract at view time (ADR 028: no run history): endpoints whose synced row has no description,
     * request fields with no example, default or allowed values, and endpoints with no response
     * Resource or fields. Each gap's list is sorted by path and capped at READINESS_LIST_CAP; its count is not. Before
     * the first shared push every gap is empty. The caller has checked membership.
     *
     * @return array{contract: IntegrationContract|null, gaps: array<string, array{count: int, endpoints: list<array{id: string|null, method: string, path: string}>}>}
     */
    public function readinessForIntegration(ProjectIntegration $integration): array
    {
        $gaps = ['no_description' => [], 'no_example' => [], 'no_response_shape' => []];
        $counts = ['no_description' => 0, 'no_example' => 0, 'no_response_shape' => 0];
        $contract = $this->otherSharedContracts($integration, null)
            ->sortBy([['synced_at', 'desc'], ['id', 'asc']])
            ->first();

        if ($contract !== null) {
            $contract->load('environment');
            $rows = $this->endpointService->listSourcedForImport($integration->project)
                ->whereNull('local_owner_id')
                ->keyBy('source_key');
            foreach ($contract->contract['endpoints'] ?? [] as $key => $stored) {
                /** @var Endpoint|null $row */
                $row = $rows->get($key);
                $entry = ['id' => $row?->id, 'method' => (string) $stored['method'], 'path' => (string) $stored['path']];
                if ($row !== null && trim((string) $row->description) === '') {
                    $counts['no_description']++;
                    $gaps['no_description'][] = $entry;
                }
                $missing = count(array_filter($stored['request_fields'] ?? [], fn (array $field) => ($field['example'] ?? null) === null && ($field['default_value'] ?? null) === null && empty($field['enum_values'])));
                if ($missing > 0) {
                    $counts['no_example'] += $missing;
                    $gaps['no_example'][] = $entry;
                }
                if (($stored['response']['resource'] ?? null) === null && ($stored['response']['fields'] ?? []) === []) {
                    $counts['no_response_shape']++;
                    $gaps['no_response_shape'][] = $entry;
                }
            }
        }

        // MySQL's JSON column reorders the contract's keys, so the lists are sorted here.
        $result = [];
        foreach ($gaps as $name => $endpoints) {
            usort($endpoints, fn (array $a, array $b) => [$a['path'], $a['method']] <=> [$b['path'], $b['method']]);
            $result[$name] = ['count' => $counts[$name], 'endpoints' => array_slice($endpoints, 0, self::READINESS_LIST_CAP)];
        }

        return ['contract' => $contract, 'gaps' => $result];
    }

    /** Import and removal path: every Resource key in the integration's shared contracts, and in
     *  `$localOwner`'s local contract when given, other than `$except`'s. Sync deletion keeps those
     *  Resources (ADR 037 §5).
     *
     *  @return array<string, true> */
    public function resourceKeysForDeletion(ProjectIntegration $integration, ?IntegrationContract $except, ?User $localOwner): array
    {
        $keys = [];
        $contracts = $this->getQuery()
            ->where('project_integration_id', $integration->id)
            ->where(fn ($query) => $query->whereNull('environment_id')->orWhereHas(
                'environment',
                fn ($q) => $q->where(fn ($owner) => $owner->whereNull('owner_id')->when($localOwner !== null, fn ($mine) => $mine->orWhere('owner_id', $localOwner?->id))),
            ))
            ->when($except !== null, fn ($query) => $query->whereKeyNot($except->id))
            ->get();
        foreach ($contracts as $contract) {
            foreach (array_keys($contract->contract['resources'] ?? []) as $key) {
                $keys[$key] = true;
            }
        }

        return $keys;
    }

    /**
     * Drops one source's contract (ADR 031 §6, ADR 037 §5), under the project's row lock so it can't
     * interleave with a push. Every shared synced endpoint no remaining shared contract has is then
     * deleted through the sync delete path, rows still marked "Removed from source" included. Dropping
     * the last shared contract deletes nothing, since no remaining source has spoken, and dropping the
     * actor's own local contract deletes nothing (ADR 037 §3). A removal that would delete more than
     * the safety net allows is refused with 409 unless `$allowMassDelete`. A contract under another
     * integration, or another member's local contract, is a 404. The caller has checked that the
     * actor owns the project.
     */
    public function deleteForIntegration(ProjectIntegration $integration, string $id, User $actor, bool $allowMassDelete): void
    {
        DB::transaction(function () use ($integration, $id, $actor, $allowMassDelete): void {
            $outcome = $this->removeContract($integration, $id, $actor);
            if ($outcome['mass_delete'] && ! $allowMassDelete) {
                $count = count($outcome['deleted']);
                throw new HttpException(409, "Removing this contract would delete {$count} of the project's {$outcome['synced']} synced endpoints. Confirm the mass deletion to remove it.");
            }
        });
    }

    /**
     * What removing the contract would delete and detach, without removing it: the removal run and
     * rolled back, like a push's dry run. Same 404s as `deleteForIntegration`.
     *
     * @return array{deleted: list<array{key: string, name: string}>, detached_steps: list<array<string, string>>, synced: int, mass_delete: bool}
     */
    public function previewRemovalForIntegration(ProjectIntegration $integration, string $id, User $actor): array
    {
        DB::beginTransaction();
        try {
            return $this->removeContract($integration, $id, $actor);
        } finally {
            DB::rollBack();
        }
    }

    /** @return array{deleted: list<array{key: string, name: string}>, detached_steps: list<array<string, string>>, synced: int, mass_delete: bool} */
    private function removeContract(ProjectIntegration $integration, string $id, User $actor): array
    {
        $project = $this->projectService->lockForIntegration($integration);
        /** @var IntegrationContract $contract */
        $contract = $this->getQuery()
            ->where('project_integration_id', $integration->id)
            ->where(fn ($query) => $query->whereNull('environment_id')->orWhereHas('environment', Environment::visibleTo($actor)))
            ->with('environment')
            ->findOrFail($id);
        $local = $contract->environment?->owner_id !== null;
        $contract->delete();

        $shared = $this->endpointService->listSourcedForImport($project)->whereNull('local_owner_id');
        if ($local || ! $this->hasSharedContract($integration)) {
            return ['deleted' => [], 'detached_steps' => [], 'synced' => $shared->count(), 'mass_delete' => false];
        }
        $remaining = $this->otherEndpointKeysForImport($integration, null);
        $ids = $shared->filter(fn (Endpoint $row) => ! isset($remaining[$row->source_key]))->pluck('id')->values()->all();
        $report = $this->syncDeletionService->deleteEndpoints($project->id, $ids, $this->resourceKeysForDeletion($integration, null, null), null);

        return [...$report, 'synced' => $shared->count(), 'mass_delete' => SyncDeletionService::isMassDelete(count($ids), $shared->count())];
    }

    /** Whether the integration still has a shared contract (an environment's or the Manual push). */
    private function hasSharedContract(ProjectIntegration $integration): bool
    {
        return $this->getQuery()
            ->where('project_integration_id', $integration->id)
            ->where(fn ($query) => $query->whereNull('environment_id')->orWhereHas('environment', fn ($q) => $q->whereNull('owner_id')))
            ->exists();
    }
}
