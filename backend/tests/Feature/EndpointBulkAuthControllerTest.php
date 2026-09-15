<?php

namespace Tests\Feature;

use App\Enums\AuthType;
use App\Models\Endpoint;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class EndpointBulkAuthControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // PATCH /api/projects/{project}/endpoints/bulk-auth
    // -------------------------------------------------------------------------

    public function test_bulk_update_auth_reassigns_selected_endpoints_to_inherit(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $a = Endpoint::factory()->create(['project_id' => $project->id, 'auth_type' => AuthType::Bearer->value, 'auth_config' => ['type' => 'bearer', 'token' => 'x']]);
        $b = Endpoint::factory()->create(['project_id' => $project->id, 'auth_type' => AuthType::Basic->value]);
        $untouched = Endpoint::factory()->create(['project_id' => $project->id, 'auth_type' => AuthType::Bearer->value]);

        $response = $this->actingAs($user)->patchJson("/api/projects/{$project->id}/endpoints/bulk-auth", [
            'endpoint_ids' => [$a->id, $b->id],
            'auth_type' => 'inherit',
            'auth_config' => null,
        ]);

        $response->assertStatus(200)->assertJsonCount(2, 'data');
        $this->assertSame('inherit', $a->fresh()->auth_type->value);
        $this->assertNull($a->fresh()->auth_config);
        $this->assertSame('inherit', $b->fresh()->auth_type->value);
        $this->assertSame('bearer', $untouched->fresh()->auth_type->value);
    }

    public function test_bulk_update_auth_ignores_endpoint_ids_from_another_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $mine = Endpoint::factory()->create(['project_id' => $project->id, 'auth_type' => AuthType::Bearer->value]);

        $otherOwner = User::factory()->create();
        $otherProject = Project::factory()->create(['created_by' => $otherOwner->id]);
        $theirs = Endpoint::factory()->create(['project_id' => $otherProject->id, 'auth_type' => AuthType::Bearer->value]);

        $response = $this->actingAs($user)->patchJson("/api/projects/{$project->id}/endpoints/bulk-auth", [
            'endpoint_ids' => [$mine->id, $theirs->id],
            'auth_type' => 'inherit',
        ]);

        $response->assertStatus(200)->assertJsonCount(1, 'data');
        $this->assertSame('inherit', $mine->fresh()->auth_type->value);
        $this->assertSame('bearer', $theirs->fresh()->auth_type->value);
    }

    public function test_bulk_update_auth_requires_authentication(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $response = $this->patchJson("/api/projects/{$project->id}/endpoints/bulk-auth", [
            'endpoint_ids' => [$endpoint->id],
            'auth_type' => 'inherit',
        ]);

        $response->assertStatus(401);
    }

    public function test_bulk_update_auth_returns_404_for_a_project_the_user_does_not_belong_to(): void
    {
        $user = User::factory()->create();
        $otherOwner = User::factory()->create();
        $otherProject = Project::factory()->create(['created_by' => $otherOwner->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $otherProject->id]);

        $response = $this->actingAs($user)->patchJson("/api/projects/{$otherProject->id}/endpoints/bulk-auth", [
            'endpoint_ids' => [$endpoint->id],
            'auth_type' => 'inherit',
        ]);

        $response->assertStatus(404);
    }

    public function test_bulk_update_auth_validates_payload(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->patchJson("/api/projects/{$project->id}/endpoints/bulk-auth", [
            'endpoint_ids' => [],
            'auth_type' => 'not-a-real-type',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['endpoint_ids', 'auth_type']);
    }
}
