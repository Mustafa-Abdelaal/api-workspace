<?php

namespace Tests\Feature;

use App\Models\Environment;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use App\Models\VariableOverride;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class VariableOverrideControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/projects/{project}/variable-overrides
    // -------------------------------------------------------------------------

    public function test_index_returns_only_the_requesting_users_overrides_for_the_project(): void
    {
        $user = User::factory()->create();
        $teammate = User::factory()->create();
        $project = $this->createOwnedProject($user);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $teammate->id]);

        VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $user->id, 'key' => 'username']);
        VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $user->id, 'key' => 'password']);
        VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $teammate->id, 'key' => 'username']);
        VariableOverride::factory()->create(['project_id' => $this->createOwnedProject($user)->id, 'user_id' => $user->id]);

        $response = $this->actingAs($user)->getJson("/api/projects/{$project->id}/variable-overrides");

        $response->assertStatus(200)
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.key', 'password')
            ->assertJsonPath('data.0.project_id', $project->id)
            ->assertJsonStructure([
                'data' => [['id', 'project_id', 'environment_id', 'key', 'value', 'created_at', 'updated_at']],
            ]);
    }

    public function test_index_returns_404_for_a_project_the_user_is_not_a_member_of(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject(User::factory()->create());

        $this->actingAs($user)
            ->getJson("/api/projects/{$project->id}/variable-overrides")
            ->assertStatus(404);
    }

    public function test_index_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->getJson("/api/projects/{$project->id}/variable-overrides")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/projects/{project}/variable-overrides
    // -------------------------------------------------------------------------

    public function test_store_creates_override_and_returns_201(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/variable-overrides", [
            'key' => 'username',
            'value' => 'me@example.com',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.project_id', $project->id)
            ->assertJsonPath('data.environment_id', null)
            ->assertJsonPath('data.key', 'username')
            ->assertJsonPath('data.value', 'me@example.com');

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.id'));
        $this->assertDatabaseHas('variable_overrides', [
            'project_id' => $project->id,
            'user_id' => $user->id,
            'environment_id' => null,
            'key' => 'username',
            'value' => 'me@example.com',
        ]);
    }

    public function test_store_creates_an_override_for_one_environment(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/variable-overrides", [
                'key' => 'password',
                'value' => 'staging-secret',
                'environment_id' => $environment->id,
            ])
            ->assertStatus(201)
            ->assertJsonPath('data.environment_id', $environment->id)
            ->assertJsonPath('data.key', 'password');

        $this->assertDatabaseHas('variable_overrides', [
            'project_id' => $project->id,
            'user_id' => $user->id,
            'environment_id' => $environment->id,
            'key' => 'password',
            'value' => 'staging-secret',
        ]);
    }

    public function test_store_allows_the_same_key_once_for_all_environments_and_once_per_environment(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $staging = Environment::factory()->create(['project_id' => $project->id, 'name' => 'Staging']);
        $production = Environment::factory()->create(['project_id' => $project->id, 'name' => 'Production']);
        VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $user->id, 'key' => 'username']);

        foreach ([$staging, $production] as $environment) {
            $this->actingAs($user)
                ->postJson("/api/projects/{$project->id}/variable-overrides", [
                    'key' => 'username',
                    'value' => "me@{$environment->name}",
                    'environment_id' => $environment->id,
                ])
                ->assertStatus(201);
        }

        $this->assertDatabaseCount('variable_overrides', 3);
    }

    public function test_store_returns_422_for_duplicate_key_in_the_same_environment(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        VariableOverride::factory()->create([
            'project_id' => $project->id,
            'user_id' => $user->id,
            'environment_id' => $environment->id,
            'key' => 'username',
        ]);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/variable-overrides", [
                'key' => 'username',
                'value' => 'x',
                'environment_id' => $environment->id,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    public function test_store_returns_404_for_an_environment_of_another_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $foreignEnvironment = Environment::factory()->create(['project_id' => $this->createOwnedProject($user)->id]);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/variable-overrides", [
                'key' => 'username',
                'value' => 'x',
                'environment_id' => $foreignEnvironment->id,
            ])
            ->assertStatus(404);

        $this->assertDatabaseCount('variable_overrides', 0);
    }

    public function test_store_returns_422_when_environment_id_is_not_a_ulid(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/variable-overrides", [
                'key' => 'username',
                'environment_id' => 'not-an-id',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['environment_id']);
    }

    public function test_the_database_keeps_one_all_environments_override_per_key(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $user->id, 'key' => 'token']);

        // Not only the service's validation: concurrent write-backs that both pass it still collide here.
        $this->expectException(UniqueConstraintViolationException::class);
        VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $user->id, 'key' => 'token']);
    }

    public function test_deleting_an_environment_deletes_its_overrides_only(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $scoped = VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $user->id, 'environment_id' => $environment->id]);
        $everywhere = VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $user->id]);

        $environment->delete();

        $this->assertDatabaseMissing('variable_overrides', ['id' => $scoped->id]);
        $this->assertDatabaseHas('variable_overrides', ['id' => $everywhere->id]);
    }

    public function test_store_is_allowed_for_read_only_members(): void
    {
        $qa = User::factory()->create();
        $project = $this->createOwnedProject(User::factory()->create());
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);

        $this->actingAs($qa)
            ->postJson("/api/projects/{$project->id}/variable-overrides", ['key' => 'username', 'value' => 'qa@example.com'])
            ->assertStatus(201);
    }

    public function test_store_allows_same_key_for_different_members(): void
    {
        $user = User::factory()->create();
        $teammate = User::factory()->create();
        $project = $this->createOwnedProject($user);
        ProjectMember::factory()->backend()->create(['project_id' => $project->id, 'user_id' => $teammate->id]);
        VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $teammate->id, 'key' => 'username']);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/variable-overrides", ['key' => 'username', 'value' => 'mine'])
            ->assertStatus(201);
    }

    public function test_store_returns_404_for_a_project_the_user_is_not_a_member_of(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject(User::factory()->create());

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/variable-overrides", ['key' => 'username', 'value' => 'x'])
            ->assertStatus(404);

        $this->assertDatabaseCount('variable_overrides', 0);
    }

    public function test_store_returns_422_when_key_is_missing(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/variable-overrides", ['value' => 'x'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    public function test_store_returns_422_for_duplicate_key_in_same_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $user->id, 'key' => 'username']);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/variable-overrides", ['key' => 'username', 'value' => 'x'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    public function test_store_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->postJson("/api/projects/{$project->id}/variable-overrides", ['key' => 'k'])->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // PUT /api/variable-overrides/{variableOverride}
    // -------------------------------------------------------------------------

    public function test_update_changes_value(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $override = VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $user->id, 'key' => 'username']);

        $this->actingAs($user)
            ->putJson("/api/variable-overrides/{$override->id}", ['value' => 'new@example.com'])
            ->assertStatus(200)
            ->assertJsonPath('data.key', 'username')
            ->assertJsonPath('data.value', 'new@example.com');

        $this->assertDatabaseHas('variable_overrides', ['id' => $override->id, 'value' => 'new@example.com']);
    }

    public function test_update_returns_404_for_a_teammates_override(): void
    {
        $user = User::factory()->create();
        $teammate = User::factory()->create();
        $project = $this->createOwnedProject($user);
        ProjectMember::factory()->backend()->create(['project_id' => $project->id, 'user_id' => $teammate->id]);
        $override = VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $teammate->id, 'value' => 'theirs']);

        $this->actingAs($user)
            ->putJson("/api/variable-overrides/{$override->id}", ['value' => 'hijacked'])
            ->assertStatus(404);

        $this->assertDatabaseHas('variable_overrides', ['id' => $override->id, 'value' => 'theirs']);
    }

    public function test_update_returns_404_after_losing_project_membership(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject(User::factory()->create());
        $override = VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $user->id]);

        $this->actingAs($user)
            ->putJson("/api/variable-overrides/{$override->id}", ['value' => 'x'])
            ->assertStatus(404);
    }

    public function test_update_returns_422_when_renaming_to_existing_key(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $user->id, 'key' => 'taken']);
        $override = VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $user->id, 'key' => 'mine']);

        $this->actingAs($user)
            ->putJson("/api/variable-overrides/{$override->id}", ['key' => 'taken'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    public function test_update_moves_an_override_to_one_environment_and_back(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $override = VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $user->id, 'key' => 'username']);

        $this->actingAs($user)
            ->putJson("/api/variable-overrides/{$override->id}", ['environment_id' => $environment->id])
            ->assertStatus(200)
            ->assertJsonPath('data.environment_id', $environment->id);
        $this->assertDatabaseHas('variable_overrides', ['id' => $override->id, 'environment_id' => $environment->id]);

        $this->actingAs($user)
            ->putJson("/api/variable-overrides/{$override->id}", ['environment_id' => null])
            ->assertStatus(200)
            ->assertJsonPath('data.environment_id', null);
        $this->assertDatabaseHas('variable_overrides', ['id' => $override->id, 'environment_id' => null]);
    }

    public function test_update_returns_404_for_an_environment_of_another_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $foreignEnvironment = Environment::factory()->create(['project_id' => $this->createOwnedProject($user)->id]);
        $override = VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $user->id]);

        $this->actingAs($user)
            ->putJson("/api/variable-overrides/{$override->id}", ['environment_id' => $foreignEnvironment->id])
            ->assertStatus(404);

        $this->assertDatabaseHas('variable_overrides', ['id' => $override->id, 'environment_id' => null]);
    }

    public function test_update_returns_422_when_moving_into_an_environment_that_already_overrides_the_key(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        VariableOverride::factory()->create([
            'project_id' => $project->id,
            'user_id' => $user->id,
            'environment_id' => $environment->id,
            'key' => 'username',
        ]);
        $override = VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $user->id, 'key' => 'username']);

        $this->actingAs($user)
            ->putJson("/api/variable-overrides/{$override->id}", ['environment_id' => $environment->id])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    public function test_update_requires_authentication(): void
    {
        $override = VariableOverride::factory()->create();

        $this->putJson("/api/variable-overrides/{$override->id}", ['value' => 'x'])->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/variable-overrides/{variableOverride}
    // -------------------------------------------------------------------------

    public function test_destroy_deletes_override(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $override = VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $user->id]);

        $this->actingAs($user)
            ->deleteJson("/api/variable-overrides/{$override->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('variable_overrides', ['id' => $override->id]);
    }

    public function test_destroy_returns_404_for_a_teammates_override(): void
    {
        $user = User::factory()->create();
        $teammate = User::factory()->create();
        $project = $this->createOwnedProject($user);
        ProjectMember::factory()->backend()->create(['project_id' => $project->id, 'user_id' => $teammate->id]);
        $override = VariableOverride::factory()->create(['project_id' => $project->id, 'user_id' => $teammate->id]);

        $this->actingAs($user)
            ->deleteJson("/api/variable-overrides/{$override->id}")
            ->assertStatus(404);

        $this->assertDatabaseHas('variable_overrides', ['id' => $override->id]);
    }

    public function test_destroy_requires_authentication(): void
    {
        $override = VariableOverride::factory()->create();

        $this->deleteJson("/api/variable-overrides/{$override->id}")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // Secret switch (VAR-SECRET-FLAG)
    // -------------------------------------------------------------------------

    public function test_secret_flag_is_null_by_default_stored_when_sent_and_updatable(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/variable-overrides", ['key' => 'keyword', 'value' => 'x'])
            ->assertStatus(201)
            ->assertJsonPath('data.is_secret', null);

        $id = $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/variable-overrides", ['key' => 'pin', 'value' => '1', 'is_secret' => true])
            ->assertStatus(201)
            ->assertJsonPath('data.is_secret', true)
            ->json('data.id');

        $this->actingAs($user)
            ->putJson("/api/variable-overrides/{$id}", ['is_secret' => false])
            ->assertStatus(200)
            ->assertJsonPath('data.is_secret', false);
        $this->assertDatabaseHas('variable_overrides', ['id' => $id, 'is_secret' => false, 'value' => '1']);
    }

    public function test_secret_flag_must_be_a_boolean(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/variable-overrides", ['key' => 'pin', 'is_secret' => 'maybe'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['is_secret']);
    }
}
