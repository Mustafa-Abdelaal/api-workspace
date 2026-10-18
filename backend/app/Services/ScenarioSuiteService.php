<?php

namespace App\Services;

use App\DataTransferObjects\ScenarioSuiteDTO;
use App\Models\Project;
use App\Models\ScenarioSuite;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class ScenarioSuiteService extends BaseService
{
    /** A suite's steps, each with whose local-only endpoint it is bound to, if any (ADR 037 §6.3). */
    private const STEPS = ['steps.endpoint:id,local_owner_id', 'steps.endpoint.localOwner:id,name'];

    public function __construct(private readonly ScenarioSuite $scenarioSuite) {}

    public function getModel(): Model
    {
        return $this->scenarioSuite;
    }

    public function list(Project $project): Collection
    {
        return $project->scenarioSuites()->with(self::STEPS)->get();
    }

    public function create(Project $project, User $user, ScenarioSuiteDTO $dto): ScenarioSuite
    {
        if ($dto->steps !== null) {
            $this->validateStepEndpoints($project, $user, $dto->steps, []);
        }

        $suite = $project->scenarioSuites()->create([
            ...$dto->toArray(),
            'created_by' => $user->id,
        ]);

        $suite->refresh();

        if ($dto->steps !== null) {
            $this->syncSteps($suite, $dto->steps);
        }

        return $suite->load(self::STEPS);
    }

    public function findForUser(User $user, string $id): ScenarioSuite
    {
        /** @var ScenarioSuite */
        return $this->getQuery()
            ->with(self::STEPS)
            ->whereHas('project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
            ->findOrFail($id);
    }

    public function update(ScenarioSuite $suite, User $user, ScenarioSuiteDTO $dto): ScenarioSuite
    {
        if ($dto->steps !== null) {
            $this->validateStepEndpoints($suite->project, $user, $dto->steps, $suite->steps->pluck('endpoint_id')->filter()->values()->all());
        }

        $suite->update($dto->toArray());

        if ($dto->steps !== null) {
            $this->syncSteps($suite, $dto->steps);
        }

        return $suite->load(self::STEPS);
    }

    public function delete(ScenarioSuite $suite): void
    {
        $suite->delete();
    }

    public function duplicate(ScenarioSuite $source, User $user): ScenarioSuite
    {
        $copy = $source->project->scenarioSuites()->create([
            'created_by' => $user->id,
            'name' => $source->name.' (copy)',
            'description' => $source->description,
            'thread_count' => $source->thread_count,
            'delay_ms' => $source->delay_ms,
        ]);

        foreach ($source->steps as $step) {
            $copy->steps()->create([
                'endpoint_id' => $step->endpoint_id,
                'sort_order' => $step->sort_order,
                'label' => $step->label,
                'method' => $step->method,
                'url' => $step->url,
                'headers' => $step->headers,
                'path_params' => $step->path_params,
                'body' => $step->body,
                'assertions' => $step->assertions,
                'extract' => $step->extract,
                'thread_count' => $step->thread_count,
                'delay_ms' => $step->delay_ms,
                'auth_type' => $step->auth_type,
                'auth_config' => $step->auth_config,
                'blocking' => $step->blocking,
            ]);
        }

        return $copy->load(self::STEPS);
    }

    /** A step binds a shared endpoint, the author's own local-only one (labelled for everyone, ADR 037
     *  §6.3), or one the suite's steps were already bound to, so a teammate can still save a suite with
     *  a step bound to someone else's local-only endpoint. Any other member's local-only id is a 422.
     *
     *  @param  list<string>  $alreadyBound */
    private function validateStepEndpoints(Project $project, User $user, array $stepsData, array $alreadyBound): void
    {
        Validator::validate($stepsData, [
            '*.endpoint_id' => ['nullable', Rule::exists('endpoints', 'id')
                ->where('project_id', $project->id)
                ->where(fn ($q) => $q->whereNull('local_owner_id')->orWhere('local_owner_id', $user->id)->orWhereIn('id', $alreadyBound))],
        ]);
    }

    private function syncSteps(ScenarioSuite $suite, array $stepsData): void
    {
        $suite->steps()->delete();

        foreach ($stepsData as $index => $stepData) {
            $suite->steps()->create([
                'endpoint_id' => $stepData['endpoint_id'] ?? null,
                'sort_order' => $stepData['sort_order'] ?? $index,
                'label' => $stepData['label'],
                'method' => $stepData['method'],
                'url' => $stepData['url'],
                'headers' => $stepData['headers'] ?? null,
                'path_params' => $stepData['path_params'] ?? null,
                'body' => $stepData['body'] ?? null,
                'assertions' => $stepData['assertions'] ?? null,
                'extract' => $stepData['extract'] ?? null,
                'thread_count' => $stepData['thread_count'] ?? null,
                'delay_ms' => $stepData['delay_ms'] ?? null,
                'auth_type' => $stepData['auth_type'] ?? null,
                'auth_config' => $stepData['auth_config'] ?? null,
                'blocking' => $stepData['blocking'] ?? true,
            ]);
        }
    }
}
