<?php

namespace App\Services;

use App\DataTransferObjects\EndpointDTO;
use App\DataTransferObjects\FieldDTO;
use App\DataTransferObjects\OpenApiImportDTO;
use App\Enums\AuthType;
use App\Models\Endpoint;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\Resource;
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
     * only way in that marks removals, since a push is the whole contract. A dry run is the real
     * import rolled back. Any failure rolls back and is a 500; outside a dry run it is also recorded
     * on the integration, outside the rolled-back transaction.
     */
    public function importForIntegration(ProjectIntegration $integration, OpenApiImportDTO $dto): ImportResult
    {
        DB::beginTransaction();
        try {
            $project = $this->projectService->lockForIntegration($integration);
            $integration->setRelation('project', $project);
            $result = $this->apply($integration, $project, $this->openApiMapper->map($dto->spec));

            if ($dto->dryRun) {
                DB::rollBack();

                return $result->asDryRun();
            }

            $this->projectIntegrationService->recordPush($integration, $result->status, $result->summary, $dto->source, null);
            DB::commit();

            return $result;
        } catch (Throwable $e) {
            DB::rollBack();
            report($e);
            if (! $dto->dryRun) {
                $this->projectIntegrationService->recordPush(
                    $integration,
                    ImportResult::STATUS_FAILED,
                    null,
                    $dto->source,
                    Str::limit(class_basename($e).': '.$e->getMessage(), 1000),
                );
            }

            throw new HttpException(500, 'The import could not be applied.', $e);
        }
    }

    private function apply(ProjectIntegration $integration, Project $project, ImportPlan $plan): ImportResult
    {
        $existing = $this->endpointService->listSourcedForIntegration($integration)->keyBy('source_key');
        $summary = ['added' => 0, 'changed' => 0, 'removed' => 0, 'unchanged' => 0];
        $changes = [];
        $writes = [];
        $planned = [];

        foreach ($plan->endpoints as $endpoint) {
            $planned[$endpoint->key] = true;
            /** @var Endpoint|null $row */
            $row = $existing->get($endpoint->key);
            if ($row !== null && $row->source_hash === $endpoint->hash && $row->source_removed_at === null) {
                $summary['unchanged']++;

                continue;
            }
            // A key that comes back after a removal is `changed`, and its removal mark is cleared.
            $change = $row === null ? 'added' : 'changed';
            $summary[$change]++;
            $changes[] = ['key' => $endpoint->key, 'change' => $change, 'name' => $row->name ?? $endpoint->name];
            $writes[] = [$endpoint, $row];
        }

        // Removed: gone from the document and not already marked, so a removal is reported once.
        $removed = $existing->filter(
            fn (Endpoint $row) => ! isset($planned[$row->source_key]) && $row->source_removed_at === null
        )->values();
        foreach ($removed as $row) {
            $summary['removed']++;
            $changes[] = ['key' => $row->source_key, 'change' => 'removed', 'name' => $row->name ?? $row->source_key];
        }

        $this->seedServers($integration, $project, $plan);

        if ($writes === [] && $removed->isEmpty()) {
            return new ImportResult(ImportResult::STATUS_UNCHANGED, $summary, []);
        }

        $sourcedResources = $this->resourceService->listSourcedForIntegration($integration);
        $resourceIds = $this->writeResources($integration, $plan->resources, $sourcedResources);
        $folderIds = [];
        foreach ($writes as [$endpoint, $row]) {
            $this->writeEndpoint($integration, $endpoint, $row, $resourceIds, $sourcedResources, $folderIds);
        }
        if ($removed->isNotEmpty()) {
            $this->endpointService->markRemovedForIntegration($integration, $removed->pluck('id')->all());
        }

        return new ImportResult(ImportResult::STATUS_APPLIED, $summary, $changes);
    }

    /** An absolute server URL seeds an empty base URL; server variables become project variables.
     *  Neither is ever overwritten, so this runs even when nothing else changed. */
    private function seedServers(ProjectIntegration $integration, Project $project, ImportPlan $plan): void
    {
        if ($plan->baseUrl !== null) {
            $this->projectService->seedBaseUrlForIntegration($integration, $project, $plan->baseUrl);
        }
        foreach ($plan->serverVariables as $name => $default) {
            $this->projectVariableService->createIfMissingForIntegration($integration, $name, $default);
        }
    }

    /**
     * Every reachable component's Resource is found or created first, so fields can link to any of
     * them, then each one's fields are rewritten.
     *
     * @param  list<PlannedResource>  $resources
     * @return array<string, string> source key => Resource id
     */
    private function writeResources(ProjectIntegration $integration, array $resources, Collection $sourcedResources): array
    {
        $models = [];
        foreach ($resources as $planned) {
            $models[$planned->sourceKey] = $this->resource($integration, $planned, $sourcedResources);
        }
        $ids = array_map(fn (Resource $resource) => $resource->id, $models);

        foreach ($resources as $planned) {
            $this->fieldService->syncForIntegration($integration, $models[$planned->sourceKey], $this->fieldDTOs($planned->fields, $ids));
        }

        return $ids;
    }

    /**
     * @param  array<string, string>  $resourceIds
     * @param  array<string, string>  $folderIds
     */
    private function writeEndpoint(
        ProjectIntegration $integration,
        PlannedEndpoint $planned,
        ?Endpoint $row,
        array $resourceIds,
        Collection $sourcedResources,
        array &$folderIds,
    ): void {
        $resourceId = null;
        if ($planned->inlineResponse !== null) {
            $inline = $this->resource($integration, $planned->inlineResponse, $sourcedResources);
            $this->fieldService->syncForIntegration($integration, $inline, $this->fieldDTOs($planned->inlineResponse->fields, $resourceIds));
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
            'request_schema_id' => null,
        ];
        $queryParams = $this->queryParams($row, $planned);
        if ($queryParams !== null) {
            $contract['query_params'] = $queryParams;
        }

        if ($row === null) {
            $endpoint = $this->endpointService->createForIntegration($integration, EndpointDTO::fromArray([
                ...$contract,
                'name' => $planned->name,
                'description' => $planned->description,
                'folder_id' => $this->folder($integration, $planned->folderPath, $folderIds),
                'auth_type' => $planned->authNone ? AuthType::None->value : AuthType::Inherit->value,
                'body' => $planned->body,
                'body_mode' => $planned->bodyMode,
            ]), $planned->key, $planned->hash);
        } else {
            $endpoint = $this->endpointService->updateContractForIntegration($integration, $row, EndpointDTO::fromArray($contract), $planned->hash);
        }

        $requestDTO = $planned->requestFields === []
            ? $this->requestDTOService->findOwnedForIntegration($integration, $endpoint)
            : $this->requestDTOService->findOrCreateOwnedForIntegration($integration, $endpoint);
        if ($requestDTO !== null) {
            $this->fieldService->syncForIntegration($integration, $requestDTO, $this->fieldDTOs($planned->requestFields, $resourceIds));
        }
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

    private function resource(ProjectIntegration $integration, PlannedResource $planned, Collection $sourcedResources): Resource
    {
        /** @var \App\Models\Resource|null $resource */
        $resource = $sourcedResources->get($planned->sourceKey);
        if ($resource === null) {
            $resource = $this->resourceService->createForIntegration($integration, $planned->sourceKey, $planned->name, $planned->fallbackName);
            $sourcedResources->put($planned->sourceKey, $resource);
        }

        return $resource;
    }

    /**
     * Finds or creates each folder of `tags[0]` under its parent; null for the project root.
     *
     * @param  list<string>  $path
     * @param  array<string, string>  $folderIds  cache for this import, keyed by the path so far
     */
    private function folder(ProjectIntegration $integration, array $path, array &$folderIds): ?string
    {
        $parentId = null;
        $prefix = '';
        foreach ($path as $name) {
            $prefix .= "\0".$name;
            $parentId = $folderIds[$prefix] ??= $this->folderService->findOrCreateForIntegration($integration, $parentId, $name)->id;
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
