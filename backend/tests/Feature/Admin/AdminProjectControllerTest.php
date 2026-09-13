<?php

namespace Tests\Feature\Admin;

use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdminProjectControllerTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): User
    {
        return User::factory()->create(['is_admin' => true]);
    }

    private function member(): User
    {
        return User::factory()->create(['is_admin' => false]);
    }

    public function test_index_returns_all_projects_for_admin(): void
    {
        $admin = $this->admin();
        $owner = User::factory()->create();
        Project::factory()->for($owner, 'createdBy')->count(2)->create();

        $response = $this->actingAs($admin)->getJson('/api/admin/projects');

        $response->assertStatus(200)
            ->assertJsonCount(2, 'data')
            ->assertJsonStructure(['data' => [[
                'id', 'name', 'is_verified', 'created_by' => ['id', 'name', 'email'],
                'endpoint_count', 'member_count', 'folder_count', 'environment_count', 'dto_count', 'created_at',
            ]]]);
    }

    public function test_index_returns_creator_and_counts(): void
    {
        $admin = $this->admin();
        $owner = User::factory()->create(['name' => 'Owner Name', 'email' => 'owner@example.com']);
        $project = Project::factory()->for($owner, 'createdBy')->create();
        $project->members()->create(['user_id' => $owner->id, 'role' => 'owner']);

        $response = $this->actingAs($admin)->getJson('/api/admin/projects');

        $entry = collect($response->json('data'))->firstWhere('id', $project->id);
        $this->assertSame('Owner Name', $entry['created_by']['name']);
        $this->assertSame('owner@example.com', $entry['created_by']['email']);
        $this->assertSame(1, $entry['member_count']);
        $this->assertSame(0, $entry['endpoint_count']);
        $this->assertFalse($entry['is_verified']);
    }

    public function test_index_requires_auth(): void
    {
        $this->getJson('/api/admin/projects')->assertStatus(401);
    }

    public function test_index_returns_403_for_non_admin(): void
    {
        $user = $this->member();

        $this->actingAs($user)->getJson('/api/admin/projects')->assertStatus(403);
    }

    // -------------------------------------------------------------------------
    // PATCH /api/admin/projects/{project}/verify
    // -------------------------------------------------------------------------

    public function test_verify_marks_project_as_verified(): void
    {
        $admin = $this->admin();
        $owner = User::factory()->create();
        $project = Project::factory()->for($owner, 'createdBy')->create();

        $response = $this->actingAs($admin)->patchJson("/api/admin/projects/{$project->id}/verify", [
            'is_verified' => true,
        ]);

        $response->assertStatus(200)->assertJsonPath('data.is_verified', true);
        $this->assertDatabaseHas('projects', ['id' => $project->id, 'is_verified' => true]);
    }

    public function test_verify_can_unmark_a_verified_project(): void
    {
        $admin = $this->admin();
        $owner = User::factory()->create();
        $project = Project::factory()->for($owner, 'createdBy')->create(['is_verified' => true]);

        $response = $this->actingAs($admin)->patchJson("/api/admin/projects/{$project->id}/verify", [
            'is_verified' => false,
        ]);

        $response->assertStatus(200)->assertJsonPath('data.is_verified', false);
        $this->assertDatabaseHas('projects', ['id' => $project->id, 'is_verified' => false]);
    }

    public function test_verify_requires_auth(): void
    {
        $owner = User::factory()->create();
        $project = Project::factory()->for($owner, 'createdBy')->create();

        $this->patchJson("/api/admin/projects/{$project->id}/verify", ['is_verified' => true])
            ->assertStatus(401);
    }

    public function test_verify_returns_403_for_non_admin(): void
    {
        $user = $this->member();
        $owner = User::factory()->create();
        $project = Project::factory()->for($owner, 'createdBy')->create();

        $this->actingAs($user)->patchJson("/api/admin/projects/{$project->id}/verify", ['is_verified' => true])
            ->assertStatus(403);
    }

    public function test_verify_returns_404_for_nonexistent_project(): void
    {
        $admin = $this->admin();

        $this->actingAs($admin)->patchJson('/api/admin/projects/nonexistent-id/verify', ['is_verified' => true])
            ->assertStatus(404);
    }

    public function test_verify_validates_is_verified_is_required_boolean(): void
    {
        $admin = $this->admin();
        $owner = User::factory()->create();
        $project = Project::factory()->for($owner, 'createdBy')->create();

        $this->actingAs($admin)->patchJson("/api/admin/projects/{$project->id}/verify", [])
            ->assertStatus(422)->assertJsonValidationErrors(['is_verified']);

        $this->actingAs($admin)->patchJson("/api/admin/projects/{$project->id}/verify", ['is_verified' => 'not-a-bool'])
            ->assertStatus(422)->assertJsonValidationErrors(['is_verified']);
    }

    // -------------------------------------------------------------------------
    // GET /api/admin/projects/{project}/members
    // -------------------------------------------------------------------------

    public function test_members_returns_members_for_a_project_admin_does_not_belong_to(): void
    {
        $admin = $this->admin();
        $owner = User::factory()->create();
        $project = Project::factory()->for($owner, 'createdBy')->create();
        $project->members()->create(['user_id' => $owner->id, 'role' => 'owner']);

        $response = $this->actingAs($admin)->getJson("/api/admin/projects/{$project->id}/members");

        $response->assertStatus(200)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.user.id', $owner->id)
            ->assertJsonPath('data.0.role', 'owner');
    }

    public function test_members_requires_auth(): void
    {
        $owner = User::factory()->create();
        $project = Project::factory()->for($owner, 'createdBy')->create();

        $this->getJson("/api/admin/projects/{$project->id}/members")->assertStatus(401);
    }

    public function test_members_returns_403_for_non_admin(): void
    {
        $user = $this->member();
        $owner = User::factory()->create();
        $project = Project::factory()->for($owner, 'createdBy')->create();

        $this->actingAs($user)->getJson("/api/admin/projects/{$project->id}/members")->assertStatus(403);
    }

    public function test_members_returns_404_for_nonexistent_project(): void
    {
        $admin = $this->admin();

        $this->actingAs($admin)->getJson('/api/admin/projects/nonexistent-id/members')->assertStatus(404);
    }
}
