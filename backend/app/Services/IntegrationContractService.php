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

/** Each push source's stored contract (ADR 031 §2). The `*ForImport` methods run on the push, inside
 *  the import's transaction and under the project's row lock, which also keeps the Manual push (a null
 *  environment) to one row; removing a contract takes the same lock. */
class IntegrationContractService extends BaseService
{
    public function __construct(
        private readonly IntegrationContract $integrationContract,
        private readonly ProjectService $projectService,
        private readonly EndpointService $endpointService,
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
        $contracts = $this->getQuery()
            ->where('project_integration_id', $integration->id)
            ->where(fn ($query) => $query->whereNull('environment_id')->orWhereHas('environment', fn ($q) => $q->whereNull('owner_id')))
            ->when($except !== null, fn ($query) => $query->whereKeyNot($except->id))
            ->get();
        foreach ($contracts as $contract) {
            foreach (array_keys($contract->contract['endpoints'] ?? []) as $key) {
                $keys[$key] = true;
            }
        }

        return $keys;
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
     * Drops one source's contract (ADR 031 §6), under the project's row lock so it can't interleave
     * with a push. Rows whose key the dropped contract had and no remaining contract has are marked
     * removed; dropping the last shared contract marks nothing, since no remaining source has
     * spoken. Only shared contracts and shared rows count (ADR 037 §3): dropping the actor's own
     * local contract marks nothing. A contract under another integration, or another member's local
     * contract, is a 404. The caller has checked that the actor owns the project.
     */
    public function deleteForIntegration(ProjectIntegration $integration, string $id, User $actor): void
    {
        DB::transaction(function () use ($integration, $id, $actor): void {
            $project = $this->projectService->lockForIntegration($integration);
            /** @var IntegrationContract $contract */
            $contract = $this->getQuery()
                ->where('project_integration_id', $integration->id)
                ->where(fn ($query) => $query->whereNull('environment_id')->orWhereHas('environment', Environment::visibleTo($actor)))
                ->with('environment')
                ->findOrFail($id);
            $dropped = $contract->contract['endpoints'] ?? [];
            $local = $contract->environment?->owner_id !== null;
            $contract->delete();

            if ($local || ! $this->hasSharedContract($integration)) {
                return;
            }
            $remaining = $this->otherEndpointKeysForImport($integration, null);
            $removed = $this->endpointService->listSourcedForImport($project)
                ->filter(fn (Endpoint $row) => $row->local_owner_id === null && isset($dropped[$row->source_key]) && ! isset($remaining[$row->source_key]) && $row->source_removed_at === null);
            if ($removed->isNotEmpty()) {
                $this->endpointService->markRemovedForImport($project, $removed->pluck('id')->all());
            }
        });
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
