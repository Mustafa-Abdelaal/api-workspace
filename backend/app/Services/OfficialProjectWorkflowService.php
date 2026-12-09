<?php

namespace App\Services;

use App\DataTransferObjects\ScenarioSuiteDTO;
use App\Enums\AuthType;
use App\Enums\HttpMethod;
use App\Models\Endpoint;
use App\Models\Project;
use App\Models\ScenarioSuite;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;

/** Seeds the official project's two starter Workflows once the endpoints they call are synced.
 * Both are team layer: they come from setup, never from an import, so a push cannot remove them. */
class OfficialProjectWorkflowService extends BaseService
{
    /** One path, so "List the endpoints" can assert exactly one endpoint after the demo push. */
    private const SAMPLE_SPEC = [
        'openapi' => '3.1.0',
        'info' => ['title' => 'My backend', 'version' => '1.0.0'],
        'paths' => [
            '/health' => [
                'get' => [
                    'summary' => 'Health check',
                    'responses' => [
                        '200' => [
                            'description' => 'Up.',
                            'content' => [
                                'application/json' => [
                                    'example' => ['status' => 'ok'],
                                ],
                            ],
                        ],
                    ],
                ],
            ],
        ],
    ];

    public function __construct(
        private readonly ScenarioSuite $scenarioSuite,
        private readonly ScenarioSuiteService $scenarioSuiteService,
    ) {}

    public function getModel(): Model
    {
        return $this->scenarioSuite;
    }

    /** Creates each starter Workflow only when its name is free and every endpoint it calls exists
     * as a shared endpoint. A rerun adds nothing twice and never edits a member's changes. */
    public function ensureStarterWorkflows(Project $project, User $owner): void
    {
        /** @var Collection<string, Endpoint> $endpoints */
        $endpoints = $project->endpoints()
            ->whereNull('local_owner_id')
            ->get(['id', 'method', 'path'])
            ->keyBy(fn (Endpoint $endpoint): string => (string) $endpoint->getRawOriginal('method').' '.$endpoint->path);

        foreach ($this->workflows() as $workflow) {
            if ($this->getQuery()->where('project_id', $project->id)->where('name', $workflow['name'])->exists()) {
                continue;
            }

            $steps = $this->stepsFor($workflow['steps'], $endpoints);
            if ($steps === null) {
                continue;
            }

            $this->scenarioSuiteService->create($project, $owner, ScenarioSuiteDTO::fromArray([
                'name' => $workflow['name'],
                'description' => $workflow['description'],
                'steps' => $steps,
            ]));
        }
    }

    /**
     * @param  list<array<string, mixed>>  $definitions
     * @param  Collection<string, Endpoint>  $endpoints
     * @return list<array<string, mixed>>|null null when a step has no shared endpoint to bind to
     */
    private function stepsFor(array $definitions, Collection $endpoints): ?array
    {
        $steps = [];
        foreach ($definitions as $index => $definition) {
            $endpoint = $endpoints->get((string) $definition['endpoint']);
            if ($endpoint === null) {
                return null;
            }

            $steps[] = [
                'endpoint_id' => $endpoint->id,
                'sort_order' => $index,
                ...Arr::except($definition, ['endpoint']),
            ];
        }

        return $steps;
    }

