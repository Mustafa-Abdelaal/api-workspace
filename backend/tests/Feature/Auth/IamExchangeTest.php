<?php

namespace Tests\Feature\Auth;

use App\Enums\ProjectRole;
use App\Models\ProjectIntegration;
use App\Models\Team;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Factory;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Tests\TestCase;

/**
 * Login with iSupply (ADR 040). IAM is faked. The exchange is a guest endpoint, so the 401 and
 * cross-tenant 404 tiers do not apply to it; its 404 is the switched-off answer.
 */
class IamExchangeTest extends TestCase
{
    use RefreshDatabase;

    private const URL = '/api/auth/iam/exchange';

    protected function setUp(): void
    {
        parent::setUp();

        config(['services.iam' => [
            'sso_enabled' => true,
            'base_url' => 'https://iam.test',
            'internal_base_url' => 'http://iam.internal',
            'client_id' => 'postboy-client',
            'client_secret' => 'postboy-secret',
        ]]);
        Http::preventStrayRequests();
    }

    /** @param array<string, mixed> $profile */
    private function fakeIam(array $profile = []): void
    {
        Http::fake([
            'iam.internal/oauth/token' => Http::response(['access_token' => 'iam-access', 'refresh_token' => 'iam-refresh']),
            'iam.internal/api/oauth/userinfo' => Http::response($profile + ['sub' => '42', 'name' => 'Maya Cohen', 'email' => 'maya@example.com']),
        ]);
    }

    /** @return array<string, string> */
    private function payload(): array
    {
        return [
            'code' => 'auth-code',
            'code_verifier' => str_repeat('v', 43),
            'redirect_uri' => 'http://127.0.0.1/oauth2/callback',
            'device_name' => 'postboy-web',
        ];
    }

    public function test_first_sign_in_creates_a_passwordless_non_admin_with_the_registration_side_effects(): void
    {
        $team = Team::factory()->create(['name' => 'Backend']);
        $admin = User::factory()->create(['is_admin' => true]);
        $this->artisan('postboy:official-project', ['--owner' => $admin->email])->assertSuccessful();
        $official = ProjectIntegration::query()->where('key', 'postboy')->firstOrFail()->project_id;
        $this->fakeIam();

        $response = $this->postJson(self::URL, $this->payload())
            ->assertOk()
            ->assertJsonStructure(['user', 'token', 'access_token'])
            ->assertJsonPath('user.email', 'maya@example.com')
            ->assertJsonPath('user.is_admin', false)
            ->assertJsonPath('user.has_password', false);

        $user = User::where('email', 'maya@example.com')->firstOrFail();
        $this->assertSame('42', $user->iam_subject_id);
        $this->assertNull($user->password);
        $this->assertDatabaseHas('team_members', ['team_id' => $team->id, 'user_id' => $user->id]);
        $this->assertDatabaseHas('project_members', ['project_id' => $official, 'user_id' => $user->id, 'role' => ProjectRole::Qa->value]);
        $this->assertStringNotContainsString('iam-refresh', (string) $response->getContent());
        $this->assertStringNotContainsString('iam-access', (string) $response->getContent());
        $this->withToken($response->json('token'))->getJson('/api/auth/me')->assertOk();

        Http::assertSent(fn (Request $request) => $request->url() === 'http://iam.internal/oauth/token'
            && $request['grant_type'] === 'authorization_code'
            && $request['client_id'] === 'postboy-client'
            && $request['client_secret'] === 'postboy-secret'
            && $request['code'] === 'auth-code'
            && $request['code_verifier'] === str_repeat('v', 43)
            && $request['redirect_uri'] === 'http://127.0.0.1/oauth2/callback');
    }

    public function test_the_exchange_is_limited_per_client_address(): void
    {
        $this->fakeIam();
        for ($i = 0; $i < 60; $i++) {
            $this->postJson(self::URL, [])->assertStatus(422);
        }

        $this->postJson(self::URL, $this->payload())->assertStatus(429)->assertHeader('Retry-After');
        Http::assertNothingSent();

        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.9'])
            ->postJson(self::URL, $this->payload())->assertOk();
    }

    public function test_an_existing_account_is_linked_by_email_ignoring_case(): void
    {
        $user = User::factory()->create(['email' => 'maya@example.com']);
        $this->fakeIam(['email' => 'Maya@Example.com']);

        $this->postJson(self::URL, $this->payload())->assertOk()->assertJsonPath('user.id', $user->id);

        $user->refresh();
        $this->assertSame('42', $user->iam_subject_id);
        $this->assertTrue(Hash::check('password', (string) $user->password));
        $this->assertSame(1, User::count());
    }

    public function test_a_linked_account_is_found_by_sub_even_when_the_email_changed(): void
    {
        $user = User::factory()->create(['email' => 'old@example.com', 'iam_subject_id' => '42']);
        $this->fakeIam(['email' => 'new@example.com']);

        $this->postJson(self::URL, $this->payload())->assertOk()->assertJsonPath('user.id', $user->id);

        $this->assertSame('old@example.com', $user->refresh()->email);
    }

    public function test_linking_an_unactivated_invite_ends_its_temporary_password(): void
    {
        $user = User::factory()->create(['email' => 'maya@example.com', 'must_change_password' => true]);
        $this->fakeIam();

        $this->postJson(self::URL, $this->payload())->assertOk()->assertJsonPath('user.must_change_password', false);

        $this->assertNull($user->refresh()->password);
    }

