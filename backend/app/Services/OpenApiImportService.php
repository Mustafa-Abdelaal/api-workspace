<?php

namespace App\Services;

use App\DataTransferObjects\EndpointDTO;
use App\DataTransferObjects\FieldDTO;
use App\DataTransferObjects\OpenApiImportDTO;
use App\DataTransferObjects\ProjectDTO;
use App\Enums\AuthType;
use App\Models\Endpoint;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\Resource;
use App\Models\User;
use App\Services\SourceSync\ImportPlan;
use App\Services\SourceSync\ImportResult;
use App\Services\SourceSync\OpenApiMapper;
use App\Services\SourceSync\PlannedEndpoint;
use App\Services\SourceSync\PlannedField;
use App\Services\SourceSync\PlannedResource;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

/**
 * The OpenAPI importer (ADR 028): maps a document onto a project with the DB-free
 * `SourceSync\OpenApiMapper`, then writes each row through its owning service. Endpoints are
 * updated by `source_key` instead of being duplicated, and only `added`/`changed` ones are
 * written; an import where nothing was added, changed or removed writes nothing but the missing
 * server seeds.
 */
class OpenApiImportService
{
    public function __construct(
        private readonly OpenApiMapper $openApiMapper,
        private readonly ProjectService $projectService,
        private readonly ProjectIntegrationService $projectIntegrationService,
        private readonly ProjectVariableService $projectVariableService,
        private readonly FolderService $folderService,
        private readonly EndpointService $endpointService,
        private readonly ResourceService $resourceService,
        private readonly RequestDTOService $requestDTOService,
        private readonly FieldService $fieldService,
    ) {}

    /**
     * The push (`PUT /api/integrations/{key}/sync`): acts as the integration (ADR 027 §3) and is the
     * only way in that marks removals, since a push is the whole contract. A failure outside a dry run
     * is also recorded on the integration, outside the rolled-back transaction.
     */
    public function importForIntegration(ProjectIntegration $integration, OpenApiImportDTO $dto): ImportResult
    {
        try {
            return $this->run(
                $dto,
                fn () => $this->projectService->lockForIntegration($integration),
                markRemovals: true,
                afterApply: function (ImportResult $result) use ($integration, $dto): void {
                    $this->projectIntegrationService->recordPush($integration, $result->status, $result->summary, $dto->source, null);
                },
            );
        } catch (HttpException $e) {
            if (! $dto->dryRun && $e->getPrevious() !== null) {
                $this->projectIntegrationService->recordPush(
                    $integration,
                    ImportResult::STATUS_FAILED,
                    null,
                    $dto->source,
                    Str::limit(class_basename($e->getPrevious()).': '.$e->getPrevious()->getMessage(), 1000),
                );
            }

            throw $e;
        }
    }

    /** The file import (`POST /api/projects/{project}/openapi-import`): acts as `$user`, who must be
     *  allowed to edit the project (ADR 025). It adds and updates but never marks removals, since a
     *  file may be one service among several in the project (ADR 028 §1). */
    public function importForUser(Project $project, User $user, OpenApiImportDTO $dto): ImportResult
    {
        return $this->run($dto, fn () => $this->projectService->lockForUser($project, $user), markRemovals: false);
    }

    /** The file import into a new project (`POST /api/openapi-import`): the project is created in the
     *  same transaction, so a dry run previews it without keeping it and a failure leaves no empty
     *  project behind. */
    public function importIntoNewProject(User $user, ProjectDTO $projectDTO, OpenApiImportDTO $dto): ImportResult
    {
        $result = $this->run(
            $dto,
            fn () => $this->projectService->lockForUser($this->projectService->create($user, $projectDTO), $user),
            markRemovals: false,
        );

        // A dry run's project was rolled back with everything else.
        return $dto->dryRun ? $result->forProject(null) : $result;
    }

    /**
     * One import in one transaction: `$lock` resolves (and, for a user, authorizes) the project and
     * row-locks it, so imports into one project run one at a time (ADR 028 §2); its 404 or 422 is
     * passed on as is. A dry run is the real import rolled back. Any later failure rolls back and is
     * a 500 whose previous exception is the cause.
     *
     * @param  \Closure(): Project  $lock
     * @param  (\Closure(ImportResult): void)|null  $afterApply  runs inside the transaction, never on a dry run
     */
    private function run(OpenApiImportDTO $dto, \Closure $lock, bool $markRemovals, ?\Closure $afterApply = null): ImportResult
    {
        DB::beginTransaction();
        try {
            $project = $lock();
        } catch (Throwable $e) {
            DB::rollBack();

            throw $e;
        }

        try {
            $result = $this->apply($project, $this->openApiMapper->map($dto->spec), $markRemovals)
                ->forProject($project->id);

            if ($dto->dryRun) {
                DB::rollBack();

                return $result->asDryRun();
            }

            if ($afterApply !== null) {
                $afterApply($result);
            }
            DB::commit();

            return $result;
        } catch (Throwable $e) {
            DB::rollBack();
            report($e);

            throw new HttpException(500, 'The import could not be applied.', $e);
        }
    }

