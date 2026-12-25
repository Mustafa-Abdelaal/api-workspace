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
use App\Services\SourceSync\ContractExamples;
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
 * server and variable seeds and, in a project with an integration, generated examples that differ.
 * A push also stores its source's contract (an environment, or the Manual push)
 * and detects changes against it (ADR 031). With `override` (the default, ADR 033) every endpoint
 * and Resource the document has is also reset to it, so edits people made to them are discarded.
 *
 * In a project with an integration every imported row is source-managed (ADR 038): an import
 * writes its source layer as above, and on every endpoint the document has its name, description
 * and folder placement whatever `override` says, but never its team layer after create (auth,
 * headers, body and body mode, path- and query-param values, query rows people added, notes). On
 * create it seeds body and query values only from a spec example or default. Its generated "From
 * contract" examples are source layer too (`writeContractExamples`).
 */
class OpenApiImportService
{
    /** The variable that holds each environment's host; a push's empty base URL becomes `{{apiHost}}`. */
    public const API_HOST_VARIABLE = 'apiHost';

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
        private readonly AuthAreaService $authAreaService,
        private readonly EndpointExampleService $endpointExampleService,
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
            $otherFolders = $integration !== null && $localOwner === null
                ? $this->integrationContractService->otherFolderPathsForImport($integration, $dto->environment)
                : [];
            $result = $this->apply($project, $this->openApiMapper->map($dto->spec, $this->authAreaService->targetedFolderPaths($project), $otherFolders), $integration, $dto, $localOwner)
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
     *
     * In a project with an integration (ADR 038 §2) an endpoint whose contract didn't change is still
     * written when its name, description or folder differs from the document; that alone doesn't
     * count as a change in the summary.
     */
    private function apply(Project $project, ImportPlan $plan, ?ProjectIntegration $integration, OpenApiImportDTO $dto, ?User $localOwner): ImportResult
    {
        $environment = match (true) {
            $localOwner !== null => $this->environmentService->findOrCreateLocalForImport($project, $localOwner),
            $integration !== null && $dto->environment !== null => $this->environmentService->findOrCreateForImport($project, $dto->environment),
            default => null,
        };
        $environmentId = $environment?->id;
        $managed = $integration !== null || $this->projectIntegrationService->existsForImport($project);
        /** @var array<string, string> $folderIds */
        $folderIds = [];
        $stored = $integration === null ? null : $this->integrationContractService->findForImport($integration, $environmentId);
        /** @var array<string, array<string, mixed>>|null $previous null: compare against the rows */
        $previous = $stored?->contract['endpoints'] ?? null;
        $contract = $plan->contract();

        $all = $this->endpointService->listSourcedForImport($project)->keyBy('source_key');
        $existing = $all->filter(fn (Endpoint $row) => $this->canSee($localOwner, $row));
        $summary = ['added' => 0, 'changed' => 0, 'removed' => 0, 'unchanged' => 0, 'deleted' => 0, 'detached_steps' => 0];
        $changes = [];
        $writes = [];
        $sampleRepairs = [];
        $planned = [];
        $vacatedFolderIds = [];

        foreach ($plan->endpoints as $endpoint) {
            $planned[$endpoint->key] = true;
            /** @var Endpoint|null $row */
            $row = $existing->get($endpoint->key);
            if ($row?->folder_id !== null) {
                $vacatedFolderIds[] = $row->folder_id;
            }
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
                // In a project with an integration the move alone is no change: `isRelabelled` below writes it.
                $change = $baseline !== $endpoint->hash || (! $managed && $this->isMisplaced($row, $endpoint)) ? 'changed' : null;
            }
            $writable = $row !== null ? $this->canWrite($localOwner, $row) : ! $all->has($endpoint->key);
            if ($change === null) {
                $summary['unchanged']++;
                // A shared import always writes a local-only row its document has, which makes it shared.
                if ($writable && ($dto->override
                    || ($localOwner === null && $row?->local_owner_id !== null)
                    // Docs a row written before they were stored lacks; only on the row this contract wrote.
                    || ($row !== null && $row->source_hash === $endpoint->hash && $this->hasStaleParamDocs($row, $endpoint))
                    || ($managed && $row !== null && $this->isRelabelled($project, $row, $endpoint, $folderIds)))) {
                    $writes[] = [$endpoint, $row];
                }
                // Generated samples a row written before they existed lacks (UX-sync-sample-values): a
                // column-only repair that is not a change (the hash covers only the document), done below.
                if ($writable && ! $dto->override && $row !== null && $row->source_hash === $endpoint->hash) {
                    $sampleRepairs[] = [$endpoint, $row];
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
        if ($environment !== null) {
            $this->seedApiHost($project, $environment, $dto->source['app_url'] ?? null, $localOwner !== null);
        }

        // A personal push whose changes are all to shared rows writes no row, but its contract changed.
        $unchanged = $writes === [] && $reported === [] && $deleteIds === [] && ($localOwner === null || $changes === []);
        if (! $unchanged) {
            $sourcedResources = $this->resourceService->listSourcedForImport($project);
            $resourceIds = $this->writeResources($project, $plan->resources, $sourcedResources, $contract['resources'], $stored?->contract['resources'] ?? null, $dto->override, $localOwner);
            // A query key this source dropped stays while another shared contract documents it (ADR 038
            // §3); a personal push answers only for its member's own contract.
            $elsewhereQueryKeys = $managed && $integration !== null && $localOwner === null
                ? $this->integrationContractService->otherQueryKeysForImport($integration, $stored)
                : [];
            foreach ($writes as [$endpoint, $row]) {
                if ($row !== null && $row->local_owner_id !== null && $localOwner === null) {
                    $this->endpointService->promoteForImport($project, $row);
                }
                /** @var list<string>|null $previousQueryKeys null: the source's contract never had the endpoint */
                $previousQueryKeys = isset($previous[$endpoint->key])
                    ? array_values(array_filter(
                        array_column($previous[$endpoint->key]['query_params'] ?? [], 'key'),
                        fn (string $key) => ! isset($elsewhereQueryKeys[$endpoint->key][$key]),
                    ))
                    : null;
                $this->writeEndpoint($project, $endpoint, $row, $resourceIds, $sourcedResources, $folderIds, $dto->override, $localOwner, $managed, $previousQueryKeys);
            }
        }

        foreach ($sampleRepairs as [$endpoint, $row]) {
            $requestDTO = $endpoint->requestFields === [] ? null : $this->requestDTOService->findOwnedForImport($project, $row);
            if ($requestDTO !== null) {
                $this->fieldService->refreshSamplesForImport($project, $requestDTO, $endpoint->requestFields);
            }
        }

        $this->fillAlternatives($project, $plan, $sampleRepairs, $contract['resources'], $stored?->contract['resources'] ?? null, $localOwner);

        $deletion = $this->syncDeletionService->deleteEndpoints(
            $project->id,
            $deleteIds,
            $deleteIds === [] || $integration === null ? [] : $this->integrationContractService->resourceKeysForDeletion($integration, $stored, $localOwner)
                + array_fill_keys(array_keys($contract['resources']), true),
            $localOwner?->id,
        );
        $this->syncDeletionService->deleteEmptyFolders($project->id, array_values(array_unique($vacatedFolderIds)));
        if ($managed) {
            $this->writeContractExamples($project, $plan, $localOwner);
        }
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

    /** A push into an environment that carries its sender's `source.app_url` makes that the
     *  environment's host (UX-sync-no-base-url): an empty project base URL becomes `{{apiHost}}`, and
     *  the pushed environment's `apiHost` is filled from the app URL while it is empty, so a value
     *  someone set is never overwritten. Runs after `seedServers`, so an absolute server URL keeps
     *  seeding the base URL first. A shared push mirrors the key into every environment, empty; a
     *  personal push (`$local`) writes only its member's environment and never the shared base URL
     *  (ADR 037 §3). A project variable `apiHost` is left alone, since an environment value would
     *  shadow it. */
    private function seedApiHost(Project $project, Environment $environment, ?string $appUrl, bool $local): void
    {
        $host = rtrim(trim($appUrl ?? ''), '/');
        if ($host === '') {
            return;
        }
        if (! $local) {
            $this->projectService->seedBaseUrlForImport($project, '{{'.self::API_HOST_VARIABLE.'}}');
        }
        if ($this->projectVariableService->existsForImport($project, self::API_HOST_VARIABLE)) {
            return;
        }
        if (! $local) {
            $this->environmentVariableService->createInEveryEnvironmentForImport($project, self::API_HOST_VARIABLE, null);
        }
        $this->environmentVariableService->fillIfEmptyForImport($environment, self::API_HOST_VARIABLE, $host);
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
     * The other shapes a row written before they were stored lacks (CONTRACT-EITHER-SHAPE). An unchanged
     * document writes no Resource, yet its stored contract is replaced, so a Resource whose hash
     * only the new mapping changed would never be written: this push is the one that fills it in.
     *
     * @param  list<array{0: PlannedEndpoint, 1: Endpoint}>  $current  writable endpoints whose row holds this document's contract
     * @param  array<string, array<string, mixed>>  $planned
     * @param  array<string, array<string, mixed>>|null  $previous
     */
    private function fillAlternatives(Project $project, ImportPlan $plan, array $current, array $planned, ?array $previous, ?User $localOwner): void
    {
        $rows = $this->resourceService->listSourcedForImport($project);
        /** @var array<string, string> $ids */
        $ids = $rows->map(fn (Resource $row) => $row->id)->all();
        $resources = array_filter($plan->resources, fn (PlannedResource $resource) => ($previous[$resource->sourceKey]['hash'] ?? null) !== $planned[$resource->sourceKey]['hash']);
        foreach ($current as [$endpoint, $row]) {
            $this->fieldService->fillAlternativesForImport($project, $row, $this->fieldDTOs($endpoint->responseFields, $ids));
            if ($endpoint->inlineResponse !== null) {
                $resources[] = $endpoint->inlineResponse;
            }
        }
        foreach ($resources as $resource) {
            $row = $rows->get($resource->sourceKey);
            if ($row instanceof Resource && $this->canWrite($localOwner, $row)) {
                $this->fieldService->fillAlternativesForImport($project, $row, $this->fieldDTOs($resource->fields, $ids));
            }
        }
    }

    /**
     * @param  array<string, string>  $resourceIds
     * @param  array<string, string>  $folderIds
     * @param  bool  $managed  the project has an integration (ADR 038)
     * @param  list<string>|null  $previousQueryKeys  the query keys the source's previous contract had for this endpoint
     *                                                and no other shared contract has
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
        bool $managed,
        ?array $previousQueryKeys,
    ): void {
        if (! $override && $row !== null && $row->source_hash === $planned->hash) {
            // The row is current (another source may have written it already): at most its removal mark
            // goes and its folder is out of place, and in a project with an integration its name and
            // description follow the document too; the rest belongs to people (ADR 031 §4). A shared
            // import still makes its inline response Resource shared with it (ADR 037 §3).
            // Only one that exists and is local-only: one someone deleted by hand isn't recreated here.
            $inline = $planned->inlineResponse === null ? null : $sourcedResources->get($planned->inlineResponse->sourceKey);
            if ($localOwner === null && $inline instanceof Resource && $inline->local_owner_id !== null) {
                $this->resourceService->promoteForImport($project, $inline);
            }
            if ($row->source_removed_at !== null) {
                $this->endpointService->clearRemovedForImport($project, $row);
            }
            // What the document says about the query and path params, for a row written before they
            // were stored; any change to them changes the hash too.
            $docs = $this->hasStaleParamDocs($row, $planned) ? $this->paramDocs($planned) : [];
            if ($managed) {
                // Source layer, whatever `override` says (ADR 038 §2), and a query key this source
                // dropped that another source kept on the row until now (§3).
                $labels = ['name' => $planned->name, 'description' => $planned->description, ...$docs];
                $queryParams = $this->managedQueryParams($row, $planned, $previousQueryKeys ?? []);
                if ($queryParams !== null) {
                    $labels['query_params'] = $queryParams === [] ? null : $queryParams;
                }
                if ($row->name !== $planned->name || $row->description !== $planned->description || $queryParams !== null || $docs !== []) {
                    $this->endpointService->updateContractForImport($project, $row, EndpointDTO::fromArray($labels), $planned->hash);
                }
                $folderId = $this->folder($project, $planned->folderPath, $folderIds);
                if ($row->folder_id !== $folderId) {
                    $this->endpointService->placeInFolderForImport($project, $row, $folderId);
                }
            } else {
                if ($docs !== []) {
                    $this->endpointService->updateContractForImport($project, $row, EndpointDTO::fromArray($docs), $planned->hash);
                }
                if ($this->isMisplaced($row, $planned)) {
                    $this->endpointService->placeInFolderForImport($project, $row, $this->folder($project, $planned->folderPath, $folderIds));
                }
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
        // gain the keys they don't have yet. An override keeps neither (ADR 033), except in a project
        // with an integration, where values and rows people added are the team layer (ADR 038 §3).
        $currentPathParams = $override && ! $managed ? null : $row?->getAttribute('path_params');
        $currentPathParams = is_array($currentPathParams) ? $currentPathParams : [];
        $pathParams = [];
        foreach ($planned->pathParamKeys as $key) {
            $pathParams[$key] = is_string($currentPathParams[$key] ?? null) ? $currentPathParams[$key] : '';
        }
        $contract = [
            'method' => $planned->method,
            'path' => $planned->path,
            'path_params' => $pathParams === [] ? null : $pathParams,
            ...$this->paramDocs($planned),
            'resource_id' => $resourceId,
            'response_shape' => $planned->responseShape,
            'response_wrapped' => $planned->responseWrapped,
            'request_schema_id' => null,
        ];
        if ($managed) {
            $queryParams = $this->managedQueryParams($row, $planned, $previousQueryKeys ?? []);
            if ($queryParams !== null) {
                $contract['query_params'] = $queryParams === [] ? null : $queryParams;
            }
        } else {
            $queryParams = $this->queryParams($override ? null : $row, $planned);
            if ($queryParams !== null || ($override && $row !== null)) {
                $contract['query_params'] = $queryParams;
            }
        }
        if (($override || $managed) && $row !== null) {
            // An override's, and in a project with an integration every import's (ADR 038 §2).
            $contract = [...$contract, 'name' => $planned->name, 'description' => $planned->description];
        }
        if ($override && ! $managed && $row !== null) {
            // Everything else a new endpoint gets from the document, and nothing people added. In a
            // project with an integration this is the team layer, which no import writes after create.
            $contract = [
                ...$contract,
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
                // In a project with an integration the body holds only values the spec gives (an
                // example or default); the Run view fills in the rest as samples (ADR 038 §3–§4).
                'body' => $managed ? $planned->seededBody : $planned->body,
                'body_mode' => $planned->bodyMode,
            ]), $planned->key, $planned->hash, $localOwner);
        } else {
            $endpoint = $this->endpointService->updateContractForImport($project, $row, EndpointDTO::fromArray($contract), $planned->hash);
            if ($override || $managed) {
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

    /**
     * The generated "From contract" examples (UX-sync-no-examples) are source layer (ADR 038 §2): in
     * a project with an integration every import rewrites them, where they differ, on each endpoint
     * the document has whose row holds this document's contract (one another source wrote keeps its
     * own). Like the rest of the source layer, a personal push writes only its member's own
     * local-only rows (ADR 037 §3). Runs even when nothing else changed, so a project synced before
     * these examples existed gets them on its next push.
     */
    private function writeContractExamples(Project $project, ImportPlan $plan, ?User $localOwner): void
    {
        $rows = $this->endpointService->listSourcedForImport($project)->keyBy('source_key');
        $builder = new ContractExamples($plan);
        $expected = [];
        foreach ($plan->endpoints as $endpoint) {
            $row = $rows->get($endpoint->key);
            if ($row instanceof Endpoint && $row->source_hash === $endpoint->hash && $this->canWrite($localOwner, $row)) {
                $expected[$row->id] = $builder->build($endpoint);
            }
        }
        $this->endpointExampleService->syncGeneratedForImport($project, $expected);
    }

    /** At the project root although the document files it in a folder. A person who moves it to the
     *  root on purpose gets it put back by the next import (ADR 029). */
    private function isMisplaced(Endpoint $row, PlannedEndpoint $planned): bool
    {
        return $row->folder_id === null && $planned->folderPath !== [];
    }

    /** Name, description or folder placement differ from the document (ADR 038 §2). Resolving the
     *  folder creates the ones the document names and the project lacks; the row is then written. */
    private function isRelabelled(Project $project, Endpoint $row, PlannedEndpoint $planned, array &$folderIds): bool
    {
        return $row->name !== $planned->name
            || $row->description !== $planned->description
            || $row->folder_id !== $this->folder($project, $planned->folderPath, $folderIds);
    }

    /** What the document says about the query and path params, by column; null where it has none.
     *  @return array<string, list<array<string, mixed>>|null> */
    private function paramDocs(PlannedEndpoint $planned): array
    {
        return [
            'query_param_docs' => $planned->queryParamDocs === [] ? null : $planned->queryParamDocs,
            'path_param_docs' => $planned->pathParamDocs === [] ? null : $planned->pathParamDocs,
        ];
    }

    /** Stored param docs differ from the document's (MySQL's JSON re-sorts object keys, so the
     *  comparison ignores key order). */
    private function hasStaleParamDocs(Endpoint $row, PlannedEndpoint $planned): bool
    {
        foreach ($this->paramDocs($planned) as $column => $docs) {
            if ($row->getAttribute($column) != $docs) {
                return true;
            }
        }

        return false;
    }

    /**
     * Query rows in a project with an integration (ADR 038 §3): the keys follow the contract and the
     * rest is the team layer. A documented key the rows lack is added with its seeded value; a row
     * whose key the source's previous contract had and the document dropped is removed; every other
     * row, its value and enabled flag included, stays as people left it. Null when nothing changes;
     * an empty list when every row went.
     *
     * @param  list<string>  $previousKeys
     * @return list<array>|null
     */
    private function managedQueryParams(?Endpoint $row, PlannedEndpoint $planned, array $previousKeys): ?array
    {
        if ($row === null) {
            return $planned->queryParams === [] ? null : $planned->queryParams;
        }

        $plannedKeys = array_column($planned->queryParams, 'key');
        $dropped = array_diff($previousKeys, $plannedKeys);
        $rows = $row->getAttribute('query_params');
        $rows = is_array($rows) ? array_values($rows) : [];
        $kept = array_values(array_filter($rows, fn (mixed $param) => ! is_array($param) || ! in_array($param['key'] ?? null, $dropped, true)));
        $keys = array_map(fn (mixed $param) => is_array($param) ? ($param['key'] ?? null) : null, $kept);
        $added = array_values(array_filter($planned->queryParams, fn (array $param) => ! in_array($param['key'], $keys, true)));

        return $added === [] && count($kept) === count($rows) ? null : [...$kept, ...$added];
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
            'enum_labels' => $field->enumLabels,
            'sample_value' => $field->sampleValue,
            'alternatives' => $field->alternatives,
            'resource_id' => $field->resourceKey !== null ? ($resourceIds[$field->resourceKey] ?? null) : null,
            'description' => $field->description,
        ]), $fields);
    }
}