    public function test_an_email_linked_to_another_sub_is_refused_and_logged(): void
    {
        $user = User::factory()->create(['email' => 'maya@example.com', 'iam_subject_id' => '7']);
        $this->fakeIam();
        Log::spy();

        $this->postJson(self::URL, $this->payload())
            ->assertUnprocessable()
            ->assertJsonPath('errors.iam.0', 'This email belongs to a Postboy account linked to another iSupply user. Contact your admin.');

        $this->assertSame('7', $user->refresh()->iam_subject_id);
        $this->assertSame(0, $user->tokens()->count());
        Log::shouldHaveReceived('warning')->once()->withArgs(fn (string $message, array $context) => $context === [
            'user_id' => $user->id, 'linked_sub' => '7', 'presented_sub' => '42',
        ]);
    }

    public function test_an_email_differing_only_by_accent_is_not_linked(): void
    {
        $user = User::factory()->create(['email' => 'jose@example.com']);
        $this->fakeIam(['email' => 'josé@example.com']);

        $this->postJson(self::URL, $this->payload())
            ->assertUnprocessable()
            ->assertJsonPath('errors.iam.0', 'A Postboy account has a similar but different email address. Contact your admin.');

        $this->assertNull($user->refresh()->iam_subject_id);
    }

    public function test_signing_in_again_on_a_device_replaces_its_token(): void
    {
        $this->fakeIam();

        $this->postJson(self::URL, $this->payload())->assertOk();
        $this->postJson(self::URL, $this->payload())->assertOk();

        $this->assertSame(1, User::firstOrFail()->tokens()->count());
    }

    public function test_a_refused_token_exchange_creates_nobody(): void
    {
        Http::fake(['iam.internal/oauth/token' => Http::response(['error' => 'invalid_grant'], 400)]);

        $this->postJson(self::URL, $this->payload())->assertUnprocessable()->assertJsonValidationErrors('iam');

        $this->assertSame(0, User::count());
    }

    public function test_an_unreachable_iam_is_a_login_error(): void
    {
        Http::fake(fn () => throw new ConnectionException('down'));

        $this->postJson(self::URL, $this->payload())->assertUnprocessable()->assertJsonValidationErrors('iam');
    }

    public function test_a_userinfo_error_creates_nobody(): void
    {
        Http::fake([
            'iam.internal/oauth/token' => Http::response(['access_token' => 'iam-access']),
            'iam.internal/api/oauth/userinfo' => Http::response([], 500),
        ]);

        $this->postJson(self::URL, $this->payload())->assertUnprocessable();

        $this->assertSame(0, User::count());
    }

    public function test_unusable_userinfo_creates_nobody(): void
    {
        foreach ([['sub' => null], ['email' => null], ['email' => 'not-an-email'], ['name' => '  ']] as $broken) {
            Http::swap(new Factory);
            $this->fakeIam($broken);

            $this->postJson(self::URL, $this->payload())->assertUnprocessable()->assertJsonValidationErrors('iam');
        }

        $this->assertSame(0, User::count());
    }

    public function test_missing_or_malformed_input_is_rejected_before_iam_is_called(): void
    {
        Http::fake();

        $this->postJson(self::URL, [])->assertUnprocessable()->assertJsonValidationErrors(['code', 'code_verifier', 'redirect_uri']);

        Http::assertNothingSent();
    }

    public function test_switched_off_the_route_answers_404_and_config_offers_nothing(): void
    {
        config(['services.iam.sso_enabled' => false]);
        Http::fake();

        $this->postJson(self::URL, $this->payload())->assertNotFound();
        $this->postJson(self::URL, [])->assertNotFound();
        $this->getJson('/api/config')->assertJsonPath('iam_sso', ['enabled' => false, 'authorize_url' => null, 'client_id' => null]);

        Http::assertNothingSent();
    }

    public function test_a_switch_without_a_client_secret_stays_off(): void
    {
        config(['services.iam.client_secret' => null]);

        $this->postJson(self::URL, $this->payload())->assertNotFound();
        $this->getJson('/api/config')->assertJsonPath('iam_sso.enabled', false);
    }

    public function test_config_offers_the_authorize_url_and_never_the_secret(): void
    {
        $response = $this->getJson('/api/config')->assertOk()->assertJsonPath('iam_sso', [
            'enabled' => true,
            'authorize_url' => 'https://iam.test/oauth/authorize',
            'client_id' => 'postboy-client',
        ]);

        $this->assertStringNotContainsString('postboy-secret', (string) $response->getContent());
    }

    public function test_a_passwordless_account_cannot_sign_in_by_password_or_change_one(): void
    {
        $user = User::factory()->create(['password' => null, 'iam_subject_id' => '42']);

        $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'anything'])
            ->assertUnprocessable()
            ->assertJsonPath('errors.email.0', 'The provided credentials are incorrect.');

        $this->actingAs($user)->putJson('/api/auth/password', [
            'current_password' => 'anything',
            'password' => 'new-password-1',
            'password_confirmation' => 'new-password-1',
        ])->assertUnprocessable()->assertJsonValidationErrors('current_password');

        $this->assertNull($user->refresh()->password);
    }
}
