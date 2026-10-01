<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProjectIntegrationControllerTest extends TestCase
{
    use RefreshDatabase;

    private function addMember(Project $project, string $state = 'backend'): User
    {
        $user = User::factory()->create();
        ProjectMember::factory()->{$state}()->create([
            'project_id' => $project->id,
            'user_id' => $user->id,
        ]);

        return $user;
    }

    // -------------------------------------------------------------------------
    // GET /api/projects/{project}/integrations
    // -------------------------------------------------------------------------

    public function test_index_lists_integrations_for_any_member_without_tokens(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectIntegration::factory()->create(['project_id' => $project->id, 'key' => 'pms', 'created_by' => $owner->id]);
        ProjectIntegration::factory()->create(['key' => 'other-project']);
        $viewer = $this->addMember($project, 'qa');

        $response = $this->actingAs($viewer)->getJson("/api/projects/{$project->id}/integrations");

        $response->assertStatus(200)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.key', 'pms')
            ->assertJsonPath('data.0.token_last_four', 'test')
            ->assertJsonMissingPath('data.0.token')
            ->assertJsonMissingPath('data.0.token_hash');
    }

    public function test_index_shows_every_member_the_last_push(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectIntegration::factory()->create([
            'project_id' => $project->id,
            'key' => 'pms',
            'created_by' => $owner->id,
            'last_synced_at' => '2026-09-30 12:00:00',
            'last_status' => 'applied',
            'last_summary' => ['added' => 3, 'changed' => 1, 'removed' => 0, 'unchanged' => 116],
            'last_source' => ['sha' => 'abc123', 'generator' => 'dedoc/scramble'],
        ]);
        $viewer = $this->addMember($project, 'qa');

        $this->actingAs($viewer)->getJson("/api/projects/{$project->id}/integrations")
            ->assertStatus(200)
            ->assertJsonPath('data.0.last_status', 'applied')
            ->assertJsonPath('data.0.last_summary', ['added' => 3, 'changed' => 1, 'removed' => 0, 'unchanged' => 116])
            ->assertJsonPath('data.0.last_source', ['sha' => 'abc123', 'generator' => 'dedoc/scramble'])
            ->assertJsonPath('data.0.last_error', null);
    }

    public function test_index_shows_a_failed_push_and_returns_an_empty_source_as_null(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectIntegration::factory()->create([
            'project_id' => $project->id,
            'key' => 'pms',
            'created_by' => $owner->id,
            'last_synced_at' => '2026-09-30 12:00:00',
            'last_status' => 'failed',
            'last_source' => [],
            'last_error' => 'QueryException: Data too long',
        ]);

        $this->actingAs($owner)->getJson("/api/projects/{$project->id}/integrations")
            ->assertStatus(200)
            ->assertJsonPath('data.0.last_status', 'failed')
            ->assertJsonPath('data.0.last_summary', null)
            ->assertJsonPath('data.0.last_source', null)
            ->assertJsonPath('data.0.last_error', 'QueryException: Data too long');
    }

    public function test_index_returns_404_for_non_member(): void
    {
        $project = $this->createOwnedProject(User::factory()->create());

        $this->actingAs(User::factory()->create())
            ->getJson("/api/projects/{$project->id}/integrations")
            ->assertStatus(404);
    }

    public function test_index_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->getJson("/api/projects/{$project->id}/integrations")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/projects/{project}/integrations
    // -------------------------------------------------------------------------

    public function test_store_creates_integration_and_returns_the_token_once(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        $response = $this->actingAs($owner)->postJson("/api/projects/{$project->id}/integrations", ['key' => 'pms-landlord']);

        $response->assertStatus(201)
            ->assertJsonPath('data.project_id', $project->id)
            ->assertJsonPath('data.key', 'pms-landlord')
            ->assertJsonPath('data.last_synced_at', null)
            ->assertJsonPath('data.last_status', null)
            ->assertJsonPath('data.last_summary', null)
            ->assertJsonPath('data.last_source', null)
            ->assertJsonPath('data.last_error', null);

        $token = $response->json('data.token');
        $this->assertMatchesRegularExpression('/^pbi_[A-Za-z0-9]{40}$/', $token);
        $this->assertSame(substr($token, -4), $response->json('data.token_last_four'));
        $this->assertDatabaseHas('project_integrations', [
            'id' => $response->json('data.id'),
            'project_id' => $project->id,
            'key' => 'pms-landlord',
            'token_hash' => hash('sha256', $token),
            'created_by' => $owner->id,
        ]);

        $this->actingAs($owner)->getJson("/api/projects/{$project->id}/integrations")
            ->assertJsonMissingPath('data.0.token');
    }

    public function test_store_returns_404_for_a_member_who_is_not_the_owner(): void
    {
        $project = $this->createOwnedProject(User::factory()->create());
        $editor = $this->addMember($project, 'backend');

        $this->actingAs($editor)
            ->postJson("/api/projects/{$project->id}/integrations", ['key' => 'pms'])
            ->assertStatus(404);

        $this->assertDatabaseCount('project_integrations', 0);
    }

    public function test_store_returns_404_for_non_member(): void
    {
        $project = $this->createOwnedProject(User::factory()->create());

        $this->actingAs(User::factory()->create())
            ->postJson("/api/projects/{$project->id}/integrations", ['key' => 'pms'])
            ->assertStatus(404);
    }

    public function test_store_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->postJson("/api/projects/{$project->id}/integrations", ['key' => 'pms'])->assertStatus(401);
    }

    public function test_store_validates_the_key_format(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        foreach ([null, '', 'p', 'PMS', '-pms', 'pms_landlord', 'pms landlord', str_repeat('a', 64)] as $key) {
            $this->actingAs($owner)
                ->postJson("/api/projects/{$project->id}/integrations", ['key' => $key])
                ->assertStatus(422)
                ->assertJsonValidationErrors('key');
        }

        $this->assertDatabaseCount('project_integrations', 0);
    }

    public function test_store_rejects_a_key_already_used_by_another_project(): void
    {
        ProjectIntegration::factory()->create(['key' => 'pms']);
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        $this->actingAs($owner)
            ->postJson("/api/projects/{$project->id}/integrations", ['key' => 'pms'])
            ->assertStatus(422)
            ->assertJsonPath('errors.key.0', 'This key is already in use.');
    }

    public function test_store_rejects_a_second_integration_in_the_same_project(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectIntegration::factory()->create(['project_id' => $project->id, 'key' => 'rx', 'created_by' => $owner->id]);

        $this->actingAs($owner)
            ->postJson("/api/projects/{$project->id}/integrations", ['key' => 'rx-landlord'])
            ->assertStatus(422)
            ->assertJsonPath('errors.project.0', 'This project already has an integration.');

        $this->assertDatabaseCount('project_integrations', 1);
    }

    public function test_the_database_allows_only_one_integration_per_project(): void
    {
        $integration = ProjectIntegration::factory()->create();

        $this->expectException(UniqueConstraintViolationException::class);
        ProjectIntegration::factory()->create(['project_id' => $integration->project_id]);
    }

    // -------------------------------------------------------------------------
    // POST /api/integrations/{integration}/rotate-token
    // -------------------------------------------------------------------------

    public function test_rotate_token_replaces_the_hash_and_returns_the_new_token_once(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $integration = ProjectIntegration::factory()->create(['project_id' => $project->id, 'created_by' => $owner->id]);
        $oldHash = $integration->token_hash;

        $response = $this->actingAs($owner)->postJson("/api/integrations/{$integration->id}/rotate-token");

        $response->assertStatus(200)->assertJsonPath('data.id', $integration->id);
        $token = $response->json('data.token');
        $this->assertMatchesRegularExpression('/^pbi_[A-Za-z0-9]{40}$/', $token);
        $this->assertSame(substr($token, -4), $response->json('data.token_last_four'));

        $integration->refresh();
        $this->assertNotSame($oldHash, $integration->token_hash);
        $this->assertSame(hash('sha256', $token), $integration->token_hash);
    }

    public function test_rotate_token_returns_404_for_a_member_who_is_not_the_owner(): void
    {
        $project = $this->createOwnedProject(User::factory()->create());
        $integration = ProjectIntegration::factory()->create(['project_id' => $project->id]);
        $oldHash = $integration->token_hash;
        $editor = $this->addMember($project, 'backend');

        $this->actingAs($editor)
            ->postJson("/api/integrations/{$integration->id}/rotate-token")
            ->assertStatus(404);

        $this->assertSame($oldHash, $integration->fresh()->token_hash);
    }

    public function test_rotate_token_returns_404_for_another_projects_owner(): void
    {
        $integration = ProjectIntegration::factory()->create([
            'project_id' => $this->createOwnedProject(User::factory()->create())->id,
        ]);
        $otherOwner = User::factory()->create();
        $this->createOwnedProject($otherOwner);

        $this->actingAs($otherOwner)
            ->postJson("/api/integrations/{$integration->id}/rotate-token")
            ->assertStatus(404);
    }

    public function test_rotate_token_requires_authentication(): void
    {
        $integration = ProjectIntegration::factory()->create();

        $this->postJson("/api/integrations/{$integration->id}/rotate-token")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/integrations/{integration}
    // -------------------------------------------------------------------------

    public function test_destroy_deletes_the_integration(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $integration = ProjectIntegration::factory()->create(['project_id' => $project->id, 'created_by' => $owner->id]);

        $this->actingAs($owner)
            ->deleteJson("/api/integrations/{$integration->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('project_integrations', ['id' => $integration->id]);
    }

    public function test_destroy_returns_404_for_a_member_who_is_not_the_owner(): void
    {
        $project = $this->createOwnedProject(User::factory()->create());
        $integration = ProjectIntegration::factory()->create(['project_id' => $project->id]);
        $editor = $this->addMember($project, 'backend');

        $this->actingAs($editor)
            ->deleteJson("/api/integrations/{$integration->id}")
            ->assertStatus(404);

        $this->assertDatabaseHas('project_integrations', ['id' => $integration->id]);
    }

    public function test_destroy_returns_404_for_non_member(): void
    {
        $integration = ProjectIntegration::factory()->create([
            'project_id' => $this->createOwnedProject(User::factory()->create())->id,
        ]);

        $this->actingAs(User::factory()->create())
            ->deleteJson("/api/integrations/{$integration->id}")
            ->assertStatus(404);
    }

    public function test_destroy_requires_authentication(): void
    {
        $integration = ProjectIntegration::factory()->create();

        $this->deleteJson("/api/integrations/{$integration->id}")->assertStatus(401);
    }

    public function test_deleting_the_project_deletes_its_integrations(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $integration = ProjectIntegration::factory()->create(['project_id' => $project->id, 'created_by' => $owner->id]);

        $this->actingAs($owner)->deleteJson("/api/projects/{$project->id}")->assertStatus(204);

        $this->assertDatabaseMissing('project_integrations', ['id' => $integration->id]);
    }
}