    /** @return list<array{name: string, description: string, steps: list<array<string, mixed>>}> */
    private function workflows(): array
    {
        $sample = self::SAMPLE_SPEC;
        $syncEndpoint = HttpMethod::PUT->value.' /integrations/:key/sync';

        return [
            [
                'name' => 'Connect a backend',
                'description' => 'Creates a demo project, connects it, pushes a one-endpoint spec, then deletes it. Runs with your own login.',
                'steps' => [
                    [
                        'endpoint' => HttpMethod::POST->value.' /projects',
                        'label' => 'Create a project',
                        'method' => HttpMethod::POST->value,
                        'url' => '/projects',
                        'auth_type' => AuthType::Inherit->value,
                        'body' => ['name' => 'My backend (demo)'],
                        'assertions' => ['perThread' => [
                            ['type' => 'status', 'operator' => 'eq', 'expected' => 201],
                        ]],
                        'extract' => [
                            ['jsonPath' => 'data.id', 'variableKey' => 'newProjectId', 'scope' => 'workflow'],
                        ],
                        'blocking' => true,
                    ],
                    [
                        'endpoint' => HttpMethod::POST->value.' /projects/:project/integrations',
                        'label' => 'Add an integration',
                        'method' => HttpMethod::POST->value,
                        'url' => '/projects/:project/integrations',
                        'path_params' => ['project' => '{{newProjectId}}'],
                        'auth_type' => AuthType::Inherit->value,
                        'body' => ['key' => 'demo-{{newProjectId}}'],
                        'assertions' => ['perThread' => [
                            ['type' => 'status', 'operator' => 'eq', 'expected' => 201],
                        ]],
                        'extract' => [
                            ['jsonPath' => 'data.key', 'variableKey' => 'newIntegrationKey', 'scope' => 'workflow'],
                            ['jsonPath' => 'data.token', 'variableKey' => 'newSyncCode', 'scope' => 'workflow'],
                        ],
                        'blocking' => true,
                    ],
                    [
                        'endpoint' => $syncEndpoint,
                        'label' => 'Dry-run push',
                        'method' => HttpMethod::PUT->value,
                        'url' => '/integrations/:key/sync',
                        'path_params' => ['key' => '{{newIntegrationKey}}'],
                        'auth_type' => AuthType::Bearer->value,
                        'auth_config' => ['token' => '{{newSyncCode}}'],
                        'body' => ['dry_run' => true, 'spec' => $sample],
                        'assertions' => ['perThread' => [
                            ['type' => 'status', 'operator' => 'eq', 'expected' => 200],
                            ['type' => 'field', 'path' => 'data.status', 'operator' => 'eq', 'expected' => 'dry_run'],
                            ['type' => 'field', 'path' => 'data.would_be_refused', 'operator' => 'eq', 'expected' => false],
                        ]],
                        'blocking' => true,
                    ],
                    [
                        'endpoint' => $syncEndpoint,
                        'label' => 'Push',
                        'method' => HttpMethod::PUT->value,
                        'url' => '/integrations/:key/sync',
                        'path_params' => ['key' => '{{newIntegrationKey}}'],
                        'auth_type' => AuthType::Bearer->value,
                        'auth_config' => ['token' => '{{newSyncCode}}'],
                        'body' => ['spec' => $sample],
                        'assertions' => ['perThread' => [
                            ['type' => 'status', 'operator' => 'eq', 'expected' => 200],
                            ['type' => 'field', 'path' => 'data.status', 'operator' => 'eq', 'expected' => 'applied'],
                        ]],
                        'blocking' => true,
                    ],
                    [
                        'endpoint' => HttpMethod::GET->value.' /projects/:project/endpoints',
                        'label' => 'List the endpoints',
                        'method' => HttpMethod::GET->value,
                        'url' => '/projects/:project/endpoints',
                        'path_params' => ['project' => '{{newProjectId}}'],
                        'auth_type' => AuthType::Inherit->value,
                        'assertions' => ['perThread' => [
                            ['type' => 'status', 'operator' => 'eq', 'expected' => 200],
                            ['type' => 'arrayLength', 'path' => 'data', 'operator' => 'eq', 'expected' => 1],
                        ]],
                        'blocking' => true,
                    ],
                    [
                        'endpoint' => HttpMethod::DELETE->value.' /projects/:project',
                        'label' => 'Delete the demo project',
                        'method' => HttpMethod::DELETE->value,
                        'url' => '/projects/:project',
                        'path_params' => ['project' => '{{newProjectId}}'],
                        'auth_type' => AuthType::Inherit->value,
                        'assertions' => ['perThread' => [
                            ['type' => 'status', 'operator' => 'eq', 'expected' => 204],
                        ]],
                        'blocking' => true,
                    ],
                ],
            ],
            [
                'name' => 'Check a spec before pushing',
                'description' => 'Dry run only: replace the spec in the step body with yours. Fill integrationKey and syncCode first.',
                'steps' => [
                    [
                        'endpoint' => $syncEndpoint,
                        'label' => 'Dry-run push',
                        'method' => HttpMethod::PUT->value,
                        'url' => '/integrations/:key/sync',
                        'path_params' => ['key' => '{{integrationKey}}'],
                        'auth_type' => AuthType::Bearer->value,
                        'auth_config' => ['token' => '{{syncCode}}'],
                        'body' => ['dry_run' => true, 'spec' => $sample],
                        'assertions' => ['perThread' => [
                            ['type' => 'status', 'operator' => 'eq', 'expected' => 200],
                            ['type' => 'field', 'path' => 'data.would_be_refused', 'operator' => 'eq', 'expected' => false],
                            ['type' => 'field', 'path' => 'data.summary.added', 'operator' => 'exists'],
                            ['type' => 'field', 'path' => 'data.summary.changed', 'operator' => 'exists'],
                            ['type' => 'field', 'path' => 'data.summary.removed', 'operator' => 'exists'],
                        ]],
                        'blocking' => true,
                    ],
                ],
            ],
        ];
    }
}
