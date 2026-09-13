<?php

namespace Tests\Feature\Admin;

use App\Enums\ProjectRole;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdminUserControllerTest extends TestCase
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

    // -------------------------------------------------------------------------
    // GET /api/admin/users
    // -------------------------------------------------------------------------

    public function test_index_returns_all_users_for_admin(): void
    {
        $admin = $this->admin();
        User::factory()->count(3)->create();

        $response = $this->actingAs($admin)->getJson('/api/admin/users');

        $response->assertStatus(200)
            ->assertJsonCount(4, 'data')
            ->assertJsonStructure([
                'data' => [['id', 'name', 'email', 'is_admin', 'created_at', 'projects']],
            ]);
    }

    public function test_index_includes_project_memberships(): void
    {
        $admin = $this->admin();
        $owner = User::factory()->create();
        $project = Project::factory()->for($owner, 'createdBy')->create(['name' => 'RX', 'is_verified' => true]);
        $project->members()->create(['user_id' => $owner->id, 'role' => ProjectRole::Owner]);
        $project->members()->create(['user_id' => $admin->id, 'role' => ProjectRole::Qa]);

        $response = $this->actingAs($admin)->getJson('/api/admin/users');

        $adminEntry = collect($response->json('data'))->firstWhere('id', $admin->id);
        $this->assertCount(1, $adminEntry['projects']);
        $this->assertSame('RX', $adminEntry['projects'][0]['name']);
        $this->assertSame('qa', $adminEntry['projects'][0]['role']);
        $this->assertTrue($adminEntry['projects'][0]['is_verified']);
    }

    public function test_index_requires_auth(): void
    {
        $this->getJson('/api/admin/users')->assertStatus(401);
    }

    public function test_index_returns_403_for_non_admin(): void
    {
        $user = $this->member();

        $this->actingAs($user)->getJson('/api/admin/users')->assertStatus(403);
    }

    // -------------------------------------------------------------------------
    // POST /api/admin/users
    // -------------------------------------------------------------------------

    public function test_store_creates_user_and_returns_201(): void
    {
        $admin = $this->admin();

        $response = $this->actingAs($admin)->postJson('/api/admin/users', [
            'name' => 'New User',
            'email' => 'new@example.com',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.name', 'New User')
            ->assertJsonPath('data.email', 'new@example.com')
            ->assertJsonPath('data.is_admin', false)
            ->assertJsonPath('data.projects', [])
            ->assertJsonStructure(['data' => ['id', 'name', 'email', 'is_admin', 'created_at', 'projects']]);

        $this->assertDatabaseHas('users', ['email' => 'new@example.com']);
    }

    public function test_store_assigns_user_to_project_when_project_id_and_role_given(): void
    {
        $admin = $this->admin();
        $owner = User::factory()->create();
        $project = Project::factory()->for($owner, 'createdBy')->create(['name' => 'RX']);
        $project->members()->create(['user_id' => $owner->id, 'role' => ProjectRole::Owner]);

        $response = $this->actingAs($admin)->postJson('/api/admin/users', [
            'name' => 'New Member',
            'email' => 'newmember@example.com',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
            'project_id' => $project->id,
            'role' => 'backend',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.projects.0.id', $project->id)
            ->assertJsonPath('data.projects.0.name', 'RX')
            ->assertJsonPath('data.projects.0.role', 'backend');

        $user = User::where('email', 'newmember@example.com')->firstOrFail();
        $this->assertDatabaseHas('project_members', [
            'project_id' => $project->id,
            'user_id' => $user->id,
            'role' => 'backend',
        ]);
    }

    public function test_store_requires_role_when_project_id_given(): void
    {
        $admin = $this->admin();
        $owner = User::factory()->create();
        $project = Project::factory()->for($owner, 'createdBy')->create();

        $this->actingAs($admin)->postJson('/api/admin/users', [
            'name' => 'New Member',
            'email' => 'newmember2@example.com',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
            'project_id' => $project->id,
        ])->assertStatus(422)->assertJsonValidationErrors(['role']);
    }

    public function test_store_validates_project_id_exists(): void
    {
        $admin = $this->admin();

        $this->actingAs($admin)->postJson('/api/admin/users', [
            'name' => 'New Member',
            'email' => 'newmember3@example.com',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
            'project_id' => 'nonexistent-id',
            'role' => 'backend',
        ])->assertStatus(422)->assertJsonValidationErrors(['project_id']);
    }

    public function test_store_validates_role_is_a_valid_assignable_role(): void
    {
        $admin = $this->admin();
        $owner = User::factory()->create();
        $project = Project::factory()->for($owner, 'createdBy')->create();

        $this->actingAs($admin)->postJson('/api/admin/users', [
            'name' => 'New Member',
            'email' => 'newmember4@example.com',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
            'project_id' => $project->id,
            'role' => 'owner',
        ])->assertStatus(422)->assertJsonValidationErrors(['role']);
    }

    public function test_store_requires_auth(): void
    {
        $this->postJson('/api/admin/users', [])->assertStatus(401);
    }

    public function test_store_returns_403_for_non_admin(): void
    {
        $user = $this->member();

        $this->actingAs($user)->postJson('/api/admin/users', [
            'name' => 'X',
            'email' => 'x@example.com',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
        ])->assertStatus(403);
    }

    public function test_store_validates_required_fields(): void
    {
        $admin = $this->admin();

        $this->actingAs($admin)->postJson('/api/admin/users', [])->assertStatus(422)
            ->assertJsonValidationErrors(['name', 'email', 'password']);
    }

    public function test_store_validates_email_format(): void
    {
        $admin = $this->admin();

        $this->actingAs($admin)->postJson('/api/admin/users', [
            'name' => 'Bad Email',
            'email' => 'not-an-email',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
        ])->assertStatus(422)->assertJsonValidationErrors(['email']);
    }

    public function test_store_validates_unique_email(): void
    {
        $admin = $this->admin();
        User::factory()->create(['email' => 'taken@example.com']);

        $this->actingAs($admin)->postJson('/api/admin/users', [
            'name' => 'Dup',
            'email' => 'taken@example.com',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
        ])->assertStatus(422)->assertJsonValidationErrors(['email']);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/admin/users/{user}
    // -------------------------------------------------------------------------

    public function test_destroy_deletes_user_and_returns_204(): void
    {
        $admin = $this->admin();
        $target = $this->member();

        $this->actingAs($admin)->deleteJson("/api/admin/users/{$target->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('users', ['id' => $target->id]);
    }

    public function test_destroy_requires_auth(): void
    {
        $target = $this->member();

        $this->deleteJson("/api/admin/users/{$target->id}")->assertStatus(401);
    }

    public function test_destroy_returns_403_for_non_admin(): void
    {
        $user = $this->member();
        $target = $this->member();

        $this->actingAs($user)->deleteJson("/api/admin/users/{$target->id}")
            ->assertStatus(403);
    }

    public function test_destroy_returns_404_for_nonexistent_user(): void
    {
        $admin = $this->admin();

        $this->actingAs($admin)->deleteJson('/api/admin/users/nonexistent-id')
            ->assertStatus(404);
    }

    public function test_destroy_prevents_self_deletion(): void
    {
        $admin = $this->admin();

        $this->actingAs($admin)->deleteJson("/api/admin/users/{$admin->id}")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['user']);
    }
}
