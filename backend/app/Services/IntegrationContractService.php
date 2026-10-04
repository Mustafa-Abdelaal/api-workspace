<?php

namespace App\Services;

use App\Models\IntegrationContract;
use App\Models\ProjectIntegration;
use Illuminate\Database\Eloquent\Model;

/** Each push source's stored contract (ADR 031 §2). Every method here runs on the push, inside the
 *  import's transaction and under the project's row lock, which also keeps the Manual push (a null
 *  environment) to one row. */
class IntegrationContractService extends BaseService
{
    public function __construct(
        private readonly IntegrationContract $integrationContract,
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

    /** Import path: every endpoint key in the integration's contracts other than `$except`'s.
     *  @return array<string, true> */
    public function otherEndpointKeysForImport(ProjectIntegration $integration, ?IntegrationContract $except): array
    {
        $keys = [];
        $contracts = $this->getQuery()
            ->where('project_integration_id', $integration->id)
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
}
