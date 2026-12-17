<?php

namespace Tests\Feature\Auth;

use App\Models\IamSession;
use App\Models\IntegrationUserToken;
use App\Models\PersonalAccessToken;
use App\Models\ProjectIntegration;
use App\Models\User;
use Illuminate\Console\Scheduling\Schedule;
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
 * The daily recheck of idle personal-sync-code holders (ADR 040 §7). IAM is faked. This is a
 * command, not an endpoint, so the 401, 404 and 422 tiers do not apply to it.
 */
class IamRecheckSyncCodesTest extends TestCase
{
    use RefreshDatabase;

    private const TOKEN_URL = 'http://iam.internal/oauth/token';

    private User $user;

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
    }

    /** A session on its own Sanctum token; a negative `$dueInMinutes` is overdue. */
    private function iamSession(User $user, int $dueInMinutes, string $refreshToken = 'refresh-1'): IamSession
    {
        return IamSession::create([
            'personal_access_token_id' => $user->createToken('device-'.Str::random(6))->accessToken->getKey(),
            'refresh_token' => $refreshToken,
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

    private function tokenOf(IamSession $session): PersonalAccessToken
    {
        return PersonalAccessToken::findOrFail($session->personal_access_token_id);
    }

    private function recheck(string $output): void
    {
        $this->artisan('iam:recheck-sync-codes')->expectsOutput($output)->assertSuccessful();
    }

    public function test_a_refusal_ends_the_session_and_all_of_the_persons_sync_codes(): void
    {
        $session = $this->iamSession($this->user, -1440);
        $token = $this->tokenOf($session);
        $first = $this->syncCodeFor($this->user);
        $second = $this->syncCodeFor($this->user);
        $theirs = $this->syncCodeFor(User::factory()->create());
        Http::fake([self::TOKEN_URL => Http::response(['error' => 'invalid_grant'], 400)]);

        $this->recheck('Ended 1 iSupply session.');

        $this->assertModelMissing($token);
        $this->assertModelMissing($session);
        $this->assertModelMissing($first);
        $this->assertModelMissing($second);
        $this->assertModelExists($theirs);
    }

    public function test_a_successful_refresh_stores_the_rotated_token_and_keeps_the_codes(): void
    {
        $session = $this->iamSession($this->user, -1440);
        $code = $this->syncCodeFor($this->user);
        Http::fake([self::TOKEN_URL => Http::response(['access_token' => 'a', 'refresh_token' => 'refresh-2'])]);

        $this->recheck('Ended 0 iSupply sessions.');

        $this->assertSame('refresh-2', $session->refresh()->refresh_token);
        $this->assertTrue($session->refresh_due_at->equalTo(now()->addMinutes(50)));
        $this->assertModelExists($code);
    }

    public function test_only_the_session_with_the_freshest_refresh_token_is_tried(): void
    {
        $this->iamSession($this->user, -1440, 'older')->forceFill(['updated_at' => now()->subDays(2)])->save();
        $this->iamSession($this->user, -1440, 'newer')->forceFill(['updated_at' => now()->subDay()])->save();
        $this->syncCodeFor($this->user);
        $this->syncCodeFor($this->user);
        Http::fake([self::TOKEN_URL => Http::response(['access_token' => 'a', 'refresh_token' => 'refresh-2'])]);

        $this->recheck('Ended 0 iSupply sessions.');

        Http::assertSentCount(1);
        Http::assertSent(fn (Request $request) => $request['refresh_token'] === 'newer');
    }

    public function test_a_person_with_a_live_session_is_skipped(): void
    {
        $live = $this->iamSession($this->user, 10);
        $overdue = $this->iamSession($this->user, -1440);
        $code = $this->syncCodeFor($this->user);
        Http::fake();

        $this->recheck('Ended 0 iSupply sessions.');

        Http::assertNothingSent();
        $this->assertModelExists($live);
        $this->assertModelExists($overdue);
        $this->assertModelExists($code);
    }

    public function test_people_without_codes_or_without_a_session_are_skipped(): void
    {
        $noCodes = $this->iamSession($this->user, -1440);
        $code = $this->syncCodeFor(User::factory()->create(['iam_subject_id' => '43']));
        Http::fake();

        $this->recheck('Ended 0 iSupply sessions.');

        Http::assertNothingSent();
        $this->assertModelExists($noCodes);
        $this->assertModelExists($code);
    }

    #[DataProvider('outages')]
    public function test_an_outage_ends_nothing_however_overdue_the_session_is(?int $status): void
    {
        $session = $this->iamSession($this->user, -1440);
        $code = $this->syncCodeFor($this->user);
        Http::fake([self::TOKEN_URL => $status === null
            ? fn () => throw new ConnectionException('down')
            : Http::response(null, $status)]);

        $this->recheck('Ended 0 iSupply sessions.');

        $this->assertSame('refresh-1', $session->refresh()->refresh_token);
        $this->assertModelExists($this->tokenOf($session));
        $this->assertModelExists($code);
    }

    /** @return array<string, array{int|null}> */
    public static function outages(): array
    {
        return ['server error' => [500], 'unreachable' => [null]];
    }

    public function test_a_refresh_token_past_its_30_days_ends_the_session_but_keeps_the_codes(): void
    {
        $session = $this->iamSession($this->user, -1);
        $token = $this->tokenOf($session);
        $code = $this->syncCodeFor($this->user);
        $this->travel(31)->days();
        Http::fake([self::TOKEN_URL => Http::response(['error' => 'invalid_grant'], 400)]);

        $this->recheck('Ended 1 iSupply session.');

        $this->assertModelMissing($token);
        $this->assertModelMissing($session);
        $this->assertModelExists($code);
    }

    public function test_postboys_own_secret_being_refused_ends_nothing(): void
    {
        $session = $this->iamSession($this->user, -1440);
        $code = $this->syncCodeFor($this->user);
        Http::fake([self::TOKEN_URL => Http::response(['error' => 'invalid_client'], 401)]);

        $this->recheck('Ended 0 iSupply sessions.');

        $this->assertModelExists($this->tokenOf($session));
        $this->assertModelExists($session);
        $this->assertModelExists($code);
    }

    public function test_a_session_being_refreshed_by_a_request_is_left_to_that_request(): void
    {
        $session = $this->iamSession($this->user, -1440);
        $code = $this->syncCodeFor($this->user);
        Http::fake();
        $this->assertTrue(Cache::lock("iam-refresh:{$session->personal_access_token_id}", 30)->get());
        Sleep::fake();
        Sleep::whenFakingSleep(fn () => $this->travel(1)->seconds());

        $this->recheck('Ended 0 iSupply sessions.');

        Http::assertNothingSent();
        $this->assertModelExists($session);
        $this->assertModelExists($code);
    }

    public function test_one_persons_broken_session_does_not_stop_the_others(): void
    {
        $broken = User::factory()->create(['iam_subject_id' => '41']);
        $brokenSession = $this->iamSession($broken, -1440);
        DB::table('iam_sessions')->where('id', $brokenSession->id)->update(['refresh_token' => 'not-encrypted']);
        $brokenCode = $this->syncCodeFor($broken);
        $this->iamSession($this->user, -1440);
        $refused = $this->syncCodeFor($this->user);
        Http::fake([self::TOKEN_URL => Http::response(['error' => 'invalid_grant'], 400)]);

        $this->recheck('Ended 1 iSupply session.');

        $this->assertModelMissing($refused);
        $this->assertModelExists($brokenCode);
    }

    public function test_it_is_scheduled_daily(): void
    {
        $event = collect(app(Schedule::class)->events())
            ->first(fn ($event) => str_contains((string) $event->command, 'iam:recheck-sync-codes'));

        $this->assertNotNull($event);
        $this->assertSame('0 0 * * *', $event->expression);
    }
}
