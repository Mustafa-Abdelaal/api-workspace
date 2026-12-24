<?php

namespace Tests\Feature\Auth;

use App\DataTransferObjects\LoginDTO;
use App\Models\PersonalAccessToken;
use App\Models\Team;
use App\Models\User;
use Database\Seeders\TeamSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AuthControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // POST /api/auth/register
    // -------------------------------------------------------------------------

    public function test_register_creates_user_and_returns_token(): void
    {
        $response = $this->postJson('/api/auth/register', [
            'name' => 'Ada Lovelace',
            'email' => 'ada@example.com',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
        ]);

        $response->assertStatus(201)
            ->assertJsonStructure([
                'user' => ['id', 'name', 'email', 'created_at'],
                'token',
                'access_token',
            ])
            ->assertJsonPath('user.email', 'ada@example.com')
            ->assertJsonPath('user.name', 'Ada Lovelace');

        $this->assertDatabaseHas('users', ['email' => 'ada@example.com']);
        $this->assertDatabaseCount('personal_access_tokens', 1);
        $this->assertArrayNotHasKey('password', $response->json('user'));
        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('user.id'));
        $this->assertNotEmpty($response->json('token'));
        $this->assertNotEmpty($response->json('access_token'));
    }

    public function test_register_assigns_user_to_default_team_when_teams_are_seeded(): void
    {
        $this->seed(TeamSeeder::class);

        $response = $this->postJson('/api/auth/register', [
            'name' => 'Grace Hopper',
            'email' => 'grace@example.com',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
        ]);

        $response->assertStatus(201);

        $userId = $response->json('user.id');
        $defaultTeam = Team::where('name', 'Backend')->first();

        $this->assertNotNull($defaultTeam, 'Backend team must exist after seeding');
        $this->assertDatabaseHas('team_members', [
            'team_id' => $defaultTeam->id,
            'user_id' => $userId,
        ]);
    }

    public function test_register_rejects_duplicate_email(): void
    {
        User::factory()->create(['email' => 'ada@example.com']);

        $this->postJson('/api/auth/register', [
            'name' => 'Ada Again',
            'email' => 'ada@example.com',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['email']);
    }

    public function test_register_rejects_mismatched_password_confirmation(): void
    {
        $this->postJson('/api/auth/register', [
            'name' => 'Ada Lovelace',
            'email' => 'ada@example.com',
            'password' => 'secret123',
            'password_confirmation' => 'different',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['password']);
    }

    public function test_register_rejects_missing_fields(): void
    {
        $this->postJson('/api/auth/register', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name', 'email', 'password']);
    }

    public function test_register_is_limited_per_client_address(): void
    {
        for ($i = 0; $i < 60; $i++) {
            $this->postJson('/api/auth/register', [])->assertStatus(422);
        }

        $payload = [
            'name' => 'Ada Lovelace',
            'email' => 'ada@example.com',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
        ];
        $this->postJson('/api/auth/register', $payload)->assertStatus(429)->assertHeader('Retry-After');
        $this->assertDatabaseCount('users', 0);

        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.9'])
            ->postJson('/api/auth/register', $payload)->assertStatus(201);
    }

    // -------------------------------------------------------------------------
    // POST /api/auth/login
    // -------------------------------------------------------------------------

    public function test_login_returns_token_for_valid_credentials(): void
    {
        $user = User::factory()->create([
            'email' => 'ada@example.com',
            'password' => bcrypt('secret123'),
        ]);

        $response = $this->postJson('/api/auth/login', [
            'email' => 'ada@example.com',
            'password' => 'secret123',
            'device_name' => 'test-device',
        ]);

        $response->assertStatus(200)
            ->assertJsonStructure([
                'user' => ['id', 'name', 'email', 'created_at'],
                'token',
                'access_token',
            ])
            ->assertJsonPath('user.id', $user->id);

        $this->assertDatabaseCount('personal_access_tokens', 1);
        $this->assertArrayNotHasKey('password', $response->json('user'));
        $this->assertNotEmpty($response->json('token'));
        $this->assertNotEmpty($response->json('access_token'));
    }

    public function test_login_replaces_existing_token_for_same_device(): void
    {
        $user = User::factory()->create([
            'email' => 'ada@example.com',
            'password' => bcrypt('secret123'),
        ]);

        $this->postJson('/api/auth/login', [
            'email' => 'ada@example.com',
            'password' => 'secret123',
            'device_name' => 'iPhone 16',
        ]);

        $this->postJson('/api/auth/login', [
            'email' => 'ada@example.com',
            'password' => 'secret123',
            'device_name' => 'iPhone 16',
        ]);

        $this->assertDatabaseCount('personal_access_tokens', 1);
    }

    public function test_login_preserves_other_device_tokens(): void
    {
        $user = User::factory()->create([
            'email' => 'ada@example.com',
            'password' => bcrypt('secret123'),
        ]);

        $this->postJson('/api/auth/login', [
            'email' => 'ada@example.com',
            'password' => 'secret123',
            'device_name' => 'iPhone 16',
        ]);

        $this->postJson('/api/auth/login', [
            'email' => 'ada@example.com',
            'password' => 'secret123',
            'device_name' => 'Chrome on Mac',
        ]);

        $this->assertDatabaseCount('personal_access_tokens', 2);
    }

    public function test_login_rejects_wrong_password(): void
    {
        User::factory()->create(['email' => 'ada@example.com']);

        $this->postJson('/api/auth/login', [
            'email' => 'ada@example.com',
            'password' => 'wrong-password',
            'device_name' => 'test-device',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['email']);
    }

    public function test_login_rejects_unknown_email(): void
    {
        $this->postJson('/api/auth/login', [
            'email' => 'ghost@example.com',
            'password' => 'secret123',
            'device_name' => 'test-device',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['email']);
    }

    public function test_login_rejects_missing_fields(): void
    {
        $this->postJson('/api/auth/login', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['email', 'password'])
            ->assertJsonMissingValidationErrors(['device_name']);
    }

    public function test_login_is_limited_per_email_and_client_address(): void
    {
        User::factory()->create(['email' => 'ada@example.com']);
        User::factory()->create(['email' => 'grace@example.com']);

        // MySQL finds the same account for every one of these spellings, so they share one count.
        foreach (['ada@example.com', 'ADA@example.com', ' ada@example.com ', 'adá@example.com', "a\u{034F}da@example.com"] as $email) {
            for ($i = 0; $i < 2; $i++) {
                $this->postJson('/api/auth/login', ['email' => $email, 'password' => 'wrong'])->assertStatus(422);
            }
        }

        $ada = ['email' => 'ada@example.com', 'password' => 'password'];
        $this->postJson('/api/auth/login', $ada)->assertStatus(429)->assertHeader('Retry-After');

        // A coworker behind the same office address, and the same person elsewhere, still get in.
        $this->postJson('/api/auth/login', ['email' => 'grace@example.com', 'password' => 'password'])->assertStatus(200);
        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.9'])
            ->postJson('/api/auth/login', $ada)->assertStatus(200);

        $this->travel(61)->seconds();
        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->postJson('/api/auth/login', $ada)->assertStatus(200);
    }

    public function test_login_is_limited_for_an_email_without_an_account(): void
    {
        for ($i = 0; $i < 10; $i++) {
            $email = $i % 2 ? 'nobody@example.com' : 'NOBODY@example.com';
            $this->postJson('/api/auth/login', ['email' => $email, 'password' => 'wrong'])->assertStatus(422);
        }

        $this->postJson('/api/auth/login', ['email' => 'nobody@example.com', 'password' => 'wrong'])->assertStatus(429);
    }

    // MySQL skips U+034F when it compares, so padding would find the account while the limit, which
    // reads only the first 255 characters, counted each padding as a new email.
    public function test_login_rejects_an_email_padded_past_the_column_length(): void
    {
        User::factory()->create(['email' => 'ada@example.com']);

        $this->postJson('/api/auth/login', ['email' => 'a'.str_repeat("\u{034F}", 255).'da@example.com', 'password' => 'password'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['email' => 'must not be greater than 255 characters']);
    }

    public function test_one_client_cannot_get_around_the_login_limit_by_varying_the_email(): void
    {
        for ($i = 0; $i < 120; $i++) {
            $this->postJson('/api/auth/login', ['email' => "probe-{$i}@example.com", 'password' => 'wrong'])->assertStatus(422);
        }

        $this->postJson('/api/auth/login', ['email' => 'probe-new@example.com', 'password' => 'wrong'])->assertStatus(429);
    }

    // Token logins carry no email, so coworkers behind one address must not share one small count.
    public function test_token_logins_only_count_toward_the_client_address_limit(): void
    {
        for ($i = 0; $i < 11; $i++) {
            $this->postJson('/api/auth/login', ['token' => "unknown-{$i}", 'device_name' => 'cli'])->assertStatus(422);
        }
    }

    public function test_login_rejects_an_email_that_is_not_a_string(): void
    {
        $this->postJson('/api/auth/login', ['email' => ['ada@example.com'], 'password' => 'password'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['email']);
    }

    public function test_login_without_device_name_uses_the_default_device(): void
    {
        User::factory()->create(['email' => 'ada@example.com', 'password' => bcrypt('secret123')]);

        // A project's Default login sends only the username and password fields.
        $this->postJson('/api/auth/login', ['email' => 'ada@example.com', 'password' => 'secret123'])
            ->assertOk()
            ->assertJsonStructure(['user' => ['id'], 'token']);
        $this->postJson('/api/auth/login', ['email' => 'ada@example.com', 'password' => 'secret123'])->assertOk();

        // One token for that default device: the second login replaced the first.
        $this->assertDatabaseCount('personal_access_tokens', 1);
        $this->assertDatabaseHas('personal_access_tokens', ['name' => LoginDTO::DEFAULT_DEVICE_NAME]);
    }

    public function test_login_rejects_a_device_name_that_is_too_long(): void
    {
        User::factory()->create(['email' => 'ada@example.com', 'password' => bcrypt('secret123')]);

        $this->postJson('/api/auth/login', ['email' => 'ada@example.com', 'password' => 'secret123', 'device_name' => str_repeat('d', 256)])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['device_name']);
    }

    public function test_login_succeeds_with_exact_plain_token_column_value_from_database(): void
    {
        $user = User::factory()->create();
        $user->createToken('original-device');

        // Read the token exactly as it sits in personal_access_tokens.token — no
        // plainTextToken, no id| prefix, no hashing. This simulates a caller who
        // opened the DB, copied the column value, and pasted it into the login request.
        $storedTokenValue = PersonalAccessToken::where('tokenable_id', $user->id)->firstOrFail()->token;

        $response = $this->postJson('/api/auth/login', [
            'token' => $storedTokenValue,
            'device_name' => 'test-device',
        ]);

        $response->assertStatus(200)
            ->assertJsonStructure([
                'user' => ['id', 'name', 'email', 'created_at'],
                'token',
            ])
            ->assertJsonPath('user.id', $user->id);

        $this->assertDatabaseCount('personal_access_tokens', 2);
        $this->assertNotEmpty($response->json('token'));
    }

    public function test_login_rejects_sanctum_plain_text_token_format(): void
    {
        $user = User::factory()->create();
        $plainTextToken = $user->createToken('original-device')->plainTextToken;

        $this->postJson('/api/auth/login', [
            'token' => $plainTextToken,
            'device_name' => 'test-device',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['token']);
    }

    public function test_login_rejects_invalid_access_token(): void
    {
        $this->postJson('/api/auth/login', [
            'token' => 'bogus-token-value',
            'device_name' => 'test-device',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['token']);
    }

    public function test_login_via_token_does_not_require_email_or_password(): void
    {
        $user = User::factory()->create();
        $user->createToken('original-device');
        $storedTokenValue = PersonalAccessToken::where('tokenable_id', $user->id)->firstOrFail()->token;

        $this->postJson('/api/auth/login', [
            'token' => $storedTokenValue,
            'device_name' => 'test-device',
        ])->assertStatus(200);
    }

    // -------------------------------------------------------------------------
    // POST /api/auth/logout
    // -------------------------------------------------------------------------

    public function test_logout_does_not_revoke_current_token(): void
    {
        // The access token is a reusable login credential (AuthService::resolveUserFromToken()),
        // not a session — logging out must not revoke it, or logging back in with the
        // same token would be impossible. Only regenerateToken() revokes tokens.
        $user = User::factory()->create();
        $newToken = $user->createToken('api');
        $plainTextToken = $newToken->plainTextToken;

        $this->withToken($plainTextToken)
            ->postJson('/api/auth/logout')
            ->assertStatus(204);

        $this->assertDatabaseHas('personal_access_tokens', ['id' => $newToken->accessToken->id]);
    }

    public function test_logout_requires_authentication(): void
    {
        $this->postJson('/api/auth/logout')
            ->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // GET /api/auth/me
    // -------------------------------------------------------------------------

    public function test_me_returns_authenticated_user(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('api')->plainTextToken;

        $response = $this->withToken($token)
            ->getJson('/api/auth/me');

        $response->assertStatus(200)
            ->assertJsonPath('user.id', $user->id)
            ->assertJsonPath('user.email', $user->email)
            ->assertJsonPath('user.name', $user->name)
            ->assertJsonStructure(['user' => ['id', 'name', 'email', 'created_at']]);

        $this->assertArrayNotHasKey('password', $response->json('user'));
    }

    public function test_me_requires_authentication(): void
    {
        $this->getJson('/api/auth/me')
            ->assertStatus(401);
    }

    public function test_expired_token_is_rejected(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('api', ['*'], now()->subMinute());

        $this->withToken($token->plainTextToken)
            ->getJson('/api/auth/me')
            ->assertStatus(401);
    }

    public function test_login_sets_expires_at_on_token(): void
    {
        User::factory()->create([
            'email' => 'ada@example.com',
            'password' => bcrypt('secret123'),
        ]);

        $this->postJson('/api/auth/login', [
            'email' => 'ada@example.com',
            'password' => 'secret123',
            'device_name' => 'test-device',
        ])->assertStatus(200);

        $this->assertDatabaseMissing('personal_access_tokens', ['expires_at' => null]);
    }
}
