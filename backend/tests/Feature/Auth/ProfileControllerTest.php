<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class ProfileControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // PUT /api/auth/profile
    // -------------------------------------------------------------------------

    public function test_update_profile_returns_updated_user(): void
    {
        $user = User::factory()->create(['name' => 'Old Name']);

        $response = $this->actingAs($user)->putJson('/api/auth/profile', [
            'name' => 'New Name',
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('user.name', 'New Name')
            ->assertJsonPath('user.email', $user->email)
            ->assertJsonPath('user.is_admin', false)
            ->assertJsonStructure(['user' => ['id', 'name', 'email', 'is_admin', 'created_at']]);

        $this->assertDatabaseHas('users', ['id' => $user->id, 'name' => 'New Name']);
    }

    public function test_update_profile_requires_auth(): void
    {
        $this->putJson('/api/auth/profile', ['name' => 'Name'])->assertStatus(401);
    }

    public function test_update_profile_requires_name(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->putJson('/api/auth/profile', [])->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    public function test_update_profile_name_max_255(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->putJson('/api/auth/profile', [
            'name' => str_repeat('a', 256),
        ])->assertStatus(422)->assertJsonValidationErrors(['name']);
    }

    // -------------------------------------------------------------------------
    // PUT /api/auth/password
    // -------------------------------------------------------------------------

    public function test_change_password_returns_204_on_success(): void
    {
        $user = User::factory()->create(['password' => Hash::make('old-password')]);

        $response = $this->actingAs($user)->putJson('/api/auth/password', [
            'current_password' => 'old-password',
            'password' => 'new-password',
            'password_confirmation' => 'new-password',
        ]);

        $response->assertStatus(204);

        $user->refresh();
        $this->assertTrue(Hash::check('new-password', $user->password));
    }

    public function test_change_password_clears_pending_activation_state(): void
    {
        $user = User::factory()->create([
            'password' => Hash::make('temp-password'),
            'must_change_password' => true,
            'temp_password_encrypted' => encrypt('temp-password'),
        ]);

        $response = $this->actingAs($user)->putJson('/api/auth/password', [
            'current_password' => 'temp-password',
            'password' => 'new-password',
            'password_confirmation' => 'new-password',
        ]);

        $response->assertStatus(204);

        $user->refresh();
        $this->assertFalse($user->must_change_password);
        $this->assertNull($user->temp_password_encrypted);
    }

    public function test_change_password_requires_auth(): void
    {
        $this->putJson('/api/auth/password', [])->assertStatus(401);
    }

    public function test_change_password_returns_422_on_wrong_current_password(): void
    {
        $user = User::factory()->create(['password' => Hash::make('correct')]);

        $response = $this->actingAs($user)->putJson('/api/auth/password', [
            'current_password' => 'wrong-password',
            'password' => 'new-password',
            'password_confirmation' => 'new-password',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['current_password']);
    }

    public function test_change_password_requires_all_fields(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->putJson('/api/auth/password', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['current_password', 'password']);
    }

    public function test_change_password_requires_confirmation(): void
    {
        $user = User::factory()->create(['password' => Hash::make('old-password')]);

        $this->actingAs($user)->putJson('/api/auth/password', [
            'current_password' => 'old-password',
            'password' => 'new-password',
            'password_confirmation' => 'mismatch',
        ])->assertStatus(422)->assertJsonValidationErrors(['password']);
    }

    // -------------------------------------------------------------------------
    // POST /api/auth/token/regenerate
    // -------------------------------------------------------------------------

    public function test_regenerate_token_returns_new_token(): void
    {
        $user = User::factory()->create();
        $oldToken = $user->createToken('api', ['*'], now()->addYear());

        $response = $this->withToken($oldToken->plainTextToken)
            ->postJson('/api/auth/token/regenerate');

        $response->assertStatus(200)
            ->assertJsonStructure(['token', 'access_token']);

        $newToken = $response->json('token');
        $this->assertNotEmpty($newToken);
        $this->assertNotEquals($oldToken->plainTextToken, $newToken);
        $this->assertNotEmpty($response->json('access_token'));
    }

    public function test_regenerate_token_replaces_old_token_in_database(): void
    {
        $user = User::factory()->create();
        $oldToken = $user->createToken('api', ['*'], now()->addYear());
        $oldTokenId = $oldToken->accessToken->id;

        $this->withToken($oldToken->plainTextToken)->postJson('/api/auth/token/regenerate')
            ->assertStatus(200);

        $this->assertDatabaseMissing('personal_access_tokens', ['id' => $oldTokenId]);
        $this->assertDatabaseCount('personal_access_tokens', 1);
    }

    public function test_regenerate_token_requires_auth(): void
    {
        $this->postJson('/api/auth/token/regenerate')->assertStatus(401);
    }
}
