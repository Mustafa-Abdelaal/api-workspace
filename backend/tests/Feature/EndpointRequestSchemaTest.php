<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\Project;
use App\Models\RequestDTO;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class EndpointRequestSchemaTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/projects/{project}/dtos
    // -------------------------------------------------------------------------

    public function test_index_for_project_returns_dtos_with_endpoint_context(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id, 'description' => 'Login payload']);

        $response = $this->actingAs($user)->getJson("/api/projects/{$project->id}/dtos");

        $response->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $dto->id)
            ->assertJsonPath('data.0.endpoint_id', $endpoint->id)
            ->assertJsonPath('data.0.description', 'Login payload')
            ->assertJsonPath('data.0.endpoint.method', $endpoint->method->value)
            ->assertJsonPath('data.0.endpoint.path', $endpoint->path)
            ->assertJsonStructure(['data' => [['id', 'endpoint_id', 'description', 'endpoint' => ['name', 'method', 'path']]]]);
    }

    public function test_index_for_project_returns_empty_for_project_with_no_dtos(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->getJson("/api/projects/{$project->id}/dtos")
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    public function test_index_for_project_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->getJson("/api/projects/{$project->id}/dtos")
            ->assertUnauthorized();
    }

    public function test_index_for_project_returns_404_for_non_member(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->getJson("/api/projects/{$project->id}/dtos")
            ->assertNotFound();
    }

    // -------------------------------------------------------------------------
    // POST /api/projects/{project}/endpoints — store with request_schema_id
    // -------------------------------------------------------------------------

    public function test_store_with_request_schema_id_persists_link(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $existing = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $existing->id]);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'POST',
            'path' => '/users',
            'auth_type' => 'inherit',
            'request_schema_id' => $dto->id,
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.request_schema_id', $dto->id);

        $this->assertDatabaseHas('endpoints', [
            'id' => $response->json('data.id'),
            'request_schema_id' => $dto->id,
        ]);
    }

    public function test_store_rejects_request_schema_id_from_different_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $other = User::factory()->create();
        $otherProject = Project::factory()->create(['created_by' => $other->id]);
        $foreignEndpoint = Endpoint::factory()->create(['project_id' => $otherProject->id]);
        $foreignDto = RequestDTO::factory()->create(['endpoint_id' => $foreignEndpoint->id]);

        $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'POST',
            'path' => '/users',
            'auth_type' => 'inherit',
            'request_schema_id' => $foreignDto->id,
        ])->assertUnprocessable();
    }

    public function test_endpoint_resource_includes_request_schema_id_field(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/health',
            'auth_type' => 'inherit',
        ]);

        $response->assertCreated()
            ->assertJsonStructure(['data' => ['id', 'request_schema_id']])
            ->assertJsonPath('data.request_schema_id', null);
    }

    // -------------------------------------------------------------------------
    // PUT /api/endpoints/{endpoint} — update with request_schema_id
    // -------------------------------------------------------------------------

    public function test_update_assigns_request_schema_id(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $sourceEndpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $sourceEndpoint->id]);

        $this->actingAs($user)->putJson("/api/endpoints/{$endpoint->id}", [
            'request_schema_id' => $dto->id,
        ])->assertOk()
            ->assertJsonPath('data.request_schema_id', $dto->id);

        $this->assertDatabaseHas('endpoints', [
            'id' => $endpoint->id,
            'request_schema_id' => $dto->id,
        ]);
    }

    public function test_update_can_clear_request_schema_id(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $sourceEndpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $sourceEndpoint->id]);
        $endpoint->update(['request_schema_id' => $dto->id]);

        $this->actingAs($user)->putJson("/api/endpoints/{$endpoint->id}", [
            'request_schema_id' => null,
        ])->assertOk()
            ->assertJsonPath('data.request_schema_id', null);

        $this->assertDatabaseHas('endpoints', ['id' => $endpoint->id, 'request_schema_id' => null]);
    }

    public function test_update_rejects_request_schema_id_from_different_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $other = User::factory()->create();
        $otherProject = Project::factory()->create(['created_by' => $other->id]);
        $foreignEndpoint = Endpoint::factory()->create(['project_id' => $otherProject->id]);
        $foreignDto = RequestDTO::factory()->create(['endpoint_id' => $foreignEndpoint->id]);

        $this->actingAs($user)->putJson("/api/endpoints/{$endpoint->id}", [
            'request_schema_id' => $foreignDto->id,
        ])->assertUnprocessable();
    }

    public function test_update_requires_authentication_for_request_schema(): void
    {
        $endpoint = Endpoint::factory()->create();

        $this->putJson("/api/endpoints/{$endpoint->id}", ['request_schema_id' => null])
            ->assertUnauthorized();
    }
}
