<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProjectMemberControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/projects/{project}/members
    // -------------------------------------------------------------------------

    public function test_index_returns_members_for_owned_project(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        $member = User::factory()->create();
        ProjectMember::factory()->backend()->create([
            'project_id' => $project->id,
            'user_id' => $member->id,
        ]);

        $response = $this->actingAs($owner)->getJson("/api/projects/{$project->id}/members");

        $response->assertStatus(200)
            ->assertJsonCount(2, 'data')
            ->assertJsonStructure([
                'data' => [['id', 'project_id', 'user_id', 'user', 'role', 'created_at', 'updated_at']],
            ]);
    }

    public function test_index_returns_404_for_non_member(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        $outsider = User::factory()->create();

        $this->actingAs($outsider)
            ->getJson("/api/projects/{$project->id}/members")
            ->assertStatus(404);
    }

    public function test_index_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->getJson("/api/projects/{$project->id}/members")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/projects/{project}/members
    // -------------------------------------------------------------------------

    public function test_store_adds_member_and_returns_201(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $newMember = User::factory()->create();

        $response = $this->actingAs($owner)->postJson("/api/projects/{$project->id}/members", [
            'user_id' => $newMember->id,
            'role' => 'backend',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.project_id', $project->id)
            ->assertJsonPath('data.user_id', $newMember->id)
            ->assertJsonPath('data.role', 'backend')
            ->assertJsonPath('data.user.id', $newMember->id)
            ->assertJsonPath('data.user.name', $newMember->name)
            ->assertJsonPath('data.user.email', $newMember->email)
            ->assertJsonStructure(['data' => ['id', 'project_id', 'user_id', 'user', 'role', 'created_at', 'updated_at']]);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.id'));
        $this->assertDatabaseHas('project_members', [
            'project_id' => $project->id,
            'user_id' => $newMember->id,
            'role' => 'backend',
        ]);
    }

    public function test_store_accepts_all_assignable_roles(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        foreach (['backend', 'frontend', 'qa'] as $role) {
            $newMember = User::factory()->create();

            $this->actingAs($owner)
                ->postJson("/api/projects/{$project->id}/members", [
                    'user_id' => $newMember->id,
                    'role' => $role,
                ])
                ->assertStatus(201)
                ->assertJsonPath('data.role', $role);
        }
    }

    public function test_store_rejects_owner_role_assignment(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $newMember = User::factory()->create();

        $this->actingAs($owner)
            ->postJson("/api/projects/{$project->id}/members", [
                'user_id' => $newMember->id,
                'role' => 'owner',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['role']);
    }

    public function test_store_rejects_duplicate_membership(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $member = User::factory()->create();
        ProjectMember::factory()->backend()->create([
            'project_id' => $project->id,
            'user_id' => $member->id,
        ]);

        $this->actingAs($owner)
            ->postJson("/api/projects/{$project->id}/members", [
                'user_id' => $member->id,
                'role' => 'frontend',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['user_id']);
    }

    public function test_store_returns_404_for_non_owner_member(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        $backendMember = User::factory()->create();
        ProjectMember::factory()->backend()->create([
            'project_id' => $project->id,
            'user_id' => $backendMember->id,
        ]);

        $newUser = User::factory()->create();

        $this->actingAs($backendMember)
            ->postJson("/api/projects/{$project->id}/members", [
                'user_id' => $newUser->id,
                'role' => 'frontend',
            ])
            ->assertStatus(404);
    }

    public function test_store_returns_404_for_another_users_project(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        $outsider = User::factory()->create();
        $target = User::factory()->create();

        $this->actingAs($outsider)
            ->postJson("/api/projects/{$project->id}/members", [
                'user_id' => $target->id,
                'role' => 'backend',
            ])
            ->assertStatus(404);
    }

    public function test_store_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->postJson("/api/projects/{$project->id}/members", [])->assertStatus(401);
    }

    public function test_store_rejects_missing_fields(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        $this->actingAs($owner)
            ->postJson("/api/projects/{$project->id}/members", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['user_id', 'role']);
    }

    public function test_store_rejects_non_existent_user(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        $this->actingAs($owner)
            ->postJson("/api/projects/{$project->id}/members", [
                'user_id' => '01JNONEXISTENTULID0000000',
                'role' => 'backend',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['user_id']);
    }

    public function test_store_provisions_pending_user_by_name_and_email(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        $response = $this->actingAs($owner)->postJson("/api/projects/{$project->id}/members", [
            'name' => 'Jordan Q',
            'email' => 'jordan.q@example.test',
            'role' => 'qa',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.role', 'qa')
            ->assertJsonPath('data.user.name', 'Jordan Q')
            ->assertJsonPath('data.user.email', 'jordan.q@example.test')
            ->assertJsonPath('data.user.must_change_password', true)
            ->assertJsonPath('data.temp_password', fn ($value) => is_string($value) && strlen($value) === 16);

        $this->assertDatabaseHas('users', [
            'name' => 'Jordan Q',
            'email' => 'jordan.q@example.test',
            'must_change_password' => true,
        ]);

        $createdUser = User::where('email', 'jordan.q@example.test')->firstOrFail();
        $this->assertNotNull($createdUser->temp_password_encrypted);
        $this->assertDatabaseHas('project_members', [
            'project_id' => $project->id,
            'user_id' => $createdUser->id,
            'role' => 'qa',
        ]);
    }

    public function test_store_rejects_email_already_belonging_to_a_user(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $existing = User::factory()->create();

        $this->actingAs($owner)
            ->postJson("/api/projects/{$project->id}/members", [
                'name' => 'Someone',
                'email' => $existing->email,
                'role' => 'qa',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['email']);
    }

    public function test_temp_password_is_hidden_from_non_owner_members(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        $this->actingAs($owner)->postJson("/api/projects/{$project->id}/members", [
            'name' => 'Jordan Q',
            'email' => 'jordan.q2@example.test',
            'role' => 'qa',
        ]);

        $backendMember = User::factory()->create();
        ProjectMember::factory()->backend()->create([
            'project_id' => $project->id,
            'user_id' => $backendMember->id,
        ]);

        $response = $this->actingAs($backendMember)->getJson("/api/projects/{$project->id}/members");

        $response->assertStatus(200);
        foreach ($response->json('data') as $member) {
            $this->assertArrayNotHasKey('temp_password', $member);
        }
    }

    public function test_destroy_removes_pending_user_account_when_still_unactivated(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        $this->actingAs($owner)->postJson("/api/projects/{$project->id}/members", [
            'name' => 'Jordan Q',
            'email' => 'jordan.q3@example.test',
            'role' => 'qa',
        ]);

        $pendingUser = User::where('email', 'jordan.q3@example.test')->firstOrFail();
        $projectMember = ProjectMember::where('user_id', $pendingUser->id)->firstOrFail();

        $this->actingAs($owner)
            ->deleteJson("/api/members/{$projectMember->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('project_members', ['id' => $projectMember->id]);
        $this->assertDatabaseMissing('users', ['id' => $pendingUser->id]);
    }

    public function test_destroy_keeps_activated_user_account(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $member = User::factory()->create();
        $projectMember = ProjectMember::factory()->qa()->create([
            'project_id' => $project->id,
            'user_id' => $member->id,
        ]);

        $this->actingAs($owner)
            ->deleteJson("/api/members/{$projectMember->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('project_members', ['id' => $projectMember->id]);
        $this->assertDatabaseHas('users', ['id' => $member->id]);
    }

    // -------------------------------------------------------------------------
    // PUT /api/members/{member}
    // -------------------------------------------------------------------------

    public function test_update_changes_member_role(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $member = User::factory()->create();
        $projectMember = ProjectMember::factory()->backend()->create([
            'project_id' => $project->id,
            'user_id' => $member->id,
        ]);

        $response = $this->actingAs($owner)->putJson("/api/members/{$projectMember->id}", [
            'role' => 'frontend',
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.role', 'frontend');

        $this->assertDatabaseHas('project_members', [
            'id' => $projectMember->id,
            'role' => 'frontend',
        ]);
    }

    public function test_update_rejects_owner_role_assignment(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $member = User::factory()->create();
        $projectMember = ProjectMember::factory()->backend()->create([
            'project_id' => $project->id,
            'user_id' => $member->id,
        ]);

        $this->actingAs($owner)
            ->putJson("/api/members/{$projectMember->id}", ['role' => 'owner'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['role']);
    }

    public function test_update_returns_404_for_non_owner(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $member = User::factory()->create();
        $projectMember = ProjectMember::factory()->backend()->create([
            'project_id' => $project->id,
            'user_id' => $member->id,
        ]);

        $this->actingAs($member)
            ->putJson("/api/members/{$projectMember->id}", ['role' => 'frontend'])
            ->assertStatus(404);
    }

    public function test_update_returns_404_for_cross_project(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        $otherOwner = User::factory()->create();
        $otherProject = $this->createOwnedProject($otherOwner);
        $otherMember = User::factory()->create();
        $otherProjectMember = ProjectMember::factory()->backend()->create([
            'project_id' => $otherProject->id,
            'user_id' => $otherMember->id,
        ]);

        $this->actingAs($owner)
            ->putJson("/api/members/{$otherProjectMember->id}", ['role' => 'qa'])
            ->assertStatus(404);
    }

    public function test_update_requires_authentication(): void
    {
        $projectMember = ProjectMember::factory()->backend()->create();

        $this->putJson("/api/members/{$projectMember->id}", ['role' => 'frontend'])->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/members/{member}
    // -------------------------------------------------------------------------

    public function test_destroy_removes_member(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $member = User::factory()->create();
        $projectMember = ProjectMember::factory()->backend()->create([
            'project_id' => $project->id,
            'user_id' => $member->id,
        ]);

        $this->actingAs($owner)
            ->deleteJson("/api/members/{$projectMember->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('project_members', ['id' => $projectMember->id]);
    }

    public function test_destroy_prevents_removing_owner(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        $ownerMembership = ProjectMember::where('project_id', $project->id)
            ->where('user_id', $owner->id)
            ->first();

        $this->actingAs($owner)
            ->deleteJson("/api/members/{$ownerMembership->id}")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['member']);
    }

    public function test_destroy_returns_404_for_non_owner(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $member = User::factory()->create();
        $projectMember = ProjectMember::factory()->backend()->create([
            'project_id' => $project->id,
            'user_id' => $member->id,
        ]);

        $this->actingAs($member)
            ->deleteJson("/api/members/{$projectMember->id}")
            ->assertStatus(404);

        $this->assertDatabaseHas('project_members', ['id' => $projectMember->id]);
    }

    public function test_destroy_returns_404_for_cross_project(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        $otherOwner = User::factory()->create();
        $otherProject = $this->createOwnedProject($otherOwner);
        $otherMember = User::factory()->create();
        $otherProjectMember = ProjectMember::factory()->backend()->create([
            'project_id' => $otherProject->id,
            'user_id' => $otherMember->id,
        ]);

        $this->actingAs($owner)
            ->deleteJson("/api/members/{$otherProjectMember->id}")
            ->assertStatus(404);
    }

    public function test_destroy_requires_authentication(): void
    {
        $projectMember = ProjectMember::factory()->backend()->create();

        $this->deleteJson("/api/members/{$projectMember->id}")->assertStatus(401);
    }

    public function test_member_cascade_deleted_with_project(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        $this->assertDatabaseHas('project_members', ['project_id' => $project->id]);

        $project->delete();

        $this->assertDatabaseMissing('project_members', ['project_id' => $project->id]);
    }
}
