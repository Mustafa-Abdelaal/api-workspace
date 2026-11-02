<?php

namespace Tests\Feature;

use App\Models\GlobalVariable;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class GlobalVariableControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/global-variables
    // -------------------------------------------------------------------------

    public function test_index_returns_only_the_requesting_users_variables(): void
    {
        $user = User::factory()->create();
        GlobalVariable::factory()->count(2)->create(['user_id' => $user->id]);
        GlobalVariable::factory()->count(3)->create(['user_id' => User::factory()->create()->id]);

        $response = $this->actingAs($user)->getJson('/api/global-variables');

        $response->assertStatus(200)
            ->assertJsonCount(2, 'data')
            ->assertJsonStructure([
                'data' => [['id', 'key', 'value', 'created_at', 'updated_at']],
            ]);
    }

    public function test_index_requires_authentication(): void
    {
        $this->getJson('/api/global-variables')->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/global-variables
    // -------------------------------------------------------------------------

    public function test_store_creates_variable_and_returns_201(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/global-variables', [
            'key' => 'timeout',
            'value' => '30',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.key', 'timeout')
            ->assertJsonPath('data.value', '30')
            ->assertJsonStructure(['data' => ['id', 'key', 'value', 'created_at', 'updated_at']]);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.id'));
        $this->assertDatabaseHas('global_variables', [
            'user_id' => $user->id,
            'key' => 'timeout',
            'value' => '30',
        ]);
    }

    public function test_store_allows_null_value(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->postJson('/api/global-variables', ['key' => 'empty', 'value' => null])
            ->assertStatus(201)
            ->assertJsonPath('data.value', null);
    }

    public function test_store_allows_same_key_for_different_users(): void
    {
        $user = User::factory()->create();
        GlobalVariable::factory()->create(['user_id' => User::factory()->create()->id, 'key' => 'token']);

        $this->actingAs($user)
            ->postJson('/api/global-variables', ['key' => 'token', 'value' => 'abc'])
            ->assertStatus(201);
    }

    public function test_store_returns_422_when_key_is_missing(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->postJson('/api/global-variables', ['value' => 'x'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    public function test_store_returns_422_for_duplicate_key(): void
    {
        $user = User::factory()->create();
        GlobalVariable::factory()->create(['user_id' => $user->id, 'key' => 'token']);

        $this->actingAs($user)
            ->postJson('/api/global-variables', ['key' => 'token', 'value' => 'abc'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    public function test_store_returns_422_for_non_string_value(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->postJson('/api/global-variables', ['key' => 'k', 'value' => ['nested']])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['value']);
    }

    public function test_store_requires_authentication(): void
    {
        $this->postJson('/api/global-variables', ['key' => 'k'])->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // PUT /api/global-variables/{globalVariable}
    // -------------------------------------------------------------------------

    public function test_update_changes_key_and_value(): void
    {
        $user = User::factory()->create();
        $variable = GlobalVariable::factory()->create(['user_id' => $user->id, 'key' => 'old', 'value' => '1']);

        $this->actingAs($user)
            ->putJson("/api/global-variables/{$variable->id}", ['key' => 'new', 'value' => '2'])
            ->assertStatus(200)
            ->assertJsonPath('data.key', 'new')
            ->assertJsonPath('data.value', '2');

        $this->assertDatabaseHas('global_variables', ['id' => $variable->id, 'key' => 'new', 'value' => '2']);
    }

    public function test_update_value_only_keeps_key(): void
    {
        $user = User::factory()->create();
        $variable = GlobalVariable::factory()->create(['user_id' => $user->id, 'key' => 'keep']);

        $this->actingAs($user)
            ->putJson("/api/global-variables/{$variable->id}", ['value' => 'changed'])
            ->assertStatus(200)
            ->assertJsonPath('data.key', 'keep')
            ->assertJsonPath('data.value', 'changed');
    }

    public function test_update_returns_404_for_another_users_variable(): void
    {
        $user = User::factory()->create();
        $variable = GlobalVariable::factory()->create(['user_id' => User::factory()->create()->id, 'value' => 'secret']);

        $this->actingAs($user)
            ->putJson("/api/global-variables/{$variable->id}", ['value' => 'hijacked'])
            ->assertStatus(404);

        $this->assertDatabaseHas('global_variables', ['id' => $variable->id, 'value' => 'secret']);
    }

    public function test_update_returns_422_when_renaming_to_existing_key(): void
    {
        $user = User::factory()->create();
        GlobalVariable::factory()->create(['user_id' => $user->id, 'key' => 'taken']);
        $variable = GlobalVariable::factory()->create(['user_id' => $user->id, 'key' => 'mine']);

        $this->actingAs($user)
            ->putJson("/api/global-variables/{$variable->id}", ['key' => 'taken'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    public function test_update_requires_authentication(): void
    {
        $variable = GlobalVariable::factory()->create();

        $this->putJson("/api/global-variables/{$variable->id}", ['value' => 'x'])->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/global-variables/{globalVariable}
    // -------------------------------------------------------------------------

    public function test_destroy_deletes_variable(): void
    {
        $user = User::factory()->create();
        $variable = GlobalVariable::factory()->create(['user_id' => $user->id]);

        $this->actingAs($user)
            ->deleteJson("/api/global-variables/{$variable->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('global_variables', ['id' => $variable->id]);
    }

    public function test_destroy_returns_404_for_another_users_variable(): void
    {
        $user = User::factory()->create();
        $variable = GlobalVariable::factory()->create(['user_id' => User::factory()->create()->id]);

        $this->actingAs($user)
            ->deleteJson("/api/global-variables/{$variable->id}")
            ->assertStatus(404);

        $this->assertDatabaseHas('global_variables', ['id' => $variable->id]);
    }

    public function test_destroy_requires_authentication(): void
    {
        $variable = GlobalVariable::factory()->create();

        $this->deleteJson("/api/global-variables/{$variable->id}")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // Secret switch (VAR-SECRET-FLAG)
    // -------------------------------------------------------------------------

    public function test_secret_flag_is_null_by_default_stored_when_sent_and_updatable(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->postJson('/api/global-variables', ['key' => 'keyword', 'value' => 'x'])
            ->assertStatus(201)
            ->assertJsonPath('data.is_secret', null);

        $id = $this->actingAs($user)
            ->postJson('/api/global-variables', ['key' => 'pin', 'value' => '1', 'is_secret' => true])
            ->assertStatus(201)
            ->assertJsonPath('data.is_secret', true)
            ->json('data.id');

        $this->actingAs($user)
            ->putJson("/api/global-variables/{$id}", ['is_secret' => false])
            ->assertStatus(200)
            ->assertJsonPath('data.is_secret', false);
        $this->assertDatabaseHas('global_variables', ['id' => $id, 'is_secret' => false, 'value' => '1']);
    }

    public function test_secret_flag_must_be_a_boolean(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->postJson('/api/global-variables', ['key' => 'pin', 'is_secret' => 'maybe'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['is_secret']);
    }
}
