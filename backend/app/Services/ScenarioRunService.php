<?php

namespace App\Services;

use App\DataTransferObjects\ScenarioRunDTO;
use App\Models\ScenarioRun;
use App\Models\ScenarioSuite;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;

class ScenarioRunService extends BaseService
{
    public function __construct(private readonly ScenarioRun $scenarioRun) {}

    public function getModel(): Model
    {
        return $this->scenarioRun;
    }

    public function list(ScenarioSuite $suite): Collection
    {
        return $suite->runs()->with('creator:id,name')->get();
    }

    public function create(ScenarioSuite $suite, User $user, ScenarioRunDTO $dto): ScenarioRun
    {
        return $suite->runs()->create([
            ...$dto->toArray(),
            'created_by' => $user->id,
        ])->load('creator:id,name');
    }

    public function findForUser(User $user, string $id): ScenarioRun
    {
        /** @var ScenarioRun */
        return $this->getQuery()
            ->with('creator:id,name')
            ->whereHas('suite', fn ($q) => $q->whereHas('project', fn ($q2) => $q2->whereHas('members', fn ($q3) => $q3->where('user_id', $user->id))))
            ->findOrFail($id);
    }
}
