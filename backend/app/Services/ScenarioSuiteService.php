<?php

namespace App\Services;

use App\DataTransferObjects\ScenarioSuiteDTO;
use App\Models\AuthArea;
use App\Models\Project;
use App\Models\ScenarioStep;
use App\Models\ScenarioSuite;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ScenarioSuiteService extends BaseService
{
    /** A suite's steps, each with whose local-only endpoint it is bound to, if any (ADR 037 §6.3). */
    private const STEPS = ['steps.endpoint:id,local_owner_id', 'steps.endpoint.localOwner:id,name', 'steps.detachedDismissedBy:id,name'];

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

    /** Records who dismissed a detached step's note, and when (ADR 037 §6.4). `detached_from` stays,
     *  so the step keeps its marker; the first dismissal is kept. Any member may, as with every other
     *  Workflow edit. A step of another suite is a 404; a step that isn't detached is a 422. */
    public function dismissDetached(ScenarioSuite $suite, User $user, string $stepId): ScenarioSuite
    {
        /** @var ScenarioStep $step */
        $step = $suite->steps()->findOrFail($stepId);
        if ($step->detached_from === null) {
            throw ValidationException::withMessages([
                'step' => ['This step was not detached from a deleted endpoint.'],
            ]);
        }
        if ($step->detached_dismissed_at === null) {
            $step->update(['detached_dismissed_by' => $user->id, 'detached_dismissed_at' => now()]);
        }

        return $suite->load(self::STEPS);
    }

    /** Soft-deletes the suite: its steps and runs stay, so `restore()` can bring it all back, until
     *  `pruneDeleted()` removes it for good. */
    public function delete(ScenarioSuite $suite): void
    {
        $suite->delete();
    }

    /** A deleted suite of a project the user is a member of; a live, purged or unknown suite is a 404. */
    public function findDeletedForUser(User $user, string $id): ScenarioSuite
    {
        /** @var ScenarioSuite */
        return $this->trashedQuery()
            ->whereHas('project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
            ->findOrFail($id);
    }

    /** Brings a deleted suite back under its own id, with its steps and run history (Undo after delete). */
    public function restore(ScenarioSuite $suite): ScenarioSuite
    {
        $suite->restore();

        return $suite->load(self::STEPS);
    }

    /** Permanently deletes suites deleted more than a day ago; their steps and runs go with them by
     *  cascade. Returns how many were deleted. */
    public function pruneDeleted(): int
    {
        return $this->trashedQuery()
            ->where('deleted_at', '<=', now()->subDay())
            ->forceDelete();
    }

    /** Only soft-deleted suites. `getQuery()` is typed for any model, so it is narrowed here to reach
     *  the soft-delete builder methods.
     *
     *  @return Builder<ScenarioSuite> */
    private function trashedQuery(): Builder
    {
        /** @var Builder<ScenarioSuite> $query */
        $query = $this->getQuery();

        return $query->onlyTrashed();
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
                'detached_from' => $step->detached_from,
                'detached_dismissed_by' => $step->detached_dismissed_by,
                'detached_dismissed_at' => $step->detached_dismissed_at,
                'sort_order' => $step->sort_order,
                'label' => $step->label,
                'method' => $step->method,
                'url' => $step->url,
                'headers' => $step->headers,
                'path_params' => $step->path_params,
                'body' => $step->body,
                'body_mode' => $step->body_mode,
                'assertions' => $step->assertions,
                'extract' => $step->extract,
                'thread_count' => $step->thread_count,
                'delay_ms' => $step->delay_ms,
                'auth_type' => $step->auth_type,
                'auth_config' => $step->auth_config,
                'blocking' => $step->blocking,
                'enabled' => $step->enabled,
                'auth_login_id' => $step->auth_login_id,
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
            // "Run as" (ADR 039 §7): a login of one of this project's areas, never another project's.
            '*.auth_login_id' => ['nullable', Rule::exists('auth_logins', 'id')
                ->where(fn ($q) => $q->whereIn('auth_area_id', AuthArea::query()->where('project_id', $project->id)->select('id')))],
        ]);
    }

    /** Steps are replaced on every save. A step sent with the `id` of a saved step that sync detached
     *  (ADR 037 §6.4) keeps its `detached_from` and dismissal while it stays unbound; binding it to an
     *  endpoint again clears all three. The server's own values are kept, never the client's. */
    private function syncSteps(ScenarioSuite $suite, array $stepsData): void
    {
        $previous = $suite->steps()->whereNotNull('detached_from')->get()->keyBy('id');
        $suite->steps()->delete();

        foreach ($stepsData as $index => $stepData) {
            /** @var ScenarioStep|null $detached */
            $detached = ($stepData['endpoint_id'] ?? null) === null && is_string($stepData['id'] ?? null) ? $previous->get($stepData['id']) : null;
            $suite->steps()->create([
                'endpoint_id' => $stepData['endpoint_id'] ?? null,
                'detached_from' => $detached?->detached_from,
                'detached_dismissed_by' => $detached?->detached_dismissed_by,
                'detached_dismissed_at' => $detached?->detached_dismissed_at,
                'sort_order' => $stepData['sort_order'] ?? $index,
                'label' => $stepData['label'],
                'method' => $stepData['method'],
                'url' => $stepData['url'],
                'headers' => $stepData['headers'] ?? null,
                'path_params' => $stepData['path_params'] ?? null,
                'body' => $stepData['body'] ?? null,
                'body_mode' => $stepData['body_mode'] ?? null,
                'assertions' => $stepData['assertions'] ?? null,
                'extract' => $stepData['extract'] ?? null,
                'thread_count' => $stepData['thread_count'] ?? null,
                'delay_ms' => $stepData['delay_ms'] ?? null,
                'auth_type' => $stepData['auth_type'] ?? null,
                'auth_config' => $stepData['auth_config'] ?? null,
                'blocking' => $stepData['blocking'] ?? true,
                'enabled' => $stepData['enabled'] ?? true,
                'auth_login_id' => $stepData['auth_login_id'] ?? null,
            ]);
        }
    }
}
