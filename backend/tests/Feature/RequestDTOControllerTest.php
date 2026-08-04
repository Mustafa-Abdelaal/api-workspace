<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\RequestDTO;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class RequestDTOControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/endpoints/{endpoint}/dto
    // -------------------------------------------------------------------------

    public function test_show_returns_dto_for_owned_endpoint(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create([
            'endpoint_id' => $endpoint->id,
            'description' => 'Payload for creating a user.',
        ]);

        $response = $this->actingAs($user)->getJson("/api/endpoints/{$endpoint->id}/dto");

        $response->assertStatus(200)
            ->assertJsonPath('data.id', $dto->id)
            ->assertJsonPath('data.endpoint_id', $endpoint->id)
            ->assertJsonPath('data.description', 'Payload for creating a user.')
            ->assertJsonStructure(['data' => ['id', 'endpoint_id', 'description', 'created_at', 'updated_at']]);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.id'));
        $this->assertNotNull($response->json('data.created_at'));
        $this->assertNotNull($response->json('data.updated_at'));
    }

    public function test_show_returns_null_when_no_dto_exists(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->getJson("/api/endpoints/{$endpoint->id}/dto")
            ->assertOk()
            ->assertJsonPath('data', null);
    }

    public function test_show_returns_dto_via_request_schema_id_when_no_owned_dto_exists(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $owningEndpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $sharedDto = RequestDTO::factory()->create([
            'endpoint_id' => $owningEndpoint->id,
            'description' => 'Shared payload schema.',
        ]);
        $referencingEndpoint = Endpoint::factory()->create([
            'project_id' => $project->id,
            'request_schema_id' => $sharedDto->id,
        ]);

        $this->actingAs($user)
            ->getJson("/api/endpoints/{$referencingEndpoint->id}/dto")
            ->assertStatus(200)
            ->assertJsonPath('data.id', $sharedDto->id)
            ->assertJsonPath('data.description', 'Shared payload schema.');
    }

    public function test_show_prefers_request_schema_id_over_owned_dto(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $owningEndpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $sharedDto = RequestDTO::factory()->create([
            'endpoint_id' => $owningEndpoint->id,
            'description' => 'Shared payload schema.',
        ]);
        $endpoint = Endpoint::factory()->create([
            'project_id' => $project->id,
            'request_schema_id' => $sharedDto->id,
        ]);
        $ownedDto = RequestDTO::factory()->create([
            'endpoint_id' => $endpoint->id,
            'description' => 'Own payload schema.',
        ]);

        $response = $this->actingAs($user)->getJson("/api/endpoints/{$endpoint->id}/dto");

        $response->assertStatus(200)
            ->assertJsonPath('data.id', $sharedDto->id);
        $this->assertNotEquals($ownedDto->id, $response->json('data.id'));
    }

    public function test_show_includes_usage_count_for_unshared_dto(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->getJson("/api/endpoints/{$endpoint->id}/dto")
            ->assertStatus(200)
            ->assertJsonPath('data.used_by_count', 1)
            ->assertJsonPath('data.used_by.0.id', $endpoint->id);
    }

    public function test_show_includes_usage_count_and_consumers_for_shared_dto(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $owningEndpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $sharedDto = RequestDTO::factory()->create(['endpoint_id' => $owningEndpoint->id]);
        $referencingEndpoint = Endpoint::factory()->create([
            'project_id' => $project->id,
            'request_schema_id' => $sharedDto->id,
        ]);

        $response = $this->actingAs($user)->getJson("/api/endpoints/{$referencingEndpoint->id}/dto");

        $response->assertStatus(200)
            ->assertJsonPath('data.used_by_count', 2);

        $consumerIds = collect($response->json('data.used_by'))->pluck('id')->all();
        $this->assertEqualsCanonicalizing([$owningEndpoint->id, $referencingEndpoint->id], $consumerIds);
    }

    public function test_show_returns_404_for_another_users_endpoint(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->getJson("/api/endpoints/{$endpoint->id}/dto")
            ->assertStatus(404);
    }

    public function test_show_requires_authentication(): void
    {
        $endpoint = Endpoint::factory()->create();

        $this->getJson("/api/endpoints/{$endpoint->id}/dto")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // GET /api/projects/{project}/dtos
    // -------------------------------------------------------------------------

    public function test_index_for_project_includes_usage_count_per_dto(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $owningEndpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $sharedDto = RequestDTO::factory()->create(['endpoint_id' => $owningEndpoint->id]);
        Endpoint::factory()->create([
            'project_id' => $project->id,
            'request_schema_id' => $sharedDto->id,
        ]);
        $unsharedEndpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $unsharedDto = RequestDTO::factory()->create(['endpoint_id' => $unsharedEndpoint->id]);

        $response = $this->actingAs($user)->getJson("/api/projects/{$project->id}/dtos");

        $response->assertStatus(200);

        $byId = collect($response->json('data'))->keyBy('id');
        $this->assertSame(2, $byId[$sharedDto->id]['used_by_count']);
        $this->assertSame(1, $byId[$unsharedDto->id]['used_by_count']);
    }

    public function test_index_for_project_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->getJson("/api/projects/{$project->id}/dtos")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/endpoints/{endpoint}/dto
    // -------------------------------------------------------------------------

    public function test_store_creates_dto_and_returns_201(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/dto", [
            'description' => 'Defines the registration payload.',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.endpoint_id', $endpoint->id)
            ->assertJsonPath('data.description', 'Defines the registration payload.')
            ->assertJsonStructure(['data' => ['id', 'endpoint_id', 'description', 'created_at', 'updated_at']]);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.id'));
        $this->assertDatabaseHas('request_dtos', [
            'endpoint_id' => $endpoint->id,
            'description' => 'Defines the registration payload.',
        ]);
    }

    public function test_store_creates_dto_without_description(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/dto", []);

        $response->assertStatus(201)
            ->assertJsonPath('data.description', null);
    }

    public function test_store_rejects_duplicate_dto(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->postJson("/api/endpoints/{$endpoint->id}/dto", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['endpoint_id']);
    }

    public function test_store_returns_404_for_another_users_endpoint(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/endpoints/{$endpoint->id}/dto", [])
            ->assertStatus(404);
    }

    public function test_store_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($qa)
            ->postJson("/api/endpoints/{$endpoint->id}/dto", [])
            ->assertStatus(404);
    }

    public function test_store_requires_authentication(): void
    {
        $endpoint = Endpoint::factory()->create();

        $this->postJson("/api/endpoints/{$endpoint->id}/dto", [])->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // PUT /api/dtos/{dto}
    // -------------------------------------------------------------------------

    public function test_update_modifies_dto_for_owner(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create([
            'endpoint_id' => $endpoint->id,
            'description' => 'Old description.',
        ]);

        $response = $this->actingAs($user)->putJson("/api/dtos/{$dto->id}", [
            'description' => 'Updated description.',
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.description', 'Updated description.');

        $this->assertDatabaseHas('request_dtos', [
            'id' => $dto->id,
            'description' => 'Updated description.',
        ]);
    }

    public function test_update_can_null_out_description(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create([
            'endpoint_id' => $endpoint->id,
            'description' => 'Some description.',
        ]);

        $this->actingAs($user)
            ->putJson("/api/dtos/{$dto->id}", ['description' => null])
            ->assertStatus(200)
            ->assertJsonPath('data.description', null);

        $this->assertDatabaseHas('request_dtos', ['id' => $dto->id, 'description' => null]);
    }

    public function test_update_returns_404_for_another_users_dto(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->putJson("/api/dtos/{$dto->id}", ['description' => 'Hijack'])
            ->assertStatus(404);
    }

    public function test_update_returns_404_for_frontend_role(): void
    {
        $owner = User::factory()->create();
        $frontend = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->frontend()->create(['project_id' => $project->id, 'user_id' => $frontend->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($frontend)
            ->putJson("/api/dtos/{$dto->id}", ['description' => 'Hack'])
            ->assertStatus(404);
    }

    public function test_update_requires_authentication(): void
    {
        $dto = RequestDTO::factory()->create();

        $this->putJson("/api/dtos/{$dto->id}", [])->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/dtos/{dto}
    // -------------------------------------------------------------------------

    public function test_destroy_deletes_dto_for_owner(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->deleteJson("/api/dtos/{$dto->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('request_dtos', ['id' => $dto->id]);
    }

    public function test_destroy_returns_404_for_another_users_dto(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->deleteJson("/api/dtos/{$dto->id}")
            ->assertStatus(404);

        $this->assertDatabaseHas('request_dtos', ['id' => $dto->id]);
    }

    public function test_destroy_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($qa)
            ->deleteJson("/api/dtos/{$dto->id}")
            ->assertStatus(404);

        $this->assertDatabaseHas('request_dtos', ['id' => $dto->id]);
    }

    public function test_destroy_requires_authentication(): void
    {
        $dto = RequestDTO::factory()->create();

        $this->deleteJson("/api/dtos/{$dto->id}")->assertStatus(401);
    }

    public function test_destroy_cascades_from_endpoint_deletion(): void
    {
        $user = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $user->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->assertDatabaseCount('request_dtos', 1);

        $endpoint->delete();

        $this->assertDatabaseCount('request_dtos', 0);
    }
}
