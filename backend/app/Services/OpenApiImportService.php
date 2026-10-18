<?php

namespace App\Services;

use App\DataTransferObjects\EndpointDTO;
use App\DataTransferObjects\FieldDTO;
use App\DataTransferObjects\OpenApiImportDTO;
use App\DataTransferObjects\ProjectDTO;
use App\Enums\AuthType;
use App\Models\Endpoint;
use App\Models\Environment;
use App\Models\IntegrationUserToken;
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
 * server and variable seeds. A push also stores its source's contract (an environment, or the Manual push)
 * and detects changes against it (ADR 031). With `override` (the default, ADR 033) every endpoint
 * and Resource the document has is also reset to it, so edits people made to them are discarded.
 */
class OpenApiImportService
{
    public function __construct(
        private readonly OpenApiMapper $openApiMapper,
        private readonly ProjectService $projectService,
        private readonly ProjectIntegrationService $projectIntegrationService,
        private readonly IntegrationContractService $integrationContractService,
        private readonly EnvironmentService $environmentService,
        private readonly ProjectVariableService $projectVariableService,
        private readonly EnvironmentVariableService $environmentVariableService,
        private readonly FolderService $folderService,
        private readonly EndpointService $endpointService,
        private readonly ResourceService $resourceService,
        private readonly RequestDTOService $requestDTOService,
        private readonly FieldService $fieldService,
        private readonly SyncDeletionService $syncDeletionService,
    ) {}

