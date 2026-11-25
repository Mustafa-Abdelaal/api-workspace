<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\Environment;
use App\Models\IntegrationContract;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\ProjectMember;
use App\Models\User;
use App\Services\IntegrationContractService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

// GET /api/integrations/{integration}/readiness: what the integration's latest shared push is missing,
// counted from its stored contract at view time. It takes no body or query input, so there is no 422 tier.
class IntegrationReadinessTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Project $project;

    private ProjectIntegration $integration;

    protected function setUp(): void
    {
        parent::setUp();

        $this->owner = User::factory()->create();
        $this->project = $this->createOwnedProject($this->owner);
        $this->integration = ProjectIntegration::factory()->create([
            'project_id' => $this->project->id,
            'key' => 'rx',
            'created_by' => $this->owner->id,
        ]);
    }

    /** @return array<string, mixed> */
    private function field(string $name, ?string $example = null, ?string $default = null, ?array $enum = null): array
    {
        return [
            'name' => $name, 'type' => 'string', 'required' => true, 'nullable' => false,
            'default_value' => $default, 'example' => $example, 'enum_values' => $enum, 'enum_labels' => null,
            'sample_value' => null, 'resource' => null, 'description' => null,
        ];
    }

    /** @return array<string, mixed> */
    private function stored(string $method, string $path, array $requestFields = [], ?string $resource = null, array $responseFields = []): array
    {
        return [
            'hash' => 'h', 'compare_hash' => 'c', 'method' => $method, 'path' => $path, 'path_params' => [], 'query_params' => [],
            'request_fields' => $requestFields,
            'response' => ['resource' => $resource, 'shape' => 'single', 'wrapped' => true, 'fields' => $responseFields],
        ];
    }

    private function contract(?string $environmentId, array $endpoints, int $minutesAgo = 0): IntegrationContract
    {
        return IntegrationContract::create([
            'project_integration_id' => $this->integration->id,
            'environment_id' => $environmentId,
            'contract' => ['endpoints' => $endpoints, 'resources' => []],
            'summary' => ['added' => 0, 'changed' => 0, 'removed' => 0, 'unchanged' => 0],
            'synced_at' => now()->subMinutes($minutesAgo),
        ]);
    }

    private function row(string $key, string $method, string $path, ?string $description, ?string $localOwnerId = null): Endpoint
    {
        return Endpoint::factory()->create([
            'project_id' => $this->project->id, 'method' => $method, 'path' => $path, 'description' => $description,
            'source_key' => $key, 'source_hash' => 'h', 'local_owner_id' => $localOwnerId,
        ]);
    }

    private function url(?string $id = null): string
    {
        return '/api/integrations/'.($id ?? $this->integration->id).'/readiness';
    }

    public function test_a_member_reads_the_gaps_of_the_latest_shared_push(): void
    {
        $production = Environment::factory()->create(['project_id' => $this->project->id, 'name' => 'production']);
        $staging = Environment::factory()->create(['project_id' => $this->project->id, 'name' => 'staging']);
        // An older shared push: never counted.
        $this->contract($staging->id, ['GET /old' => $this->stored('GET', '/old')], minutesAgo: 30);
        $this->contract($production->id, [
            'GET /customers' => $this->stored('GET', '/customers', resource: 'schema:Customer'),
            'POST /orders' => $this->stored('POST', '/orders', [
                $this->field('note'),
                $this->field('sku'),
                $this->field('qty', example: '2'),
                $this->field('size', default: 'm'),
                $this->field('kind', enum: ['a', 'b']),
            ], responseFields: [$this->field('id')]),
            'DELETE /orders/{}' => $this->stored('DELETE', '/orders/{order}'),
        ], minutesAgo: 5);
        $customers = $this->row('GET /customers', 'GET', '/customers', null);
        $orders = $this->row('POST /orders', 'POST', '/orders', '   ');
        $this->row('DELETE /orders/{}', 'DELETE', '/orders/{order}', 'Cancels an order.');

        $member = User::factory()->create();
        ProjectMember::factory()->backend()->create(['project_id' => $this->project->id, 'user_id' => $member->id]);

        $this->actingAs($member)->getJson($this->url())
            ->assertOk()
            ->assertJsonPath('data.environment', 'production')
            ->assertJsonPath('data.no_description.count', 2)
            ->assertJsonPath('data.no_description.endpoints', [
                ['id' => $customers->id, 'method' => 'GET', 'path' => '/customers'],
                ['id' => $orders->id, 'method' => 'POST', 'path' => '/orders'],
            ])
            ->assertJsonPath('data.no_example.count', 2)
            ->assertJsonPath('data.no_example.endpoints', [['id' => $orders->id, 'method' => 'POST', 'path' => '/orders']])
            ->assertJsonPath('data.no_response_shape.count', 1)
            ->assertJsonPath('data.no_response_shape.endpoints.0.path', '/orders/{order}');
    }

    public function test_a_local_push_is_never_counted_and_no_push_returns_empty_gaps(): void
    {
        $local = Environment::factory()->create(['project_id' => $this->project->id, 'name' => 'local', 'owner_id' => $this->owner->id]);
        $this->contract($local->id, ['GET /x' => $this->stored('GET', '/x')]);

        $this->actingAs($this->owner)->getJson($this->url())
            ->assertOk()
            ->assertJsonPath('data.environment', null)
            ->assertJsonPath('data.synced_at', null)
            ->assertJsonPath('data.no_response_shape', ['count' => 0, 'endpoints' => []]);
    }

    public function test_the_manual_push_has_no_environment_and_lists_are_capped(): void
    {
        $endpoints = [];
        for ($i = 0; $i < IntegrationContractService::READINESS_LIST_CAP + 5; $i++) {
            $endpoints["GET /e{$i}"] = $this->stored('GET', "/e{$i}");
        }
        $this->contract(null, $endpoints);

        $response = $this->actingAs($this->owner)->getJson($this->url())
            ->assertOk()
            ->assertJsonPath('data.environment', null)
            ->assertJsonPath('data.no_response_shape.count', IntegrationContractService::READINESS_LIST_CAP + 5)
            ->assertJsonPath('data.no_response_shape.endpoints.0.id', null);
        $this->assertCount(IntegrationContractService::READINESS_LIST_CAP, $response->json('data.no_response_shape.endpoints'));
        $this->assertNotNull($response->json('data.synced_at'));
    }

    public function test_reading_readiness_requires_authentication(): void
    {
        $this->getJson($this->url())->assertUnauthorized();
    }

    public function test_a_non_member_cannot_read_readiness(): void
    {
        $stranger = User::factory()->create();
        $this->createOwnedProject($stranger);

        $this->actingAs($stranger)->getJson($this->url())->assertNotFound();
    }

    public function test_an_unknown_integration_is_not_found(): void
    {
        $this->actingAs($this->owner)->getJson($this->url('01JD4FC9RNJV69WK0727JFGV09'))->assertNotFound();
    }
}
