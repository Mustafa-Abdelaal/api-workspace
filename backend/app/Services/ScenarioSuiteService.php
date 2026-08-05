<?php

namespace App\Services;

use App\DataTransferObjects\ScenarioSuiteDTO;
use App\Models\Project;
use App\Models\ScenarioSuite;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;

class ScenarioSuiteService extends BaseService
{
    public function __construct(private readonly ScenarioSuite $scenarioSuite) {}

    public function getModel(): Model
    {
        return $this->scenarioSuite;
    }

    public function list(Project $project): Collection
    {
        return $project->scenarioSuites()->with('steps')->get();
    }

    public function create(Project $project, User $user, ScenarioSuiteDTO $dto): ScenarioSuite
    {
        $suite = $project->scenarioSuites()->create([
            ...$dto->toArray(),
            'created_by' => $user->id,
        ]);

        $suite->refresh();

        if ($dto->steps !== null) {
            $this->syncSteps($suite, $dto->steps);
        }

        return $suite->load('steps');
    }

    public function findForUser(User $user, string $id): ScenarioSuite
    {
        /** @var ScenarioSuite */
        return $this->getQuery()
            ->with('steps')
            ->whereHas('project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
            ->findOrFail($id);
    }

    public function update(ScenarioSuite $suite, ScenarioSuiteDTO $dto): ScenarioSuite
    {
        $suite->update($dto->toArray());

        if ($dto->steps !== null) {
            $this->syncSteps($suite, $dto->steps);
        }

        return $suite->load('steps');
    }

    public function delete(ScenarioSuite $suite): void
    {
        $suite->delete();
    }

    private function syncSteps(ScenarioSuite $suite, array $stepsData): void
    {
        $suite->steps()->delete();

        foreach ($stepsData as $index => $stepData) {
            $suite->steps()->create([
                'sort_order' => $stepData['sort_order'] ?? $index,
                'label' => $stepData['label'],
                'method' => $stepData['method'],
                'url' => $stepData['url'],
                'headers' => $stepData['headers'] ?? null,
                'body' => $stepData['body'] ?? null,
                'assertions' => $stepData['assertions'] ?? null,
                'extract' => $stepData['extract'] ?? null,
                'thread_count' => $stepData['thread_count'] ?? null,
                'delay_ms' => $stepData['delay_ms'] ?? null,
            ]);
        }
    }
}
