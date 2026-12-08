<?php

namespace App\Services;

use App\Enums\IamSessionEnd;
use App\Models\IamSession;
use App\Models\PersonalAccessToken;
use App\Models\User;
use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Revocation by refresh (ADR 040 §7): a Login with iSupply session lives only while IAM keeps
 * rotating its refresh token. A token with no row here (password or access-token sign-in) is
 * never touched.
 */
class IamSessionService extends BaseService
{
    private const REFRESH_AFTER_MINUTES = 50;

    private const GRACE_MINUTES = 15;

    /** How long IAM keeps a refresh token valid (docs/iam-sso.md). */
    private const REFRESH_TOKEN_DAYS = 30;

    private const TIMEOUT_SECONDS = 10;

    /** Longer than the IAM call, so a waiting request outlasts the one that is asking. */
    private const LOCK_WAIT_SECONDS = 15;

    private const LOCK_SECONDS = 30;

    public function __construct(
        private readonly IamSession $iamSession,
        private readonly PersonalAccessToken $personalAccessToken,
        private readonly IntegrationUserTokenService $integrationUserTokenService,
    ) {}

    public function getModel(): Model
    {
        return $this->iamSession;
    }

    /** The Login with iSupply switch (ADR 040 §5): on, and every setting it needs is there. */
    public function isEnabled(): bool
    {
        return config('services.iam.sso_enabled')
            && config('services.iam.base_url')
            && config('services.iam.client_id')
            && config('services.iam.client_secret');
    }

    /** Whether `$token` is a Login with iSupply session. */
    public function has(PersonalAccessToken $token): bool
    {
        return $this->findForToken($token) !== null;
    }

    /** Keeps a session linked to IAM when its Sanctum token is replaced; no row, nothing to do. */
    public function move(PersonalAccessToken $from, PersonalAccessToken $to): void
    {
        $session = $this->findForToken($from);

        if (! $session) {
            return;
        }

        // `updated_at` says how old the refresh token is, and moving the row does not renew it.
        $session->timestamps = false;
        $session->update(['personal_access_token_id' => $to->getKey()]);
    }

    /**
     * Where the person's browser ends its IAM session, still without `post_logout_redirect_uri`:
     * only the client knows where it can be sent back to. Null once IAM is no longer configured.
     */
    public function logoutUrl(): ?string
    {
        $baseUrl = (string) config('services.iam.base_url');
        $clientId = (string) config('services.iam.client_id');

        if ($baseUrl === '' || $clientId === '') {
            return null;
        }

        return rtrim($baseUrl, '/').'/oauth/logout?'.http_build_query(['client_id' => $clientId]);
    }

    /** Ties the refresh token to the Sanctum token that `$accessToken` (its stored value) names. */
    public function start(string $accessToken, string $refreshToken): void
    {
        $this->getQuery()->create([
            'personal_access_token_id' => $this->personalAccessToken->newQuery()->where('token', $accessToken)->firstOrFail()->getKey(),
            'refresh_token' => $refreshToken,
            'refresh_due_at' => now()->addMinutes(self::REFRESH_AFTER_MINUTES),
        ]);
    }

    /** Null when the request may go on; otherwise why its session is over. */
    public function check(User $user, PersonalAccessToken $token): ?IamSessionEnd
    {
        $session = $this->findForToken($token);

        if (! $session || $session->refresh_due_at->isFuture()) {
            return null;
        }

        try {
            // IAM rotates the refresh token on every use, so only one request may spend it.
            return Cache::lock("iam-refresh:{$token->getKey()}", self::LOCK_SECONDS)
                ->block(self::LOCK_WAIT_SECONDS, fn () => $this->refresh($user, $token));
        } catch (LockTimeoutException) {
            // Another request is still asking IAM. Inside the grace this one goes on.
            return $this->isPastGrace($session) ? IamSessionEnd::Unavailable : null;
        }
    }

    private function refresh(User $user, PersonalAccessToken $token): ?IamSessionEnd
    {
        // Reread under the lock: the request that held it may have refreshed or ended the session.
        $session = $this->findForToken($token);

        if (! $session) {
            return IamSessionEnd::tryFrom((string) Cache::get($this->endedKey($token))) ?? IamSessionEnd::Refused;
        }

        if ($session->refresh_due_at->isFuture()) {
            return null;
        }

        $response = $this->requestRefresh($session->refresh_token);
        $rotated = $response?->successful() ? $response->json('refresh_token') : null;

        if (is_string($rotated) && $rotated !== '') {
            $session->update([
                'refresh_token' => $rotated,
                'refresh_due_at' => now()->addMinutes(self::REFRESH_AFTER_MINUTES),
            ]);

            return null;
        }

        // `invalid_client` is about Postboy's own credentials, not about this person.
        if ($response && in_array($response->status(), [400, 401], true) && $response->json('error') !== 'invalid_client') {
            // IAM answers an expired token like a revoked one, so its age tells them apart.
            $expired = $session->updated_at->lte(now()->subDays(self::REFRESH_TOKEN_DAYS));

            return $this->end($user, $token, $expired ? IamSessionEnd::Expired : IamSessionEnd::Refused);
        }

        Log::warning('IAM refresh gave no usable answer.', [
            'user_id' => $user->id,
            'status' => $response?->status(),
            'error' => $response?->json('error'),
        ]);

        return $this->isPastGrace($session) ? $this->end($user, $token, IamSessionEnd::Unavailable) : null;
    }

    private function requestRefresh(string $refreshToken): ?Response
    {
        try {
            // No redirects: a redirected token request would carry the client secret with it.
            return Http::timeout(self::TIMEOUT_SECONDS)->acceptJson()->withoutRedirecting()->asForm()->post(
                rtrim((string) config('services.iam.internal_base_url'), '/').'/oauth/token',
                [
                    'grant_type' => 'refresh_token',
                    'refresh_token' => $refreshToken,
                    'client_id' => config('services.iam.client_id'),
                    'client_secret' => config('services.iam.client_secret'),
                ],
            );
        } catch (ConnectionException $e) {
            Log::warning("IAM refresh call could not connect: {$e->getMessage()}");

            return null;
        }
    }

    /**
     * Revokes the Sanctum token (its row cascades). Personal sync codes go only when IAM refused a
     * token that should still have worked: an outage or an expiry is not lost access, and a deleted
     * code cannot be brought back.
     */
    private function end(User $user, PersonalAccessToken $token, IamSessionEnd $reason): IamSessionEnd
    {
        DB::transaction(function () use ($user, $token, $reason) {
            if ($reason === IamSessionEnd::Refused) {
                $this->integrationUserTokenService->revokeAllFor($user);
            }

            $token->delete();
        });

        // For the requests still waiting on the lock, so they give the same reason.
        Cache::put($this->endedKey($token), $reason->value, self::LOCK_SECONDS);

        Log::info('IAM session ended.', ['user_id' => $user->id, 'reason' => $reason->value]);

        return $reason;
    }

    private function findForToken(PersonalAccessToken $token): ?IamSession
    {
        /** @var IamSession|null $session */
        $session = $this->getQuery()->where('personal_access_token_id', $token->getKey())->first();

        return $session;
    }

    private function isPastGrace(IamSession $session): bool
    {
        return $session->refresh_due_at->copy()->addMinutes(self::GRACE_MINUTES)->isPast();
    }

    private function endedKey(PersonalAccessToken $token): string
    {
        return "iam-ended:{$token->getKey()}";
    }
}
