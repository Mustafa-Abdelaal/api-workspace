<?php

namespace App\Services;

use App\DataTransferObjects\IamExchangeDTO;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

/**
 * Login with iSupply (ADR 040): exchanges an authorization code with IAM and signs the matching
 * account in. IAM tokens never reach the client; the refresh token is kept encrypted.
 */
class IamSignInService extends BaseService
{
    private const TIMEOUT_SECONDS = 10;

    private const FAILED = 'iSupply sign-in failed. Try again.';

    private const LINKED_ELSEWHERE = 'This email belongs to a Postboy account linked to another iSupply user. Contact your admin.';

    private const SIMILAR_EMAIL = 'A Postboy account has a similar but different email address. Contact your admin.';

    public function __construct(
        private readonly User $user,
        private readonly AuthService $authService,
        private readonly IamSessionService $iamSessionService,
    ) {}

    public function getModel(): Model
    {
        return $this->user;
    }

    public function isEnabled(): bool
    {
        return config('services.iam.sso_enabled')
            && config('services.iam.base_url')
            && config('services.iam.client_id')
            && config('services.iam.client_secret');
    }

    /**
     * What the sign-in screen may know. The client secret is never part of it.
     *
     * @return array{enabled: bool, authorize_url: string|null, client_id: string|null}
     */
    public function publicConfig(): array
    {
        $enabled = $this->isEnabled();

        return [
            'enabled' => $enabled,
            'authorize_url' => $enabled ? $this->url('base_url', '/oauth/authorize') : null,
            'client_id' => $enabled ? (string) config('services.iam.client_id') : null,
        ];
    }

    /**
     * @return array{user: User, token: string, access_token: string}
     */
    public function exchange(IamExchangeDTO $dto): array
    {
        $tokens = $this->fetchTokens($dto);
        $profile = $this->fetchProfile($tokens['access']);

        try {
            $user = $this->resolveUser($profile);
        } catch (UniqueConstraintViolationException) {
            // A parallel first sign-in created the account between the lookup and the insert.
            $user = $this->resolveUser($profile);
        }

        // One transaction: a Sanctum token without its IAM session could never be revoked.
        return DB::transaction(function () use ($user, $dto, $tokens) {
            $signedIn = $this->authService->replaceDeviceToken($user, $dto->deviceName);
            $this->iamSessionService->start($signedIn['access_token'], $tokens['refresh']);

            return $signedIn;
        });
    }

    /**
     * @return array{access: string, refresh: string}
     */
    private function fetchTokens(IamExchangeDTO $dto): array
    {
        $response = $this->call('token', fn (PendingRequest $http) => $http->asForm()->post($this->url('internal_base_url', '/oauth/token'), [
            'grant_type' => 'authorization_code',
            'client_id' => config('services.iam.client_id'),
            'client_secret' => config('services.iam.client_secret'),
            'redirect_uri' => $dto->redirectUri,
            'code_verifier' => $dto->codeVerifier,
            'code' => $dto->code,
        ]));

        $accessToken = $response->json('access_token');
        $refreshToken = $response->json('refresh_token');

        if (! is_string($accessToken) || $accessToken === '') {
            $this->fail('IAM token answer has no access token.');
        }

        if (! is_string($refreshToken) || $refreshToken === '') {
            $this->fail('IAM token answer has no refresh token.');
        }

        return ['access' => $accessToken, 'refresh' => $refreshToken];
    }

