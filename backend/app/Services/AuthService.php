<?php

namespace App\Services;

use App\DataTransferObjects\ChangePasswordDTO;
use App\DataTransferObjects\LoginDTO;
use App\DataTransferObjects\RegisterDTO;
use App\DataTransferObjects\UpdateProfileDTO;
use App\Models\PersonalAccessToken;
use App\Models\User;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class AuthService extends BaseService
{
    private const USE_ISUPPLY = 'This account signs in with iSupply. Use Login with iSupply.';

    public function __construct(
        private readonly User $user,
        private readonly TeamService $teamService,
        private readonly OfficialProjectService $officialProjectService,
        private readonly IamSessionService $iamSessionService,
    ) {}

    public function getModel(): Model
    {
        return $this->user;
    }

    public function register(RegisterDTO $dto): array
    {
        /** @var User $user */
        $user = $this->getQuery()->create($dto->toArray());

        $this->joinDefaults($user);

        return $this->issueToken($user, 'api');
    }

    public function login(LoginDTO $dto): array
    {
        $user = $dto->token
            ? $this->resolveUserFromToken($dto->token)
            : $this->resolveUserFromCredentials($dto->email, $dto->password);

        // After the password or token check, so a wrong guess learns nothing about the account.
        // IAM decides who may come in for a linked account (ADR 040 §6); switch it off and these
        // ways in come back.
        if ($user->iam_subject_id !== null && $this->iamSessionService->isEnabled()) {
            throw ValidationException::withMessages([
                $dto->token ? 'token' : 'email' => [self::USE_ISUPPLY],
            ]);
        }

        return $this->replaceDeviceToken($user, $dto->deviceName);
    }

    /** What every new account gets: the default team and the official project. */
    public function joinDefaults(User $user): void
    {
        $defaultTeam = $this->teamService->getDefault();

        if ($defaultTeam) {
            $this->teamService->addMember($defaultTeam, $user);
        }

        $this->officialProjectService->addAccount($user);
    }

    /**
     * Signs `$user` in on a device: a new token replaces the earlier one of the same name.
     *
     * @return array{user: User, token: string, access_token: string}
     */
    public function replaceDeviceToken(User $user, string $deviceName): array
    {
        $user->tokens()->where('name', $deviceName)->delete();

        return $this->issueToken($user, $deviceName);
    }

    /**
     * @return array{user: User, token: string, access_token: string}
     */
    private function issueToken(User $user, string $deviceName): array
    {
        $newToken = $user->createToken($deviceName, ['*'], now()->addMinutes((int) config('sanctum.expiration')));

        return [
            'user' => $user,
            'token' => $newToken->plainTextToken,
            // The exact personal_access_tokens.token column value — what resolveUserFromToken()
            // matches on for login-by-token, not the id-prefixed Sanctum plainTextToken above.
            'access_token' => $newToken->accessToken->token,
        ];
    }

    /** The account a login with this email signs in to, matched as the login itself matches it. */
    public function accountIdForEmail(string $email): ?string
    {
        return $this->getQuery()->where('email', $email)->value('id');
    }

    private function resolveUserFromCredentials(?string $email, ?string $password): User
    {
        /** @var User|null $user */
        $user = $this->getQuery()->where('email', $email)->first();

        if (! $user || $user->password === null || ! Hash::check($password, $user->password)) {
            throw ValidationException::withMessages([
                'email' => ['The provided credentials are incorrect.'],
            ]);
        }

        return $user;
    }

    private function resolveUserFromToken(string $token): User
    {
        // Intentionally bypasses Sanctum::findToken()/hash('sha256', ...): login-by-token
        // matches the literal `personal_access_tokens.token` column value with no hashing
        // step, so the string can be copied straight out of the database and pasted in.
        $accessToken = PersonalAccessToken::where('token', $token)->first();

        if (! $accessToken || ! $accessToken->tokenable instanceof User) {
            throw ValidationException::withMessages([
                'token' => ['The provided token is invalid.'],
            ]);
        }

        return $accessToken->tokenable;
    }

    public function updateProfile(User $user, UpdateProfileDTO $dto): User
    {
        $user->update($dto->toArray());

        return $user->fresh();
    }

    public function changePassword(User $user, ChangePasswordDTO $dto): void
    {
        if ($user->password === null) {
            throw ValidationException::withMessages([
                'current_password' => ['This account signs in with iSupply and has no password.'],
            ]);
        }

        if (! Hash::check($dto->currentPassword, $user->password)) {
            throw ValidationException::withMessages([
                'current_password' => ['The provided password does not match your current password.'],
            ]);
        }

        $user->update([
            'password' => $dto->password,
            'must_change_password' => false,
            'temp_password_encrypted' => null,
        ]);
    }

    /** Replaces every token of the account with one new one for the calling device. */
    public function regenerateToken(User $user): array
    {
        /** @var PersonalAccessToken $currentToken */
        $currentToken = $user->currentAccessToken();

        return DB::transaction(function () use ($user, $currentToken) {
            // Locked: a refused IAM refresh may be revoking this session right now, and then there
            // is no link left to carry over, so no unlinked token may be made in its place.
            if (! $user->tokens()->whereKey($currentToken->getKey())->lockForUpdate()->first()) {
                throw new AuthenticationException;
            }

            $newToken = $user->createToken($currentToken->name, ['*'], now()->addMinutes((int) config('sanctum.expiration')));
            /** @var PersonalAccessToken $replacement */
            $replacement = $newToken->accessToken;

            // Before the delete, which would take the IAM session with the old token.
            $this->iamSessionService->move($currentToken, $replacement);
            $user->tokens()->whereKeyNot($replacement->getKey())->delete();

            return [
                'token' => $newToken->plainTextToken,
                'access_token' => $replacement->token,
            ];
        });
    }

    /**
     * Ends a Login with iSupply session: the token is revoked (its IAM row cascades) and the
     * answer says where to end the IAM session. Any other token is left valid, because it also
     * serves as a sign-in credential (see resolveUserFromToken()).
     */
    public function logout(User $user): ?string
    {
        $token = $user->currentAccessToken();

        if (! $token instanceof PersonalAccessToken || ! $this->iamSessionService->has($token)) {
            return null;
        }

        $token->delete();

        return $this->iamSessionService->logoutUrl();
    }
}
