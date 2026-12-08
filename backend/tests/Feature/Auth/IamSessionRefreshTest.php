<?php

namespace Tests\Feature\Auth;

use App\Models\IamSession;
use App\Models\IntegrationUserToken;
use App\Models\PersonalAccessToken;
use App\Models\ProjectIntegration;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Sleep;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * Revocation of Login with iSupply sessions (ADR 040 §7). IAM is faked. This is middleware on the
 * signed-in routes, not an endpoint, so the 404 and 422 tiers do not apply to it.
 */
class IamSessionRefreshTest extends TestCase
{
    use RefreshDatabase;

    private const ME = '/api/auth/me';

    private const TOKEN_URL = 'http://iam.internal/oauth/token';

    private User $user;

    private string $bearer;

    private PersonalAccessToken $token;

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
        $this->freezeSecond();

        $this->user = User::factory()->create(['iam_subject_id' => '42']);
        $newToken = $this->user->createToken('postboy-web');
        $this->bearer = $newToken->plainTextToken;
        /** @var PersonalAccessToken $token */
        $token = $newToken->accessToken;
        $this->token = $token;
    }

    private function iamSession(int $dueInMinutes): IamSession
    {
        return IamSession::create([
            'personal_access_token_id' => $this->token->id,
            'refresh_token' => 'refresh-1',
            'refresh_due_at' => now()->addMinutes($dueInMinutes),
        ]);
    }

    private function syncCodeFor(User $user): IntegrationUserToken
    {
        $integration = ProjectIntegration::factory()->create();

        return IntegrationUserToken::create([
            'project_integration_id' => $integration->id,
            'user_id' => $user->id,
            'token_hash' => hash('sha256', Str::random(40)),
            'token_last_four' => 'abcd',
        ]);
    }

    public function test_sign_in_stores_the_refresh_token_encrypted_and_replaces_the_devices_old_session(): void
    {
        $old = $this->iamSession(30);
        Http::fake([
            self::TOKEN_URL => Http::response(['access_token' => 'iam-access', 'refresh_token' => 'iam-refresh']),
            'iam.internal/api/oauth/userinfo' => Http::response(['sub' => '42', 'name' => $this->user->name, 'email' => $this->user->email]),
        ]);

        $response = $this->postJson('/api/auth/iam/exchange', [
            'code' => 'auth-code',
            'code_verifier' => str_repeat('v', 43),
            'redirect_uri' => 'http://127.0.0.1/oauth2/callback',
            'device_name' => 'postboy-web',
        ])->assertOk();

        $this->assertStringNotContainsString('iam-refresh', (string) $response->getContent());
        $this->assertModelMissing($old);
        $session = IamSession::sole();
        $this->assertSame('iam-refresh', $session->refresh_token);
        $this->assertStringNotContainsString('iam-refresh', (string) DB::table('iam_sessions')->value('refresh_token'));
        $this->assertTrue($session->refresh_due_at->equalTo(now()->addMinutes(50)));
        $this->assertSame($this->user->tokens()->sole()->getKey(), $session->personal_access_token_id);
    }

    public function test_no_iam_call_before_the_refresh_is_due(): void
    {
        $this->iamSession(1);
        Http::fake();

        $this->withToken($this->bearer)->getJson(self::ME)->assertOk();

        Http::assertNothingSent();
    }

    public function test_a_token_without_an_iam_session_is_left_alone(): void
    {
        Http::fake();
        $this->travel(3)->hours();

        $this->withToken($this->bearer)->getJson(self::ME)->assertOk();

        Http::assertNothingSent();
        $this->assertModelExists($this->token);
    }

    public function test_a_due_session_refreshes_once_and_stores_the_rotated_token(): void
    {
        $session = $this->iamSession(-1);
        Http::fake([self::TOKEN_URL => Http::response(['access_token' => 'a', 'refresh_token' => 'refresh-2'])]);

        $this->withToken($this->bearer)->getJson(self::ME)->assertOk();
        $this->withToken($this->bearer)->getJson(self::ME)->assertOk();

        Http::assertSentCount(1);
        Http::assertSent(fn (Request $request) => $request['grant_type'] === 'refresh_token'
            && $request['refresh_token'] === 'refresh-1'
            && $request['client_id'] === 'postboy-client'
            && $request['client_secret'] === 'postboy-secret');
        $this->assertSame('refresh-2', $session->refresh()->refresh_token);
        $this->assertTrue($session->refresh_due_at->equalTo(now()->addMinutes(50)));
    }

    #[DataProvider('refusals')]
    public function test_a_refused_refresh_ends_the_session_and_the_persons_sync_codes(int $status): void
    {
        $session = $this->iamSession(-1);
        $mine = $this->syncCodeFor($this->user);
        $theirs = $this->syncCodeFor(User::factory()->create());
        $otherDevice = $this->user->createToken('postboy-desktop')->accessToken;
        Http::fake([self::TOKEN_URL => Http::response(['error' => 'invalid_grant'], $status)]);

        $this->withToken($this->bearer)->getJson(self::ME)
            ->assertUnauthorized()
            ->assertJsonPath('reason', 'iam_session_ended')
            ->assertJsonPath('message', 'Signed out: iSupply access ended');

        $this->assertModelMissing($this->token);
        $this->assertModelMissing($session);
        $this->assertModelMissing($mine);
        $this->assertModelExists($theirs);
        $this->assertModelExists($otherDevice);

        $this->app['auth']->forgetGuards();
        $this->withToken($this->bearer)->getJson(self::ME)->assertUnauthorized();
    }

    /** @return array<string, array{int}> */
    public static function refusals(): array
    {
        return ['400' => [400], '401' => [401]];
    }

    public function test_a_refusal_just_inside_the_refresh_tokens_30_days_still_ends_the_sync_codes(): void
    {
        $this->iamSession(-1)->forceFill(['updated_at' => now()->subDays(30)->addMinute()])->save();
        $code = $this->syncCodeFor($this->user);
        Http::fake([self::TOKEN_URL => Http::response(['error' => 'invalid_grant'], 400)]);

        $this->withToken($this->bearer)->getJson(self::ME)
            ->assertUnauthorized()
            ->assertJsonPath('reason', 'iam_session_ended');

        $this->assertModelMissing($code);
    }

    public function test_a_refresh_token_past_its_30_days_signs_out_but_keeps_sync_codes(): void
    {
        $this->iamSession(-1)->forceFill(['updated_at' => now()->subDays(30)])->save();
        $code = $this->syncCodeFor($this->user);
        Http::fake([self::TOKEN_URL => Http::response(['error' => 'invalid_grant'], 400)]);

        $this->withToken($this->bearer)->getJson(self::ME)
            ->assertUnauthorized()
            ->assertJsonPath('reason', 'iam_session_expired')
            ->assertJsonPath('message', 'Signed out: iSupply session expired');

        $this->assertModelMissing($this->token);
        $this->assertModelExists($code);
    }

    public function test_turning_sso_off_does_not_stop_the_check(): void
    {
        $this->iamSession(-1);
        config(['services.iam.sso_enabled' => false]);
        Http::fake([self::TOKEN_URL => Http::response(['error' => 'invalid_grant'], 400)]);

        $this->withToken($this->bearer)->getJson(self::ME)->assertUnauthorized();
    }

    #[DataProvider('unusableAnswers')]
    public function test_an_unusable_answer_keeps_the_session_inside_the_grace(int $status, ?array $body): void
    {
        $session = $this->iamSession(-14);
        $code = $this->syncCodeFor($this->user);
        Http::fake([self::TOKEN_URL => $status === 0
            ? fn () => throw new ConnectionException('down')
            : Http::response($body, $status)]);

        $this->withToken($this->bearer)->getJson(self::ME)->assertOk();

        $this->assertSame('refresh-1', $session->refresh()->refresh_token);
        $this->assertTrue($session->refresh_due_at->isPast());
        $this->assertModelExists($code);
    }

    #[DataProvider('unusableAnswers')]
    public function test_an_unusable_answer_past_the_grace_signs_out_but_keeps_sync_codes(int $status, ?array $body): void
    {
        $this->iamSession(-16);
        $code = $this->syncCodeFor($this->user);
        Http::fake([self::TOKEN_URL => $status === 0
            ? fn () => throw new ConnectionException('down')
            : Http::response($body, $status)]);

        $this->withToken($this->bearer)->getJson(self::ME)
            ->assertUnauthorized()
            ->assertJsonPath('reason', 'iam_unavailable');

        $this->assertModelMissing($this->token);
        $this->assertModelExists($code);
    }

    /** @return array<string, array{int, array<string, string>|null}> */
    public static function unusableAnswers(): array
    {
        return [
            'unreachable' => [0, null],
            'server error' => [503, null],
            'too many requests' => [429, null],
            'no refresh token in the answer' => [200, ['access_token' => 'a']],
            'a redirect' => [302, null],
            "Postboy's own secret refused" => [401, ['error' => 'invalid_client']],
        ];
    }

    public function test_a_request_waiting_on_the_lock_rereads_and_does_not_refresh_again(): void
    {
        $session = $this->iamSession(-1);
        Http::fake();
        $lock = Cache::lock("iam-refresh:{$this->token->id}", 30);
        $this->assertTrue($lock->get());
        Sleep::fake();
        // The request holding the lock finishes its refresh while this one waits.
        Sleep::whenFakingSleep(function () use ($session, $lock) {
            $session->update(['refresh_token' => 'refresh-2', 'refresh_due_at' => now()->addMinutes(50)]);
            $lock->release();
        });

        $this->withToken($this->bearer)->getJson(self::ME)->assertOk();

        Http::assertNothingSent();
    }

    public function test_a_lock_timeout_inside_the_grace_lets_the_request_go_on(): void
    {
        $this->iamSession(-14);
        $this->holdTheLockPastTheWait();

        $this->withToken($this->bearer)->getJson(self::ME)->assertOk();

        $this->assertModelExists($this->token);
        Http::assertNothingSent();
    }

    public function test_a_lock_timeout_past_the_grace_refuses_the_request_without_ending_anything(): void
    {
        $session = $this->iamSession(-16);
        $code = $this->syncCodeFor($this->user);
        $this->holdTheLockPastTheWait();

        $this->withToken($this->bearer)->getJson(self::ME)
            ->assertUnauthorized()
            ->assertJsonPath('reason', 'iam_unavailable');

        // The request holding the lock decides what happens to the session.
        $this->assertModelExists($session);
        $this->assertModelExists($code);
        Http::assertNothingSent();
    }

    /** Another request keeps the lock; each faked sleep moves the clock so the wait runs out. */
    private function holdTheLockPastTheWait(): void
    {
        Http::fake();
        $this->assertTrue(Cache::lock("iam-refresh:{$this->token->id}", 30)->get());
        Sleep::fake();
        Sleep::whenFakingSleep(fn () => $this->travel(1)->seconds());
    }

    public function test_a_request_waiting_on_the_lock_is_refused_when_the_holder_ended_the_session(): void
    {
        $session = $this->iamSession(-1);
        Http::fake();
        $lock = Cache::lock("iam-refresh:{$this->token->id}", 30);
        $this->assertTrue($lock->get());
        Sleep::fake();
        Sleep::whenFakingSleep(function () use ($session, $lock) {
            $session->delete();
            $lock->release();
        });

        $this->withToken($this->bearer)->getJson(self::ME)
            ->assertUnauthorized()
            ->assertJsonPath('reason', 'iam_session_ended');

        Http::assertNothingSent();
    }
}