    /**
     * The push (`PUT /api/integrations/{key}/sync`): acts as the integration (ADR 027 §3) and is the
     * only import that deletes, since a push is the whole contract of its source (ADR 031 §4, ADR 037
     * §5). A failure outside a dry run is also recorded on the integration, outside the rolled-back
     * transaction; a push the safety net refuses is rolled back and recorded nowhere.
     */
    public function importForIntegration(ProjectIntegration $integration, OpenApiImportDTO $dto): ImportResult
    {
        try {
            return $this->run(
                $dto,
                fn () => $this->projectService->lockForIntegration($integration),
                $integration,
                afterApply: function (ImportResult $result) use ($integration, $dto): void {
                    $this->projectIntegrationService->recordPush($integration, $result->status, $result->summary, $dto->source, null);
                },
            )->forEnvironment($dto->environment);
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

    /**
     * A personal push (ADR 037 §2–§3): acts as the code's member, re-checked at push time, and lands
     * only in their private `local` environment, created on their first push. Its contract never
     * writes shared rows: endpoints and Resources only it has are created local-only to the member,
     * shared ones are linked but left alone, and it deletes only the member's own local-only rows its
     * document dropped (ADR 037 §3), never tripping the safety net. Nothing is recorded on the
     * integration, which every member sees.
     */
    public function importForPersonalCode(IntegrationUserToken $userToken, OpenApiImportDTO $dto): ImportResult
    {
        $dto = OpenApiImportDTO::fromArray([...$dto->toArray(), 'environment' => EnvironmentService::LOCAL_NAME]);

        return $this->run(
            $dto,
            fn () => $this->projectService->lockForPersonalCode($userToken),
            $userToken->integration,
            localOwner: $userToken->user,
        )->forEnvironment($dto->environment);
    }

    /** The file import (`POST /api/projects/{project}/openapi-import`): acts as `$user`, who must be
     *  allowed to edit the project (ADR 025). It adds and updates but never deletes, since a file may
     *  be one service among several in the project (ADR 028 §1). */
    public function importForUser(Project $project, User $user, OpenApiImportDTO $dto): ImportResult
    {
        return $this->run($dto, fn () => $this->projectService->lockForUser($project, $user), null);
    }

    /** The file import into a new project (`POST /api/openapi-import`): the project is created in the
     *  same transaction, so a dry run previews it without keeping it and a failure leaves no empty
     *  project behind. */
    public function importIntoNewProject(User $user, ProjectDTO $projectDTO, OpenApiImportDTO $dto): ImportResult
    {
        $result = $this->run(
            $dto,
            fn () => $this->projectService->lockForUser($this->projectService->create($user, $projectDTO), $user),
            null,
        );

        // A dry run's project was rolled back with everything else.
        return $dto->dryRun ? $result->forProject(null) : $result;
    }

    /**
     * One import in one transaction: `$lock` resolves (and, for a user, authorizes) the project and
     * row-locks it, so imports into one project run one at a time (ADR 028 §2); its 404 or 422 is
     * passed on as is. A dry run is the real import rolled back, and so is a push the safety net
     * refused (ADR 037 §5). Any later failure rolls back and is a 500 whose previous exception is the
     * cause.
     *
     * @param  \Closure(): Project  $lock
     * @param  ProjectIntegration|null  $integration  the push's integration; null for the file import
     * @param  (\Closure(ImportResult): void)|null  $afterApply  runs inside the transaction, never on a dry run
     * @param  User|null  $localOwner  the member of a personal push (ADR 037 §3); null for a shared import
     */
    private function run(OpenApiImportDTO $dto, \Closure $lock, ?ProjectIntegration $integration, ?\Closure $afterApply = null, ?User $localOwner = null): ImportResult
    {
        DB::beginTransaction();
        try {
            $project = $lock();
        } catch (Throwable $e) {
            DB::rollBack();

            throw $e;
        }

        try {
            $result = $this->apply($project, $this->openApiMapper->map($dto->spec), $integration, $dto, $localOwner)
                ->forProject($project->id);

            if ($dto->dryRun) {
                DB::rollBack();

                return $result->asDryRun();
            }
            if ($result->status === ImportResult::STATUS_REFUSED) {
                DB::rollBack();

                return $result;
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

    /**
     * Change detection runs against the source's previous contract, or against the rows on its first
     * push and for the file import (ADR 031 §4). Rows keep the union of all sources: an `added` or
     * `changed` endpoint is rewritten only when its row is out of date, so two environments that
     * disagree don't rewrite each other on every push. An override also resets every `unchanged`
     * endpoint, which makes the import `applied` whenever the document has an endpoint the project
     * already has (ADR 033); the summary still counts changes against the document.
     *
     * Only shared imports write shared rows (ADR 037 §3). A shared one also makes shared every
     * local-only row its document has. A personal push (`$localOwner`) writes only its member's own
     * local-only rows, creating the ones it adds; a shared row it changes stays as it is, and its
     * difference shows through that member's local contract. A key another member's local-only row
     * holds is out of its reach.
     *
     * A push then deletes (ADR 037 §5): a shared one every shared row no shared contract has (rows
     * still marked removed included), a personal one its member's own local-only rows its document
     * dropped (§3). A shared push that would delete more than the safety net allows, without
     * `allow_mass_delete` and outside a dry run, is `refused`; the caller rolls it back.
     */
    private function apply(Project $project, ImportPlan $plan, ?ProjectIntegration $integration, OpenApiImportDTO $dto, ?User $localOwner): ImportResult
    {
        $environment = match (true) {
            $localOwner !== null => $this->environmentService->findOrCreateLocalForImport($project, $localOwner),
            $integration !== null && $dto->environment !== null => $this->environmentService->findOrCreateForImport($project, $dto->environment),
            default => null,
        };
        $environmentId = $environment?->id;
        $stored = $integration === null ? null : $this->integrationContractService->findForImport($integration, $environmentId);
        /** @var array<string, array<string, mixed>>|null $previous null: compare against the rows */
        $previous = $stored?->contract['endpoints'] ?? null;
        $contract = $plan->contract();

        $all = $this->endpointService->listSourcedForImport($project)->keyBy('source_key');
        $existing = $all->filter(fn (Endpoint $row) => $this->canSee($localOwner, $row));
        $summary = ['added' => 0, 'changed' => 0, 'removed' => 0, 'unchanged' => 0, 'deleted' => 0, 'detached_steps' => 0];
        $changes = [];
        $writes = [];
        $planned = [];

        foreach ($plan->endpoints as $endpoint) {
            $planned[$endpoint->key] = true;
            /** @var Endpoint|null $row */
            $row = $existing->get($endpoint->key);
            if ($row === null) {
                $change = 'added';
            } elseif ($row->source_removed_at !== null) {
                // A key that comes back after a removal is `changed`, and its removal mark is cleared.
                $change = 'changed';
            } elseif ($previous !== null && ! isset($previous[$endpoint->key])) {
                // New to this source, though another source (or a file import) already made the row.
                $change = 'added';
            } else {
                $baseline = $previous !== null ? $previous[$endpoint->key]['hash'] : $row->source_hash;
                // An endpoint at the root that the document files in a folder is `changed` too: the folder
                // it was in was deleted (which re-homes its endpoints to the root), so it is put back.
                $change = $baseline !== $endpoint->hash || $this->isMisplaced($row, $endpoint) ? 'changed' : null;
            }
            $writable = $row !== null ? $this->canWrite($localOwner, $row) : ! $all->has($endpoint->key);
            if ($change === null) {
                $summary['unchanged']++;
                // A shared import always writes a local-only row its document has, which makes it shared.
                if ($writable && ($dto->override || ($localOwner === null && $row?->local_owner_id !== null))) {
                    $writes[] = [$endpoint, $row];
                }

                continue;
            }
            $summary[$change]++;
            $changes[] = ['key' => $endpoint->key, 'change' => $change, 'name' => $row->name ?? $endpoint->name];
            if ($writable) {
                $writes[] = [$endpoint, $row];
            }
        }

        // Removed (push only, ADR 031 §4): keys no source's contract has any more, plus keys this
        // source's previous contract had, so a removal from one environment is reported though another
        // still has it. A row still marked removed by an earlier push isn't reported again.
        // Deleted (push only, ADR 037 §5): a shared push deletes the shared rows no shared contract has;
        // local-only rows are exempt (§3). A personal push deletes only its member's own local-only rows
        // its document dropped.
        $reported = [];
        $deleteIds = [];
        if ($integration !== null) {
            $elsewhere = $localOwner === null ? $this->integrationContractService->otherEndpointKeysForImport($integration, $stored) : [];
            $gone = $existing->filter(fn (Endpoint $row) => ! isset($planned[$row->source_key])
                && ! isset($elsewhere[$row->source_key])
                && $row->local_owner_id === $localOwner?->id)->values();
            $deleteIds = $gone->pluck('id')->all();
            foreach ($gone as $row) {
                if ($row->source_removed_at === null) {
                    $reported[$row->source_key] = $row->name ?? $row->source_key;
                }
            }
            foreach (array_keys($previous ?? []) as $key) {
                if (! isset($planned[$key]) && ! isset($reported[$key])) {
                    $reported[$key] = $existing->get($key)->name ?? $key;
                }
            }
        }
        foreach ($reported as $key => $name) {
            $summary['removed']++;
            $changes[] = ['key' => (string) $key, 'change' => 'removed', 'name' => $name];
        }

        $this->seedServers($project, $plan, $localOwner !== null ? $environment : null);

        // A personal push whose changes are all to shared rows writes no row, but its contract changed.
        $unchanged = $writes === [] && $reported === [] && $deleteIds === [] && ($localOwner === null || $changes === []);
        if (! $unchanged) {
            $sourcedResources = $this->resourceService->listSourcedForImport($project);
            $resourceIds = $this->writeResources($project, $plan->resources, $sourcedResources, $contract['resources'], $stored?->contract['resources'] ?? null, $dto->override, $localOwner);
            $folderIds = [];
            foreach ($writes as [$endpoint, $row]) {
                if ($row !== null && $row->local_owner_id !== null && $localOwner === null) {
                    $this->endpointService->promoteForImport($project, $row);
                }
                $this->writeEndpoint($project, $endpoint, $row, $resourceIds, $sourcedResources, $folderIds, $dto->override, $localOwner);
            }
        }

        $deletion = $this->syncDeletionService->deleteEndpoints(
            $project->id,
            $deleteIds,
            $deleteIds === [] || $integration === null ? [] : $this->integrationContractService->resourceKeysForDeletion($integration, $stored, $localOwner)
                + array_fill_keys(array_keys($contract['resources']), true),
            $localOwner?->id,
        );
        $summary['deleted'] = count($deletion['deleted']);
        $summary['detached_steps'] = count($deletion['detached_steps']);
        $synced = $all->whereNull('local_owner_id')->count();
        $wouldBeRefused = $localOwner === null && ! $dto->allowMassDelete && SyncDeletionService::isMassDelete($summary['deleted'], $synced);
        $refused = $wouldBeRefused && ! $dto->dryRun ? ['deleted' => $summary['deleted'], 'synced' => $synced] : null;

        $result = new ImportResult(
            match (true) {
                $refused !== null => ImportResult::STATUS_REFUSED,
                $unchanged => ImportResult::STATUS_UNCHANGED,
                default => ImportResult::STATUS_APPLIED,
            },
            $summary,
            $unchanged ? [] : $changes,
            deleted: $deletion['deleted'],
            detachedSteps: $deletion['detached_steps'],
            refused: $refused,
            wouldBeRefused: $wouldBeRefused,
        );

        // Every push stores its source's contract, whatever its status (ADR 031 §2); a dry run's
        // write is rolled back with the rest.
        if ($integration !== null) {
            $this->integrationContractService->saveForImport($integration, $stored, $environmentId, $contract, $dto->source, $summary);
        }

        return $result;
    }

    /** An absolute server URL seeds an empty base URL; every `{{name}}` the plan writes becomes an
     *  environment variable in every environment, from its server variable's default (ADR 032). A
     *  name the project already has as a project variable is left alone, since an empty environment
     *  value would shadow it, and a project without environments gets a project variable instead.
     *  Nothing is ever overwritten, so this runs even when nothing else changed. A personal push
     *  (`$local`, the member's environment) seeds its variables there only and never the shared base
     *  URL (ADR 037 §3). */
    private function seedServers(Project $project, ImportPlan $plan, ?Environment $local): void
    {
        if ($plan->baseUrl !== null && $local === null) {
            $this->projectService->seedBaseUrlForImport($project, $plan->baseUrl);
        }
        foreach ($plan->variables() as $name => $default) {
            if ($this->projectVariableService->existsForImport($project, $name)) {
                continue;
            }
            if ($local !== null) {
                $this->environmentVariableService->createInLocalEnvironmentForImport($local, $name, $default);
            } elseif (! $this->environmentVariableService->createInEveryEnvironmentForImport($project, $name, $default)) {
                $this->projectVariableService->createIfMissingForImport($project, $name, $default);
            }
        }
    }

    /**
     * Every reachable component's Resource is found or created first, so fields can link to any of
     * them. Then the fields are rewritten of each one the source's contract changed (all of them on
     * its first push, for the file import and on an override) and of each one just created (ADR 031 §4).
     *
     * @param  list<PlannedResource>  $resources
     * @param  array<string, array{hash: string}>  $planned  the pushed contract's Resources
     * @param  array<string, array{hash: string}>|null  $previous  the source's previous contract's Resources
     * @return array<string, string> source key => Resource id; a personal push leaves out another member's local-only ones
     */
    private function writeResources(Project $project, array $resources, Collection $sourcedResources, array $planned, ?array $previous, bool $override, ?User $localOwner): array
    {
        $models = [];
        $rewrite = [];
        foreach ($resources as $resource) {
            $key = $resource->sourceKey;
            /** @var \App\Models\Resource|null $current */
            $current = $sourcedResources->get($key);
            $model = $this->resource($project, $resource, $sourcedResources, $override, $localOwner);
            if ($model === null) {
                continue;
            }
            $models[$key] = $model;
            // A Resource a shared import just made shared is rewritten from its document.
            $rewrite[$key] = $this->canWrite($localOwner, $model)
                && ($override || $current === null || ($localOwner === null && $current->local_owner_id !== null) || $previous === null || ($previous[$key]['hash'] ?? null) !== $planned[$key]['hash']);
        }
        $ids = array_map(fn (Resource $resource) => $resource->id, $models);

        foreach ($resources as $resource) {
            if ($rewrite[$resource->sourceKey] ?? false) {
                $this->fieldService->syncForImport($project, $models[$resource->sourceKey], $this->fieldDTOs($resource->fields, $ids));
            }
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
        bool $override,
        ?User $localOwner,
    ): void {
        if (! $override && $row !== null && $row->source_hash === $planned->hash) {
            // The row is current (another source may have written it already): at most its removal mark
            // goes and its folder is out of place; the rest belongs to people (ADR 031 §4). A shared
            // import still makes its inline response Resource shared with it (ADR 037 §3).
            // Only one that exists and is local-only: one someone deleted by hand isn't recreated here.
            $inline = $planned->inlineResponse === null ? null : $sourcedResources->get($planned->inlineResponse->sourceKey);
            if ($localOwner === null && $inline instanceof Resource && $inline->local_owner_id !== null) {
                $this->resourceService->promoteForImport($project, $inline);
            }
            if ($row->source_removed_at !== null) {
                $this->endpointService->clearRemovedForImport($project, $row);
            }
            if ($this->isMisplaced($row, $planned)) {
                $this->endpointService->placeInFolderForImport($project, $row, $this->folder($project, $planned->folderPath, $folderIds));
            }

            return;
        }

        $resourceId = null;
        if ($planned->inlineResponse !== null) {
            $inline = $this->resource($project, $planned->inlineResponse, $sourcedResources, $override, $localOwner);
            if ($inline !== null && $this->canWrite($localOwner, $inline)) {
                $this->fieldService->syncForImport($project, $inline, $this->fieldDTOs($planned->inlineResponse->fields, $resourceIds));
            }
            $resourceId = $inline?->id;
        } elseif ($planned->responseResourceKey !== null) {
            $resourceId = $resourceIds[$planned->responseResourceKey] ?? null;
        }

        // Contract parts (ADR 028 §3). Path-param values the user typed are kept; query params only
        // gain the keys they don't have yet. An override keeps neither (ADR 033).
        $currentPathParams = $override ? null : $row?->getAttribute('path_params');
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
        $queryParams = $this->queryParams($override ? null : $row, $planned);
        if ($queryParams !== null || ($override && $row !== null)) {
            $contract['query_params'] = $queryParams;
        }
        if ($override && $row !== null) {
            // Everything else a new endpoint gets from the document, and nothing people added.
            $contract = [
                ...$contract,
                'name' => $planned->name,
                'description' => $planned->description,
                'auth_type' => $planned->authNone ? AuthType::None->value : AuthType::Inherit->value,
                'auth_config' => null,
                'headers' => null,
                'body' => $planned->body,
                'body_mode' => $planned->bodyMode,
            ];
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
            ]), $planned->key, $planned->hash, $localOwner);
        } else {
            $endpoint = $this->endpointService->updateContractForImport($project, $row, EndpointDTO::fromArray($contract), $planned->hash);
            if ($override) {
                // Back into the document's folder wherever people moved it; its place among its
                // siblings is kept while it stays in that folder.
                $folderId = $this->folder($project, $planned->folderPath, $folderIds);
                if ($endpoint->folder_id !== $folderId) {
                    $this->endpointService->placeInFolderForImport($project, $endpoint, $folderId);
                }
            } elseif ($this->isMisplaced($row, $planned)) {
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
            if ($override) {
                $this->requestDTOService->resetForImport($project, $requestDTO);
            }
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

    /**
     * Finds or creates the planned Resource; an override also resets the name of one this import may
     * write. A shared import makes a local-only one shared. A personal push creates its own local-only
     * one, links a shared one without changing it, and can't reach another member's (null) (ADR 037 §3).
     */
    private function resource(Project $project, PlannedResource $planned, Collection $sourcedResources, bool $override, ?User $localOwner): ?Resource
    {
        /** @var \App\Models\Resource|null $resource */
        $resource = $sourcedResources->get($planned->sourceKey);
        if ($resource === null) {
            $resource = $this->resourceService->createForImport($project, $planned->sourceKey, $planned->name, $planned->fallbackName, $localOwner);
            $sourcedResources->put($planned->sourceKey, $resource);

            return $resource;
        }
        if (! $this->canSee($localOwner, $resource)) {
            return null;
        }
        if (! $this->canWrite($localOwner, $resource)) {
            return $resource;
        }
        if ($localOwner === null && $resource->local_owner_id !== null) {
            $this->resourceService->promoteForImport($project, $resource);
        }
        if ($override) {
            $this->resourceService->resetForImport($project, $resource, $planned->name, $planned->fallbackName);
        }

        return $resource;
    }

    /** Whether the import may read `$row`: a shared import reads every row, a personal push the shared
     *  ones and its member's own local-only ones (ADR 037 §3). */
    private function canSee(?User $localOwner, Endpoint|Resource $row): bool
    {
        return $localOwner === null || $row->local_owner_id === null || $row->local_owner_id === $localOwner->id;
    }

    /** Whether the import may write `$row`: a shared import every row, a personal push only its
     *  member's own local-only ones (ADR 037 §3). */
    private function canWrite(?User $localOwner, Endpoint|Resource $row): bool
    {
        return $localOwner === null || $row->local_owner_id === $localOwner->id;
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
