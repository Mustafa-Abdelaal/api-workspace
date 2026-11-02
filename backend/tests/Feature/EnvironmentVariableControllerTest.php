<?php

namespace Tests\Feature;

use App\Models\Environment;
use App\Models\EnvironmentVariable;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use App\Services\EnvironmentService;
use App\Services\EnvironmentVariableService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class EnvironmentVariableControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/environments/{environment}/variables
    // -------------------------------------------------------------------------

    public function test_index_returns_variables_for_owned_environment(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        EnvironmentVariable::factory()->count(3)->create(['environment_id' => $environment->id]);

        $other = User::factory()->create();
        $otherProject = Project::factory()->create(['created_by' => $other->id]);
        $otherEnv = Environment::factory()->create(['project_id' => $otherProject->id]);
        EnvironmentVariable::factory()->count(2)->create(['environment_id' => $otherEnv->id]);

        $response = $this->actingAs($user)->getJson("/api/environments/{$environment->id}/variables");

        $response->assertStatus(200)
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('data.0.environment_id', $environment->id)
            ->assertJsonStructure([
                'data' => [['id', 'environment_id', 'key', 'value', 'created_at', 'updated_at']],
            ]);
    }

    public function test_index_returns_404_for_another_users_environment(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->getJson("/api/environments/{$environment->id}/variables")
            ->assertStatus(404);
    }

    public function test_index_requires_authentication(): void
    {
        $environment = Environment::factory()->create();

        $this->getJson("/api/environments/{$environment->id}/variables")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/environments/{environment}/variables
    // -------------------------------------------------------------------------

    public function test_store_creates_variable_and_returns_201(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/environments/{$environment->id}/variables", [
            'key' => 'base_url',
            'value' => 'https://staging.example.com',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.environment_id', $environment->id)
            ->assertJsonPath('data.key', 'base_url')
            ->assertJsonPath('data.value', 'https://staging.example.com')
            ->assertJsonStructure(['data' => [
                'id', 'environment_id', 'key', 'value', 'created_at', 'updated_at',
            ]]);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.id'));
        $this->assertDatabaseHas('environment_variables', [
            'environment_id' => $environment->id,
            'key' => 'base_url',
            'value' => 'https://staging.example.com',
        ]);
    }

    public function test_store_allows_null_value(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/environments/{$environment->id}/variables", [
            'key' => 'api_key',
            'value' => null,
        ]);

        $response->assertStatus(201)->assertJsonPath('data.value', null);
    }

    public function test_store_rejects_duplicate_key_in_same_environment(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        EnvironmentVariable::factory()->create(['environment_id' => $environment->id, 'key' => 'base_url']);

        $this->actingAs($user)
            ->postJson("/api/environments/{$environment->id}/variables", [
                'key' => 'base_url',
                'value' => 'https://other.example.com',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    public function test_store_allows_same_key_in_different_environments(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $envA = Environment::factory()->create(['project_id' => $project->id]);
        $envB = Environment::factory()->create(['project_id' => $project->id]);
        EnvironmentVariable::factory()->create(['environment_id' => $envA->id, 'key' => 'base_url']);

        $this->actingAs($user)
            ->postJson("/api/environments/{$envB->id}/variables", [
                'key' => 'base_url',
                'value' => 'https://prod.example.com',
            ])
            ->assertStatus(201);
    }

    public function test_store_propagates_new_key_to_sibling_environments_with_empty_values(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $envA = Environment::factory()->create(['project_id' => $project->id]);
        $envB = Environment::factory()->create(['project_id' => $project->id]);
        $envC = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/environments/{$envA->id}/variables", [
                'key' => 'base_url',
                'value' => 'https://staging.example.com',
            ])
            ->assertStatus(201);

        $this->assertDatabaseHas('environment_variables', [
            'environment_id' => $envA->id,
            'key' => 'base_url',
            'value' => 'https://staging.example.com',
        ]);
        $this->assertDatabaseHas('environment_variables', [
            'environment_id' => $envB->id,
            'key' => 'base_url',
            'value' => null,
        ]);
        $this->assertDatabaseHas('environment_variables', [
            'environment_id' => $envC->id,
            'key' => 'base_url',
            'value' => null,
        ]);
    }

    public function test_store_does_not_duplicate_key_already_present_on_sibling_environment(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $envA = Environment::factory()->create(['project_id' => $project->id]);
        $envB = Environment::factory()->create(['project_id' => $project->id]);
        EnvironmentVariable::factory()->create([
            'environment_id' => $envB->id,
            'key' => 'base_url',
            'value' => 'https://prod.example.com',
        ]);

        $this->actingAs($user)
            ->postJson("/api/environments/{$envA->id}/variables", [
                'key' => 'base_url',
                'value' => 'https://staging.example.com',
            ])
            ->assertStatus(201);

        $this->assertDatabaseCount('environment_variables', 2);
        $this->assertDatabaseHas('environment_variables', [
            'environment_id' => $envB->id,
            'key' => 'base_url',
            'value' => 'https://prod.example.com',
        ]);
    }

    public function test_store_does_not_propagate_key_to_other_projects_environments(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $envA = Environment::factory()->create(['project_id' => $project->id]);

        $otherProject = Project::factory()->create(['created_by' => $user->id]);
        $otherEnv = Environment::factory()->create(['project_id' => $otherProject->id]);

        $this->actingAs($user)
            ->postJson("/api/environments/{$envA->id}/variables", [
                'key' => 'base_url',
                'value' => 'https://staging.example.com',
            ])
            ->assertStatus(201);

        $this->assertDatabaseMissing('environment_variables', [
            'environment_id' => $otherEnv->id,
            'key' => 'base_url',
        ]);
    }

    public function test_store_returns_404_for_another_users_environment(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/environments/{$environment->id}/variables", ['key' => 'base_url', 'value' => 'x'])
            ->assertStatus(404);
    }

    public function test_store_requires_authentication(): void
    {
        $environment = Environment::factory()->create();

        $this->postJson("/api/environments/{$environment->id}/variables", ['key' => 'k', 'value' => 'v'])
            ->assertStatus(401);
    }

    public function test_store_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($qa)
            ->postJson("/api/environments/{$environment->id}/variables", ['key' => 'hack', 'value' => 'x'])
            ->assertStatus(404);
    }

    public function test_store_requires_key(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/environments/{$environment->id}/variables", ['value' => 'x'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    // -------------------------------------------------------------------------
    // GET /api/environment-variables/{variable}
    // -------------------------------------------------------------------------

    public function test_show_returns_owned_variable(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $variable = EnvironmentVariable::factory()->create([
            'environment_id' => $environment->id,
            'key' => 'token',
        ]);

        $this->actingAs($user)
            ->getJson("/api/environment-variables/{$variable->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.id', $variable->id)
            ->assertJsonPath('data.key', 'token');
    }

    public function test_show_returns_404_for_another_users_variable(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $variable = EnvironmentVariable::factory()->create(['environment_id' => $environment->id]);

        $this->actingAs($user)
            ->getJson("/api/environment-variables/{$variable->id}")
            ->assertStatus(404);
    }

    public function test_show_requires_authentication(): void
    {
        $variable = EnvironmentVariable::factory()->create();

        $this->getJson("/api/environment-variables/{$variable->id}")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // PUT /api/environment-variables/{variable}
    // -------------------------------------------------------------------------

    public function test_update_changes_value(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $variable = EnvironmentVariable::factory()->create([
            'environment_id' => $environment->id,
            'key' => 'base_url',
            'value' => 'https://old.example.com',
        ]);

        $response = $this->actingAs($user)
            ->putJson("/api/environment-variables/{$variable->id}", ['value' => 'https://new.example.com']);

        $response->assertStatus(200)->assertJsonPath('data.value', 'https://new.example.com');
        $this->assertDatabaseHas('environment_variables', ['id' => $variable->id, 'value' => 'https://new.example.com']);
    }

    public function test_update_renames_key_on_sibling_environments(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $envA = Environment::factory()->create(['project_id' => $project->id]);
        $envB = Environment::factory()->create(['project_id' => $project->id]);
        $variable = EnvironmentVariable::factory()->create([
            'environment_id' => $envA->id,
            'key' => 'old_key',
            'value' => 'a-value',
        ]);
        $siblingVariable = EnvironmentVariable::factory()->create([
            'environment_id' => $envB->id,
            'key' => 'old_key',
            'value' => 'b-value',
        ]);

        $this->actingAs($user)
            ->putJson("/api/environment-variables/{$variable->id}", ['key' => 'new_key'])
            ->assertStatus(200);

        $this->assertDatabaseHas('environment_variables', [
            'id' => $siblingVariable->id,
            'key' => 'new_key',
            'value' => 'b-value',
        ]);
    }

    public function test_update_rename_merges_into_existing_key_on_sibling_environment(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $envA = Environment::factory()->create(['project_id' => $project->id]);
        $envB = Environment::factory()->create(['project_id' => $project->id]);
        $variable = EnvironmentVariable::factory()->create(['environment_id' => $envA->id, 'key' => 'old_key']);
        $siblingOldKey = EnvironmentVariable::factory()->create(['environment_id' => $envB->id, 'key' => 'old_key']);
        $siblingNewKey = EnvironmentVariable::factory()->create([
            'environment_id' => $envB->id,
            'key' => 'new_key',
            'value' => 'already-here',
        ]);

        $this->actingAs($user)
            ->putJson("/api/environment-variables/{$variable->id}", ['key' => 'new_key'])
            ->assertStatus(200);

        // envB already had "new_key" — its old-key row is dropped, not renamed into a duplicate.
        $this->assertDatabaseMissing('environment_variables', ['id' => $siblingOldKey->id]);
        $this->assertDatabaseHas('environment_variables', ['id' => $siblingNewKey->id, 'key' => 'new_key', 'value' => 'already-here']);
        $this->assertDatabaseCount('environment_variables', 2);
    }

    public function test_update_rejects_duplicate_key_in_same_environment(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        EnvironmentVariable::factory()->create(['environment_id' => $environment->id, 'key' => 'existing_key']);
        $variable = EnvironmentVariable::factory()->create(['environment_id' => $environment->id, 'key' => 'other_key']);

        $this->actingAs($user)
            ->putJson("/api/environment-variables/{$variable->id}", ['key' => 'existing_key'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    public function test_update_returns_404_for_another_users_variable(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $variable = EnvironmentVariable::factory()->create(['environment_id' => $environment->id]);

        $this->actingAs($user)
            ->putJson("/api/environment-variables/{$variable->id}", ['value' => 'hack'])
            ->assertStatus(404);
    }

    public function test_update_returns_404_for_frontend_role(): void
    {
        $owner = User::factory()->create();
        $frontend = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->frontend()->create(['project_id' => $project->id, 'user_id' => $frontend->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $variable = EnvironmentVariable::factory()->create(['environment_id' => $environment->id]);

        $this->actingAs($frontend)
            ->putJson("/api/environment-variables/{$variable->id}", ['value' => 'hack'])
            ->assertStatus(404);
    }

    public function test_update_requires_authentication(): void
    {
        $variable = EnvironmentVariable::factory()->create();

        $this->putJson("/api/environment-variables/{$variable->id}", ['value' => 'x'])->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/environment-variables/{variable}
    // -------------------------------------------------------------------------

    public function test_destroy_deletes_variable_and_returns_204(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $variable = EnvironmentVariable::factory()->create(['environment_id' => $environment->id]);

        $this->actingAs($user)
            ->deleteJson("/api/environment-variables/{$variable->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('environment_variables', ['id' => $variable->id]);
    }

    public function test_destroy_does_not_delete_parent_environment(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $variable = EnvironmentVariable::factory()->create(['environment_id' => $environment->id]);

        $this->actingAs($user)
            ->deleteJson("/api/environment-variables/{$variable->id}")
            ->assertStatus(204);

        $this->assertDatabaseHas('environments', ['id' => $environment->id]);
    }

    public function test_destroy_removes_key_from_sibling_environments(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $envA = Environment::factory()->create(['project_id' => $project->id]);
        $envB = Environment::factory()->create(['project_id' => $project->id]);
        $variable = EnvironmentVariable::factory()->create(['environment_id' => $envA->id, 'key' => 'shared_key']);
        $siblingVariable = EnvironmentVariable::factory()->create(['environment_id' => $envB->id, 'key' => 'shared_key']);

        $this->actingAs($user)
            ->deleteJson("/api/environment-variables/{$variable->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('environment_variables', ['id' => $siblingVariable->id]);
    }

    public function test_destroy_does_not_remove_key_from_other_projects_environments(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $envA = Environment::factory()->create(['project_id' => $project->id]);
        $variable = EnvironmentVariable::factory()->create(['environment_id' => $envA->id, 'key' => 'shared_key']);

        $otherProject = Project::factory()->create(['created_by' => $user->id]);
        $otherEnv = Environment::factory()->create(['project_id' => $otherProject->id]);
        $otherVariable = EnvironmentVariable::factory()->create(['environment_id' => $otherEnv->id, 'key' => 'shared_key']);

        $this->actingAs($user)
            ->deleteJson("/api/environment-variables/{$variable->id}")
            ->assertStatus(204);

        $this->assertDatabaseHas('environment_variables', ['id' => $otherVariable->id]);
    }

    public function test_destroy_returns_404_for_another_users_variable(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $variable = EnvironmentVariable::factory()->create(['environment_id' => $environment->id]);

        $this->actingAs($user)
            ->deleteJson("/api/environment-variables/{$variable->id}")
            ->assertStatus(404);
    }

    public function test_destroy_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $variable = EnvironmentVariable::factory()->create(['environment_id' => $environment->id]);

        $this->actingAs($qa)
            ->deleteJson("/api/environment-variables/{$variable->id}")
            ->assertStatus(404);

        $this->assertDatabaseHas('environment_variables', ['id' => $variable->id]);
    }

    public function test_destroy_requires_authentication(): void
    {
        $variable = EnvironmentVariable::factory()->create();

        $this->deleteJson("/api/environment-variables/{$variable->id}")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // Secret switch (VAR-SECRET-FLAG)
    // -------------------------------------------------------------------------

    public function test_secret_flag_defaults_to_null_and_is_stored_when_sent(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $envA = Environment::factory()->create(['project_id' => $project->id]);
        $envB = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/environments/{$envA->id}/variables", ['key' => 'keyword', 'value' => 'x'])
            ->assertStatus(201)
            ->assertJsonPath('data.is_secret', null);

        $this->actingAs($user)
            ->postJson("/api/environments/{$envA->id}/variables", ['key' => 'pin', 'value' => '1234', 'is_secret' => true])
            ->assertStatus(201)
            ->assertJsonPath('data.is_secret', true);

        $this->assertDatabaseHas('environment_variables', ['environment_id' => $envA->id, 'key' => 'pin', 'is_secret' => true]);
        $this->assertDatabaseHas('environment_variables', ['environment_id' => $envB->id, 'key' => 'pin', 'is_secret' => true, 'value' => null]);
        $this->assertDatabaseHas('environment_variables', ['environment_id' => $envB->id, 'key' => 'keyword', 'is_secret' => null]);
    }

    public function test_update_secret_flag_follows_the_key_to_sibling_environments_and_can_be_cleared(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $envA = Environment::factory()->create(['project_id' => $project->id]);
        $envB = Environment::factory()->create(['project_id' => $project->id]);
        $a = EnvironmentVariable::factory()->create(['environment_id' => $envA->id, 'key' => 'otp', 'value' => '1']);
        EnvironmentVariable::factory()->create(['environment_id' => $envB->id, 'key' => 'otp', 'value' => '2']);

        $this->actingAs($user)
            ->putJson("/api/environment-variables/{$a->id}", ['is_secret' => true])
            ->assertStatus(200)
            ->assertJsonPath('data.is_secret', true)
            ->assertJsonPath('data.value', '1');
        $this->assertDatabaseHas('environment_variables', ['environment_id' => $envB->id, 'key' => 'otp', 'is_secret' => true, 'value' => '2']);

        $this->actingAs($user)
            ->putJson("/api/environment-variables/{$a->id}", ['is_secret' => null])
            ->assertStatus(200)
            ->assertJsonPath('data.is_secret', null);
        $this->assertDatabaseHas('environment_variables', ['environment_id' => $envB->id, 'key' => 'otp', 'is_secret' => null]);
    }

    public function test_a_new_environment_inherits_the_secret_flag_of_existing_keys(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $envA = Environment::factory()->create(['project_id' => $project->id]);
        EnvironmentVariable::factory()->create(['environment_id' => $envA->id, 'key' => 'otp', 'is_secret' => true]);
        EnvironmentVariable::factory()->create(['environment_id' => $envA->id, 'key' => 'authorId', 'is_secret' => false]);

        $response = $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/environments", ['name' => 'QA'])
            ->assertStatus(201);

        $newId = $response->json('data.id');
        $this->assertDatabaseHas('environment_variables', ['environment_id' => $newId, 'key' => 'otp', 'is_secret' => true]);
        $this->assertDatabaseHas('environment_variables', ['environment_id' => $newId, 'key' => 'authorId', 'is_secret' => false]);
    }

    public function test_a_new_local_environment_is_seeded_with_secret_or_unswitched_never_not_secret(): void
    {
        $owner = User::factory()->create();
        $member = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->create(['project_id' => $project->id, 'user_id' => $member->id]);
        $envA = Environment::factory()->create(['project_id' => $project->id]);
        $envB = Environment::factory()->create(['project_id' => $project->id]);
        // Every shared copy of `api_token` was switched to "not secret" by another editor.
        EnvironmentVariable::factory()->create(['environment_id' => $envA->id, 'key' => 'api_token', 'is_secret' => false]);
        EnvironmentVariable::factory()->create(['environment_id' => $envB->id, 'key' => 'api_token', 'is_secret' => false]);
        EnvironmentVariable::factory()->create(['environment_id' => $envA->id, 'key' => 'pin', 'is_secret' => true]);
        EnvironmentVariable::factory()->create(['environment_id' => $envB->id, 'key' => 'pin', 'is_secret' => false]);

        $local = app(EnvironmentService::class)->findOrCreateLocalForImport($project, $member);

        $this->assertSame($member->id, $local->owner_id);
        $this->assertDatabaseHas('environment_variables', ['environment_id' => $local->id, 'key' => 'api_token', 'is_secret' => null]);
        $this->assertDatabaseHas('environment_variables', ['environment_id' => $local->id, 'key' => 'pin', 'is_secret' => true]);
    }

    public function test_secret_flag_must_be_a_boolean(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/environments/{$environment->id}/variables", ['key' => 'pin', 'is_secret' => 'maybe'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['is_secret']);
    }

    public function test_switching_a_shared_variable_off_never_changes_a_members_private_local_row(): void
    {
        $owner = User::factory()->create();
        $member = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->create(['project_id' => $project->id, 'user_id' => $member->id]);
        $shared = Environment::factory()->create(['project_id' => $project->id]);
        $local = Environment::factory()->create(['project_id' => $project->id, 'owner_id' => $member->id]);
        $sharedRow = EnvironmentVariable::factory()->create(['environment_id' => $shared->id, 'key' => 'api_key', 'is_secret' => true]);
        $localSecret = EnvironmentVariable::factory()->create(['environment_id' => $local->id, 'key' => 'api_key', 'value' => 'private', 'is_secret' => true]);
        $localUnswitched = EnvironmentVariable::factory()->create(['environment_id' => $local->id, 'key' => 'token', 'value' => 'private-2', 'is_secret' => null]);
        $sharedToken = EnvironmentVariable::factory()->create(['environment_id' => $shared->id, 'key' => 'token', 'is_secret' => true]);

        $this->actingAs($owner)->putJson("/api/environment-variables/{$sharedRow->id}", ['is_secret' => false])->assertStatus(200);
        $this->actingAs($owner)->putJson("/api/environment-variables/{$sharedToken->id}", ['is_secret' => false])->assertStatus(200);

        // The members' own rows keep their Secret and their unswitched state; their values are untouched.
        $this->assertDatabaseHas('environment_variables', ['id' => $localSecret->id, 'is_secret' => true, 'value' => 'private']);
        $this->assertDatabaseHas('environment_variables', ['id' => $localUnswitched->id, 'is_secret' => null, 'value' => 'private-2']);

        // Switching ON does reach the private row: it can only hide more.
        $this->actingAs($owner)->putJson("/api/environment-variables/{$sharedToken->id}", ['is_secret' => true])->assertStatus(200);
        $this->assertDatabaseHas('environment_variables', ['id' => $localUnswitched->id, 'is_secret' => true]);
    }

    public function test_a_new_key_reaches_a_local_environment_only_as_secret_or_unswitched(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $shared = Environment::factory()->create(['project_id' => $project->id]);
        $local = Environment::factory()->create(['project_id' => $project->id, 'owner_id' => $owner->id]);

        $this->actingAs($owner)
            ->postJson("/api/environments/{$shared->id}/variables", ['key' => 'sandbox_key', 'value' => 'x', 'is_secret' => false])
            ->assertStatus(201);
        $this->assertDatabaseHas('environment_variables', ['environment_id' => $local->id, 'key' => 'sandbox_key', 'is_secret' => null]);

        $this->actingAs($owner)
            ->postJson("/api/environments/{$shared->id}/variables", ['key' => 'pin', 'value' => 'x', 'is_secret' => true])
            ->assertStatus(201);
        $this->assertDatabaseHas('environment_variables', ['environment_id' => $local->id, 'key' => 'pin', 'is_secret' => true]);
    }

    public function test_a_local_environments_switch_does_not_mirror_to_shared_environments(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $shared = Environment::factory()->create(['project_id' => $project->id]);
        $local = Environment::factory()->create(['project_id' => $project->id, 'owner_id' => $owner->id]);
        $sharedRow = EnvironmentVariable::factory()->create(['environment_id' => $shared->id, 'key' => 'otp', 'is_secret' => null]);
        $localRow = EnvironmentVariable::factory()->create(['environment_id' => $local->id, 'key' => 'otp']);

        $this->actingAs($owner)
            ->putJson("/api/environment-variables/{$localRow->id}", ['is_secret' => true])
            ->assertStatus(200)
            ->assertJsonPath('data.is_secret', true);

        $this->assertDatabaseHas('environment_variables', ['id' => $sharedRow->id, 'is_secret' => null]);
    }

    public function test_the_secret_switch_does_not_reach_another_projects_environments(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $otherProject = $this->createOwnedProject($user);
        $env = Environment::factory()->create(['project_id' => $project->id]);
        $otherEnv = Environment::factory()->create(['project_id' => $otherProject->id]);
        $row = EnvironmentVariable::factory()->create(['environment_id' => $env->id, 'key' => 'otp']);
        $otherRow = EnvironmentVariable::factory()->create(['environment_id' => $otherEnv->id, 'key' => 'otp', 'is_secret' => null]);

        $this->actingAs($user)->putJson("/api/environment-variables/{$row->id}", ['is_secret' => true])->assertStatus(200);

        $this->assertDatabaseHas('environment_variables', ['id' => $otherRow->id, 'is_secret' => null]);
    }

    public function test_a_read_only_member_cannot_switch_a_variable(): void
    {
        $owner = User::factory()->create();
        $frontend = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->frontend()->create(['project_id' => $project->id, 'user_id' => $frontend->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $variable = EnvironmentVariable::factory()->create(['environment_id' => $environment->id, 'is_secret' => null]);

        $this->actingAs($frontend)
            ->putJson("/api/environment-variables/{$variable->id}", ['is_secret' => false])
            ->assertStatus(404);
        $this->assertDatabaseHas('environment_variables', ['id' => $variable->id, 'is_secret' => null]);
    }

    public function test_import_paths_copy_the_keys_secret_switch_to_the_rows_they_create(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $envA = Environment::factory()->create(['project_id' => $project->id]);
        $envB = Environment::factory()->create(['project_id' => $project->id]);
        $local = Environment::factory()->create(['project_id' => $project->id, 'owner_id' => $owner->id]);
        EnvironmentVariable::factory()->create(['environment_id' => $envA->id, 'key' => 'pin', 'is_secret' => true]);
        EnvironmentVariable::factory()->create(['environment_id' => $envA->id, 'key' => 'sandbox_key', 'is_secret' => false]);

        $service = app(EnvironmentVariableService::class);
        $service->createInEveryEnvironmentForImport($project, 'pin', null);
        $service->createInEveryEnvironmentForImport($project, 'sandbox_key', null);

        $this->assertDatabaseHas('environment_variables', ['environment_id' => $envB->id, 'key' => 'pin', 'is_secret' => true]);
        $this->assertDatabaseHas('environment_variables', ['environment_id' => $local->id, 'key' => 'pin', 'is_secret' => true]);
        $this->assertDatabaseHas('environment_variables', ['environment_id' => $envB->id, 'key' => 'sandbox_key', 'is_secret' => false]);
        // A private local environment never receives "not secret".
        $this->assertDatabaseHas('environment_variables', ['environment_id' => $local->id, 'key' => 'sandbox_key', 'is_secret' => null]);

        $service->fillIfEmptyForImport($local, 'host_pin', 'x');
        $this->assertDatabaseHas('environment_variables', ['environment_id' => $local->id, 'key' => 'host_pin', 'is_secret' => null]);
    }

    public function test_a_rename_that_collides_with_a_sibling_row_keeps_the_secret_switch(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $envA = Environment::factory()->create(['project_id' => $project->id]);
        $envB = Environment::factory()->create(['project_id' => $project->id]);
        $a = EnvironmentVariable::factory()->create(['environment_id' => $envA->id, 'key' => 'old_pin', 'is_secret' => true]);
        EnvironmentVariable::factory()->create(['environment_id' => $envB->id, 'key' => 'old_pin', 'is_secret' => true]);
        $bNew = EnvironmentVariable::factory()->create(['environment_id' => $envB->id, 'key' => 'new_pin', 'is_secret' => null]);

        $this->actingAs($user)->putJson("/api/environment-variables/{$a->id}", ['key' => 'new_pin'])->assertStatus(200);
        $this->assertDatabaseHas('environment_variables', ['id' => $bNew->id, 'is_secret' => true]);
        $this->assertDatabaseMissing('environment_variables', ['environment_id' => $envB->id, 'key' => 'old_pin']);
    }
}
