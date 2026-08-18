<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\ProjectDefaultHeader;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProjectDefaultHeaderControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/projects/{project}/default-headers
    // -------------------------------------------------------------------------

    public function test_index_returns_default_headers_for_project_member(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        ProjectDefaultHeader::factory()->create(['project_id' => $project->id, 'key' => 'X-Custom', 'value' => 'yes', 'order' => 0]);
        ProjectDefaultHeader::factory()->create(['project_id' => $project->id, 'key' => 'Accept', 'value' => 'application/json', 'order' => 1]);

        $response = $this->actingAs($user)->getJson("/api/projects/{$project->id}/default-headers");

        $response->assertStatus(200)
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.key', 'X-Custom')
            ->assertJsonPath('data.1.key', 'Accept')
            ->assertJsonStructure(['data' => [['id', 'project_id', 'key', 'value', 'order', 'created_at', 'updated_at']]]);
    }

    public function test_index_returns_headers_ordered_by_order(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        ProjectDefaultHeader::factory()->create(['project_id' => $project->id, 'key' => 'Last', 'order' => 2]);
        ProjectDefaultHeader::factory()->create(['project_id' => $project->id, 'key' => 'First', 'order' => 0]);

        $response = $this->actingAs($user)->getJson("/api/projects/{$project->id}/default-headers");

        $response->assertJsonPath('data.0.key', 'First')
            ->assertJsonPath('data.1.key', 'Last');
    }

    public function test_index_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->getJson("/api/projects/{$project->id}/default-headers")->assertStatus(401);
    }

    public function test_index_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);

        $this->actingAs($user)
            ->getJson("/api/projects/{$project->id}/default-headers")
            ->assertStatus(404);
    }

    // -------------------------------------------------------------------------
    // POST /api/projects/{project}/default-headers
    // -------------------------------------------------------------------------

    public function test_store_creates_default_header_for_owner(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/default-headers", [
            'key' => 'X-Api-Version',
            'value' => '2',
            'order' => 0,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.key', 'X-Api-Version')
            ->assertJsonPath('data.value', '2')
            ->assertJsonPath('data.project_id', $project->id);

        $this->assertDatabaseHas('project_default_headers', ['project_id' => $project->id, 'key' => 'X-Api-Version']);
    }

    public function test_store_allows_backend_role(): void
    {
        $owner = User::factory()->create();
        $backend = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->backend()->create(['project_id' => $project->id, 'user_id' => $backend->id]);

        $this->actingAs($backend)->postJson("/api/projects/{$project->id}/default-headers", [
            'key' => 'X-Backend',
            'value' => 'true',
        ])->assertStatus(201);
    }

    public function test_store_returns_404_for_frontend_role(): void
    {
        $owner = User::factory()->create();
        $frontend = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->frontend()->create(['project_id' => $project->id, 'user_id' => $frontend->id]);

        $this->actingAs($frontend)->postJson("/api/projects/{$project->id}/default-headers", [
            'key' => 'X-Hack',
            'value' => 'true',
        ])->assertStatus(404);
    }

    public function test_store_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->postJson("/api/projects/{$project->id}/default-headers", ['key' => 'X', 'value' => 'y'])
            ->assertStatus(401);
    }

    public function test_store_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/default-headers", ['key' => 'X', 'value' => 'y'])
            ->assertStatus(404);
    }

    public function test_store_rejects_missing_key(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/default-headers", ['value' => 'y'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    public function test_store_rejects_missing_value(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/default-headers", ['key' => 'X'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['value']);
    }

    public function test_store_rejects_a_key_that_case_insensitively_duplicates_an_existing_header(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        ProjectDefaultHeader::factory()->create(['project_id' => $project->id, 'key' => 'Content-Type']);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/default-headers", ['key' => 'content-type', 'value' => 'text/plain'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    public function test_store_trims_key_and_rejects_a_whitespace_variant_of_an_existing_header(): void
    {
        // Audit F-H6 — the unique check's case-insensitive collation is PAD SPACE, not
        // whitespace-insensitive, so an untrimmed leading-space key used to pass this check
        // and create a second row the frontend's own key-normalizer silently collapsed back
        // into one, dropping it from what's actually sent.
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        ProjectDefaultHeader::factory()->create(['project_id' => $project->id, 'key' => 'Content-Type']);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/default-headers", ['key' => '  Content-Type ', 'value' => 'text/plain'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    public function test_store_trims_leading_and_trailing_whitespace_from_key(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/default-headers", [
            'key' => '  X-Tenant-Id  ',
            'value' => 'acme',
        ]);

        $response->assertStatus(201)->assertJsonPath('data.key', 'X-Tenant-Id');
        $this->assertDatabaseHas('project_default_headers', ['project_id' => $project->id, 'key' => 'X-Tenant-Id']);
    }

    public function test_store_allows_a_key_that_duplicates_a_header_on_a_different_project(): void
    {
        $user = User::factory()->create();
        $projectA = $this->createOwnedProject($user);
        $projectB = $this->createOwnedProject($user);
        ProjectDefaultHeader::factory()->create(['project_id' => $projectA->id, 'key' => 'Content-Type']);

        $this->actingAs($user)
            ->postJson("/api/projects/{$projectB->id}/default-headers", ['key' => 'Content-Type', 'value' => 'application/json'])
            ->assertStatus(201);
    }

    // -------------------------------------------------------------------------
    // PUT /api/default-headers/{header}
    // -------------------------------------------------------------------------

    public function test_update_modifies_header_for_owner(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $header = ProjectDefaultHeader::factory()->create(['project_id' => $project->id, 'key' => 'Old']);

        $response = $this->actingAs($user)->putJson("/api/default-headers/{$header->id}", [
            'key' => 'New',
            'value' => 'updated',
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.key', 'New')
            ->assertJsonPath('data.value', 'updated');

        $this->assertDatabaseHas('project_default_headers', ['id' => $header->id, 'key' => 'New']);
    }

    public function test_update_trims_leading_and_trailing_whitespace_from_key(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $header = ProjectDefaultHeader::factory()->create(['project_id' => $project->id, 'key' => 'Old']);

        $response = $this->actingAs($user)->putJson("/api/default-headers/{$header->id}", [
            'key' => '  X-Tenant-Id  ',
        ]);

        $response->assertStatus(200)->assertJsonPath('data.key', 'X-Tenant-Id');
        $this->assertDatabaseHas('project_default_headers', ['id' => $header->id, 'key' => 'X-Tenant-Id']);
    }

    public function test_update_allows_backend_role(): void
    {
        $owner = User::factory()->create();
        $backend = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->backend()->create(['project_id' => $project->id, 'user_id' => $backend->id]);
        $header = ProjectDefaultHeader::factory()->create(['project_id' => $project->id]);

        $this->actingAs($backend)->putJson("/api/default-headers/{$header->id}", [
            'value' => 'backend-set',
        ])->assertStatus(200);
    }

    public function test_update_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $header = ProjectDefaultHeader::factory()->create(['project_id' => $project->id]);

        $this->actingAs($qa)->putJson("/api/default-headers/{$header->id}", ['value' => 'hack'])
            ->assertStatus(404);
    }

    public function test_update_requires_authentication(): void
    {
        $header = ProjectDefaultHeader::factory()->create();

        $this->putJson("/api/default-headers/{$header->id}", ['value' => 'x'])->assertStatus(401);
    }

    public function test_update_returns_404_for_another_users_header(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);
        $header = ProjectDefaultHeader::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/default-headers/{$header->id}", ['value' => 'x'])
            ->assertStatus(404);
    }

    public function test_update_rejects_empty_key(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $header = ProjectDefaultHeader::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/default-headers/{$header->id}", ['key' => ''])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    public function test_update_rejects_a_key_that_case_insensitively_collides_with_a_sibling_header(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        ProjectDefaultHeader::factory()->create(['project_id' => $project->id, 'key' => 'Accept']);
        $header = ProjectDefaultHeader::factory()->create(['project_id' => $project->id, 'key' => 'X-Custom']);

        $this->actingAs($user)
            ->putJson("/api/default-headers/{$header->id}", ['key' => 'accept'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    public function test_update_allows_resubmitting_a_header_with_its_own_unchanged_key(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $header = ProjectDefaultHeader::factory()->create(['project_id' => $project->id, 'key' => 'Accept']);

        $this->actingAs($user)
            ->putJson("/api/default-headers/{$header->id}", ['key' => 'Accept', 'value' => 'updated'])
            ->assertStatus(200)
            ->assertJsonPath('data.value', 'updated');
    }

    // -------------------------------------------------------------------------
    // DELETE /api/default-headers/{header}
    // -------------------------------------------------------------------------

    public function test_destroy_deletes_header_for_owner(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $header = ProjectDefaultHeader::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->deleteJson("/api/default-headers/{$header->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('project_default_headers', ['id' => $header->id]);
    }

    public function test_destroy_requires_authentication(): void
    {
        $header = ProjectDefaultHeader::factory()->create();

        $this->deleteJson("/api/default-headers/{$header->id}")->assertStatus(401);
    }

    public function test_destroy_returns_404_for_another_users_header(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);
        $header = ProjectDefaultHeader::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->deleteJson("/api/default-headers/{$header->id}")
            ->assertStatus(404);

        $this->assertDatabaseHas('project_default_headers', ['id' => $header->id]);
    }

    public function test_destroy_cascades_on_project_deletion(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        ProjectDefaultHeader::factory()->count(3)->create(['project_id' => $project->id]);

        $project->delete();

        $this->assertDatabaseCount('project_default_headers', 0);
    }
}