    private function apply(Project $project, ImportPlan $plan, bool $markRemovals): ImportResult
    {
        $existing = $this->endpointService->listSourcedForImport($project)->keyBy('source_key');
        $summary = ['added' => 0, 'changed' => 0, 'removed' => 0, 'unchanged' => 0];
        $changes = [];
        $writes = [];
        $planned = [];

        foreach ($plan->endpoints as $endpoint) {
            $planned[$endpoint->key] = true;
            /** @var Endpoint|null $row */
            $row = $existing->get($endpoint->key);
            // An endpoint at the root that the document files in a folder is `changed`: the folder it was
            // in was deleted (which re-homes its endpoints to the root), so it is put back.
            if ($row !== null && $row->source_hash === $endpoint->hash && $row->source_removed_at === null && ! $this->isMisplaced($row, $endpoint)) {
                $summary['unchanged']++;

                continue;
            }
            // A key that comes back after a removal is `changed`, and its removal mark is cleared.
            $change = $row === null ? 'added' : 'changed';
            $summary[$change]++;
            $changes[] = ['key' => $endpoint->key, 'change' => $change, 'name' => $row->name ?? $endpoint->name];
            $writes[] = [$endpoint, $row];
        }

        // Removed (push only): gone from the document and not already marked, so a removal is
        // reported once.
        $removed = $markRemovals
            ? $existing->filter(fn (Endpoint $row) => ! isset($planned[$row->source_key]) && $row->source_removed_at === null)->values()
            : new Collection;
        foreach ($removed as $row) {
            $summary['removed']++;
            $changes[] = ['key' => $row->source_key, 'change' => 'removed', 'name' => $row->name ?? $row->source_key];
        }

        $this->seedServers($project, $plan);

        if ($writes === [] && $removed->isEmpty()) {
            return new ImportResult(ImportResult::STATUS_UNCHANGED, $summary, []);
        }

        $sourcedResources = $this->resourceService->listSourcedForImport($project);
        $resourceIds = $this->writeResources($project, $plan->resources, $sourcedResources);
        $folderIds = [];
        foreach ($writes as [$endpoint, $row]) {
            $this->writeEndpoint($project, $endpoint, $row, $resourceIds, $sourcedResources, $folderIds);
        }
        if ($removed->isNotEmpty()) {
            $this->endpointService->markRemovedForImport($project, $removed->pluck('id')->all());
        }

        return new ImportResult(ImportResult::STATUS_APPLIED, $summary, $changes);
    }

    /** An absolute server URL seeds an empty base URL; server variables become project variables.
     *  Neither is ever overwritten, so this runs even when nothing else changed. */
    private function seedServers(Project $project, ImportPlan $plan): void
    {
        if ($plan->baseUrl !== null) {
            $this->projectService->seedBaseUrlForImport($project, $plan->baseUrl);
        }
        foreach ($plan->serverVariables as $name => $default) {
            $this->projectVariableService->createIfMissingForImport($project, $name, $default);
        }
    }

    /**
     * Every reachable component's Resource is found or created first, so fields can link to any of
     * them, then each one's fields are rewritten.
     *
     * @param  list<PlannedResource>  $resources
     * @return array<string, string> source key => Resource id
     */
    private function writeResources(Project $project, array $resources, Collection $sourcedResources): array
    {
        $models = [];
        foreach ($resources as $planned) {
            $models[$planned->sourceKey] = $this->resource($project, $planned, $sourcedResources);
        }
        $ids = array_map(fn (Resource $resource) => $resource->id, $models);

        foreach ($resources as $planned) {
            $this->fieldService->syncForImport($project, $models[$planned->sourceKey], $this->fieldDTOs($planned->fields, $ids));
        }

        return $ids;
    }