    /**
     * @return array{sub: string, email: string, name: string}
     */
    private function fetchProfile(string $accessToken): array
    {
        $response = $this->call('userinfo', fn (PendingRequest $http) => $http->withToken($accessToken)->get($this->url('internal_base_url', '/api/oauth/userinfo')));

        $sub = $response->json('sub');
        $profile = [
            'sub' => is_int($sub) || is_string($sub) ? trim((string) $sub) : '',
            'email' => $response->json('email'),
            'name' => $response->json('name'),
        ];

        $validator = Validator::make($profile, [
            'sub' => ['required', 'string', 'max:64'],
            'email' => ['required', 'string', 'email', 'max:255'],
            'name' => ['nullable', 'string', 'max:255'],
        ]);

        if ($validator->fails()) {
            $this->fail('IAM userinfo is unusable: '.implode(' ', $validator->errors()->all()));
        }

        $profile['name'] = trim((string) $profile['name']);

        return $profile;
    }

    /**
     * @param  callable(PendingRequest): Response  $send
     */
    private function call(string $step, callable $send): Response
    {
        try {
            // No redirects: a redirected token request would carry the client secret with it.
            $response = $send(Http::timeout(self::TIMEOUT_SECONDS)->acceptJson()->withoutRedirecting());
        } catch (ConnectionException $e) {
            $this->fail("IAM {$step} call could not connect: {$e->getMessage()}");
        }

        if (! $response->successful()) {
            $this->fail("IAM {$step} call answered {$response->status()} ".json_encode($response->json('error')));
        }

        return $response;
    }

    private function fail(string $reason): never
    {
        Log::warning($reason);

        throw ValidationException::withMessages(['iam' => [self::FAILED]]);
    }

    /**
     * By IAM `sub` first, then by email ignoring case onto a row with no `sub`, otherwise a new
     * account (ADR 040 §3–4).
     *
     * @param  array{sub: string, email: string, name: string}  $profile
     */
    private function resolveUser(array $profile): User
    {
        /** @var User|null $user */
        $user = $this->getQuery()->where('iam_subject_id', $profile['sub'])->first();

        // The column's collation ignores case, so confirm the `sub` is the same string.
        if ($user && $user->iam_subject_id === $profile['sub']) {
            return $user;
        }

        /** @var User|null $user */
        $user = $this->getQuery()->where('email', $profile['email'])->first();

        return $user ? $this->link($user, $profile) : $this->create($profile);
    }

    /**
     * @param  array{sub: string, email: string, name: string}  $profile
     */
    private function link(User $user, array $profile): User
    {
        // The collation also ignores accents; only a difference in case may link.
        $sameEmail = mb_strtolower($user->email) === mb_strtolower($profile['email']);

        $changes = ['iam_subject_id' => $profile['sub']];

        // An invited account nobody has activated: its temporary password is known to whoever
        // invited it, and its owner never saw it, so it ends here.
        if ($user->must_change_password) {
            $changes += ['password' => null, 'must_change_password' => false, 'temp_password_encrypted' => null];
        }

        $linked = $sameEmail && $user->iam_subject_id === null
            && $this->getQuery()->whereKey($user->id)->whereNull('iam_subject_id')->update($changes) === 1;

        if (! $linked) {
            Log::warning('IAM sign-in refused: the email belongs to an account it may not link.', [
                'user_id' => $user->id,
                'linked_sub' => $user->iam_subject_id,
                'presented_sub' => $profile['sub'],
            ]);

            throw ValidationException::withMessages(['iam' => [$sameEmail ? self::LINKED_ELSEWHERE : self::SIMILAR_EMAIL]]);
        }

        return $user->refresh();
    }

    /**
     * @param  array{sub: string, email: string, name: string}  $profile
     */
    private function create(array $profile): User
    {
        if ($profile['name'] === '') {
            $this->fail('IAM userinfo has no name for a new account.');
        }

        return DB::transaction(function () use ($profile) {
            /** @var User $user */
            $user = $this->getQuery()->create([
                'name' => $profile['name'],
                'email' => $profile['email'],
                'iam_subject_id' => $profile['sub'],
            ]);

            $this->authService->joinDefaults($user);

            return $user->refresh();
        });
    }

    private function url(string $key, string $path): string
    {
        return rtrim((string) config("services.iam.{$key}"), '/').$path;
    }
}
