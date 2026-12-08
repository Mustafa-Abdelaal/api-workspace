<?php

namespace Tests\Feature\Auth;

use App\Models\IamSession;
use App\Models\PersonalAccessToken;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Events\TokenAuthenticated;
use Tests\TestCase;

/**
 * What an iSupply-linked account may no longer do, and how its session survives a new token and
 * ends on sign-out (ADR 040 §6, §8, §9). The 401 and 422 tiers of these endpoints live in
 * AuthControllerTest and ProfileControllerTest; none of them takes another tenant's id, so the
 * 404 tier does not apply.
 */
class IamOtherWaysInTest extends TestCase
{
    use RefreshDatabase;

    private const REFUSAL = 'This account signs in with iSupply. Use Login with iSupply.';

    protected function setUp(): void
    {
        parent::setUp();

        config(['services.iam' => [
            'sso_enabled' => true,
            'base_url' => 'https://iam.test/',
            'internal_base_url' => 'http://iam.internal',
            'client_id' => 'postboy-client',
            'client_secret' => 'postboy-secret',
        ]]);
        Http::preventStrayRequests();
        $this->freezeSecond();
    }

    private function linkedUser(): User
    {
        return User::factory()->create(['iam_subject_id' => '42', 'password' => 'secret-password']);
    }

    /** @return array{bearer: string, token: PersonalAccessToken} */
    private function signedIn(User $user, string $device = 'postboy-web'): array
    {
        $newToken = $user->createToken($device);
        /** @var PersonalAccessToken $token */
        $token = $newToken->accessToken;

        return ['bearer' => $newToken->plainTextToken, 'token' => $token];
    }

    private function iamSessionFor(PersonalAccessToken $token): IamSession
    {
        return IamSession::create([
            'personal_access_token_id' => $token->id,
            'refresh_token' => 'refresh-1',
            'refresh_due_at' => now()->addMinutes(30),
        ]);
    }

    private function passwordLogin(User $user, string $password = 'secret-password')
    {
        return $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => $password, 'device_name' => 'postboy-web']);
    }

    private function tokenLogin(PersonalAccessToken $token)
    {
        return $this->postJson('/api/auth/login', ['token' => $token->token, 'device_name' => 'postboy-web']);
    }

    public function test_a_linked_account_cannot_sign_in_by_password_or_access_token_while_sso_is_on(): void
    {
        $user = $this->linkedUser();
        $token = $this->signedIn($user, 'old-device')['token'];

        $this->passwordLogin($user)->assertStatus(422)->assertJsonPath('errors.email', [self::REFUSAL]);
        $this->tokenLogin($token)->assertStatus(422)->assertJsonPath('errors.token', [self::REFUSAL]);

        $this->assertSame(1, $user->tokens()->count());
    }

    public function test_a_wrong_password_for_a_linked_account_gets_the_usual_answer(): void
    {
        $this->passwordLogin($this->linkedUser(), 'wrong-password')
            ->assertStatus(422)
            ->assertJsonPath('errors.email', ['The provided credentials are incorrect.']);
    }

    public function test_an_unlinked_account_still_signs_in_both_ways(): void
    {
        $user = User::factory()->create(['password' => 'secret-password']);
        $token = $this->signedIn($user, 'old-device')['token'];

        $this->passwordLogin($user)->assertOk();
        $this->tokenLogin($token)->assertOk();
    }

    public function test_switching_sso_off_gives_a_linked_account_both_ways_back(): void
    {
        config(['services.iam.sso_enabled' => false]);
        $user = $this->linkedUser();
        $token = $this->signedIn($user, 'old-device')['token'];

        $this->passwordLogin($user)->assertOk();
        $this->tokenLogin($token)->assertOk();
    }

    public function test_regenerating_the_token_keeps_the_session_linked_without_renewing_it(): void
    {
        $user = $this->linkedUser();
        $current = $this->signedIn($user);
        $this->signedIn($user, 'postboy-desktop');
        $session = $this->iamSessionFor($current['token']);
        $this->travel(5)->minutes();

        $bearer = $this->withToken($current['bearer'])->postJson('/api/auth/token/regenerate')->assertOk()->json('token');

        $newToken = $user->tokens()->sole();
        $moved = IamSession::sole();
        $this->assertSame($session->id, $moved->id);
        $this->assertSame($newToken->getKey(), $moved->personal_access_token_id);
        $this->assertSame('refresh-1', $moved->refresh_token);
        $this->assertTrue($moved->updated_at->equalTo($session->updated_at));
        $this->assertTrue($moved->refresh_due_at->equalTo($session->refresh_due_at));

        Auth::forgetGuards();
        $this->withToken($bearer)->getJson('/api/auth/me')->assertOk();
    }

    public function test_regenerating_a_session_revoked_mid_request_makes_no_new_token(): void
    {
        $user = $this->linkedUser();
        $current = $this->signedIn($user);
        $this->iamSessionFor($current['token']);
        // A refused IAM refresh deletes the token after this request has already authenticated.
        Event::listen(TokenAuthenticated::class, fn () => PersonalAccessToken::whereKey($current['token']->getKey())->delete());

        $this->withToken($current['bearer'])->postJson('/api/auth/token/regenerate')->assertUnauthorized();

        $this->assertSame(0, $user->tokens()->count());
    }

    public function test_logging_out_an_isupply_session_revokes_it_and_says_where_to_end_the_iam_session(): void
    {
        $user = $this->linkedUser();
        $current = $this->signedIn($user);
        $session = $this->iamSessionFor($current['token']);
        $other = $this->signedIn($user, 'postboy-desktop')['token'];

        $this->withToken($current['bearer'])->postJson('/api/auth/logout')
            ->assertOk()
            ->assertExactJson(['iam_logout_url' => 'https://iam.test/oauth/logout?client_id=postboy-client']);

        $this->assertModelMissing($current['token']);
        $this->assertModelMissing($session);
        $this->assertModelExists($other);

        Auth::forgetGuards();
        $this->withToken($current['bearer'])->getJson('/api/auth/me')->assertUnauthorized();
    }

    public function test_an_isupply_session_is_still_revoked_after_sso_is_switched_off(): void
    {
        config(['services.iam.sso_enabled' => false]);
        $current = $this->signedIn($this->linkedUser());
        $this->iamSessionFor($current['token']);

        $this->withToken($current['bearer'])->postJson('/api/auth/logout')->assertOk();

        $this->assertModelMissing($current['token']);
    }

    public function test_logging_out_any_other_session_of_a_linked_account_keeps_its_token(): void
    {
        $current = $this->signedIn($this->linkedUser());

        $this->withToken($current['bearer'])->postJson('/api/auth/logout')->assertNoContent();

        $this->assertModelExists($current['token']);
    }
}
