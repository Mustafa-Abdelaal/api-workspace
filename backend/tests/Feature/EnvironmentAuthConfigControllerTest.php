<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\Environment;
use App\Models\EnvironmentAuthConfig;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class EnvironmentAuthConfigControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/environments/{environment}/auth-config
    // -------------------------------------------------------------------------

    public function test_show_creates_and_returns_default_config_on_first_access(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->getJson("/api/environments/{$environment->id}/auth-config");

        $response->assertStatus(200)
            ->assertJsonPath('data.environment_id', $environment->id)
            ->assertJsonPath('data.login_endpoint_id', null)
            // 'token' aligns with the bearer auth fallback and Postman-imported endpoints (audit F-A5)
            ->assertJsonPath('data.token_variable_key', 'token')
            // Matches the login body's own default JSON keys — see the update test below.
            ->assertJsonPath('data.username_field', 'username')
            ->assertJsonPath('data.password_field', 'password')
            ->assertJsonStructure(['data' => [
                'id', 'environment_id', 'login_endpoint_id', 'token_path',
                'username', 'password', 'username_field', 'password_field',
                'token_variable_key', 'created_at', 'updated_at',
            ]]);

        $this->assertDatabaseHas('environment_auth_configs', ['environment_id' => $environment->id]);
    }

    public function test_show_returns_existing_config(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        EnvironmentAuthConfig::factory()->create([
            'environment_id' => $environment->id,
            'login_endpoint_id' => $endpoint->id,
            'token_path' => 'data.token',
            'username' => 'demo',
        ]);

        $response = $this->actingAs($user)->getJson("/api/environments/{$environment->id}/auth-config");

        $response->assertStatus(200)
            ->assertJsonPath('data.login_endpoint_id', $endpoint->id)
            ->assertJsonPath('data.token_path', 'data.token')
            ->assertJsonPath('data.username', 'demo');
    }

    public function test_show_returns_404_for_another_users_environment(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->getJson("/api/environments/{$environment->id}/auth-config")
            ->assertStatus(404);
    }

    public function test_show_requires_authentication(): void
    {
        $environment = Environment::factory()->create();

        $this->getJson("/api/environments/{$environment->id}/auth-config")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // PUT /api/environments/{environment}/auth-config
    // -------------------------------------------------------------------------

    public function test_update_sets_login_endpoint_token_path_and_credentials(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->putJson("/api/environments/{$environment->id}/auth-config", [
            'login_endpoint_id' => $endpoint->id,
            'token_path' => 'data.user.token.access_token',
            'username' => 'alice',
            'password' => 'secret',
            'token_variable_key' => 'my_token',
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.login_endpoint_id', $endpoint->id)
            ->assertJsonPath('data.token_path', 'data.user.token.access_token')
            ->assertJsonPath('data.username', 'alice')
            ->assertJsonPath('data.password', 'secret')
            ->assertJsonPath('data.token_variable_key', 'my_token');

        $this->assertDatabaseHas('environment_auth_configs', [
            'environment_id' => $environment->id,
            'login_endpoint_id' => $endpoint->id,
            'token_path' => 'data.user.token.access_token',
        ]);
    }

    public function test_update_is_idempotent_and_reuses_the_single_row_per_environment(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)->putJson("/api/environments/{$environment->id}/auth-config", ['username' => 'first']);
        $this->actingAs($user)->putJson("/api/environments/{$environment->id}/auth-config", ['username' => 'second']);

        $this->assertDatabaseCount('environment_auth_configs', 1);
        $this->assertDatabaseHas('environment_auth_configs', [
            'environment_id' => $environment->id,
            'username' => 'second',
        ]);
    }

    public function test_update_sets_custom_username_and_password_field_names(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->putJson("/api/environments/{$environment->id}/auth-config", [
            'username_field' => 'email',
            'password_field' => 'pass',
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.username_field', 'email')
            ->assertJsonPath('data.password_field', 'pass');

        $this->assertDatabaseHas('environment_auth_configs', [
            'environment_id' => $environment->id,
            'username_field' => 'email',
            'password_field' => 'pass',
        ]);
    }

    public function test_update_rejects_login_endpoint_from_another_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $otherProject = Project::factory()->create(['created_by' => $user->id]);
        $foreignEndpoint = Endpoint::factory()->create(['project_id' => $otherProject->id]);

        $this->actingAs($user)
            ->putJson("/api/environments/{$environment->id}/auth-config", [
                'login_endpoint_id' => $foreignEndpoint->id,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['login_endpoint_id']);
    }

    public function test_update_returns_404_for_another_users_environment(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/environments/{$environment->id}/auth-config", ['username' => 'hack'])
            ->assertStatus(404);
    }

    public function test_update_returns_404_for_frontend_role(): void
    {
        $owner = User::factory()->create();
        $frontend = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->frontend()->create(['project_id' => $project->id, 'user_id' => $frontend->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($frontend)
            ->putJson("/api/environments/{$environment->id}/auth-config", ['username' => 'hack'])
            ->assertStatus(404);
    }

    public function test_update_requires_authentication(): void
    {
        $environment = Environment::factory()->create();

        $this->putJson("/api/environments/{$environment->id}/auth-config", ['username' => 'x'])->assertStatus(401);
    }

    public function test_update_allows_clearing_login_endpoint_to_null(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        EnvironmentAuthConfig::factory()->create([
            'environment_id' => $environment->id,
            'login_endpoint_id' => $endpoint->id,
        ]);

        $response = $this->actingAs($user)
            ->putJson("/api/environments/{$environment->id}/auth-config", ['login_endpoint_id' => null]);

        $response->assertStatus(200)->assertJsonPath('data.login_endpoint_id', null);
    }
}