    /**
     * @param  array<string, string>  $resourceIds
     * @param  array<string, string>  $folderIds
     */
    private function writeEndpoint(
        Project $project,
        PlannedEndpoint $planned,
        ?Endpoint $row,
        array $resourceIds,
        Collection $sourcedResources,
        array &$folderIds,
    ): void {
        if ($row !== null && $row->source_hash === $planned->hash && $row->source_removed_at === null) {
            // Only the folder is out of place; the contract is current and the rest belongs to people.
            $this->endpointService->placeInFolderForImport($project, $row, $this->folder($project, $planned->folderPath, $folderIds));

            return;
        }

        $resourceId = null;
        if ($planned->inlineResponse !== null) {
            $inline = $this->resource($project, $planned->inlineResponse, $sourcedResources);
            $this->fieldService->syncForImport($project, $inline, $this->fieldDTOs($planned->inlineResponse->fields, $resourceIds));
            $resourceId = $inline->id;
        } elseif ($planned->responseResourceKey !== null) {
            $resourceId = $resourceIds[$planned->responseResourceKey] ?? null;
        }

        // Contract parts (ADR 028 §3). Path-param values the user typed are kept; query params only
        // gain the keys they don't have yet.
        $currentPathParams = $row?->getAttribute('path_params');
        $currentPathParams = is_array($currentPathParams) ? $currentPathParams : [];
        $pathParams = [];
        foreach ($planned->pathParamKeys as $key) {
            $pathParams[$key] = is_string($currentPathParams[$key] ?? null) ? $currentPathParams[$key] : '';
        }
        $contract = [
            'method' => $planned->method,
            'path' => $planned->path,
            'path_params' => $pathParams === [] ? null : $pathParams,
            'resource_id' => $resourceId,
            'response_shape' => $planned->responseShape,
            'response_wrapped' => $planned->responseWrapped,
            'request_schema_id' => null,
        ];
        $queryParams = $this->queryParams($row, $planned);
        if ($queryParams !== null) {
            $contract['query_params'] = $queryParams;
        }

        if ($row === null) {
            $endpoint = $this->endpointService->createForImport($project, EndpointDTO::fromArray([
                ...$contract,
                'name' => $planned->name,
                'description' => $planned->description,
                'folder_id' => $this->folder($project, $planned->folderPath, $folderIds),
                'auth_type' => $planned->authNone ? AuthType::None->value : AuthType::Inherit->value,
                'body' => $planned->body,
                'body_mode' => $planned->bodyMode,
            ]), $planned->key, $planned->hash);
        } else {
            $endpoint = $this->endpointService->updateContractForImport($project, $row, EndpointDTO::fromArray($contract), $planned->hash);
            if ($this->isMisplaced($row, $planned)) {
                $this->endpointService->placeInFolderForImport($project, $endpoint, $this->folder($project, $planned->folderPath, $folderIds));
            }
        }

        // The keys the endpoint adds to its Resource are contract too (ADR 030 §2).
        if ($planned->responseFields !== [] || $row !== null) {
            $this->fieldService->syncForImport($project, $endpoint, $this->fieldDTOs($planned->responseFields, $resourceIds));
        }

        $requestDTO = $planned->requestFields === []
            ? $this->requestDTOService->findOwnedForImport($project, $endpoint)
            : $this->requestDTOService->findOrCreateOwnedForImport($project, $endpoint);
        if ($requestDTO !== null) {
            $this->fieldService->syncForImport($project, $requestDTO, $this->fieldDTOs($planned->requestFields, $resourceIds));
        }
    }

    /** At the project root although the document files it in a folder. A person who moves it to the
     *  root on purpose gets it put back by the next import (ADR 029). */
    private function isMisplaced(Endpoint $row, PlannedEndpoint $planned): bool
    {
        return $row->folder_id === null && $planned->folderPath !== [];
    }

    /** The rows to write, or null when the endpoint already has every documented key. @return list<array>|null */
    private function queryParams(?Endpoint $row, PlannedEndpoint $planned): ?array
    {
        if ($row === null) {
            return $planned->queryParams === [] ? null : $planned->queryParams;
        }

        $rows = $row->getAttribute('query_params');
        $rows = is_array($rows) ? array_values($rows) : [];
        $keys = array_map(fn (mixed $param) => is_array($param) ? ($param['key'] ?? null) : null, $rows);
        $added = array_values(array_filter($planned->queryParams, fn (array $param) => ! in_array($param['key'], $keys, true)));

        return $added === [] ? null : [...$rows, ...$added];
    }

    private function resource(Project $project, PlannedResource $planned, Collection $sourcedResources): Resource
    {
        /** @var \App\Models\Resource|null $resource */
        $resource = $sourcedResources->get($planned->sourceKey);
        if ($resource === null) {
            $resource = $this->resourceService->createForImport($project, $planned->sourceKey, $planned->name, $planned->fallbackName);
            $sourcedResources->put($planned->sourceKey, $resource);
        }

        return $resource;
    }

    /**
     * Finds or creates each folder of the path (scope, then `tags[0]`) under its parent; null for the project root.
     *
     * @param  list<string>  $path
     * @param  array<string, string>  $folderIds  cache for this import, keyed by the path so far
     */
    private function folder(Project $project, array $path, array &$folderIds): ?string
    {
        $parentId = null;
        $prefix = '';
        foreach ($path as $name) {
            $prefix .= "\0".$name;
            $parentId = $folderIds[$prefix] ??= $this->folderService->findOrCreateForImport($project, $parentId, $name)->id;
        }

        return $parentId;
    }

    /**
     * @param  list<PlannedField>  $fields
     * @param  array<string, string>  $resourceIds
     * @return list<FieldDTO>
     */
    private function fieldDTOs(array $fields, array $resourceIds): array
    {
        return array_map(fn (PlannedField $field) => FieldDTO::fromArray([
            'name' => $field->name,
            'type' => $field->type,
            'required' => $field->required,
            'nullable' => $field->nullable,
            'default_value' => $field->defaultValue,
            'example' => $field->example,
            'enum_values' => $field->enumValues,
            'resource_id' => $field->resourceKey !== null ? ($resourceIds[$field->resourceKey] ?? null) : null,
            'description' => $field->description,
        ]), $fields);
    }
}
