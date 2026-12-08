<?php

namespace App\Services;

use App\DataTransferObjects\ChangePasswordDTO;
use App\DataTransferObjects\LoginDTO;
use App\DataTransferObjects\RegisterDTO;
use App\DataTransferObjects\UpdateProfileDTO;
use App\Models\PersonalAccessToken;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class AuthService extends BaseService
{
    public function __construct(
        private readonly User $user,
        private readonly TeamService $teamService,
        private readonly OfficialProjectService $officialProjectService,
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

    public function regenerateToken(User $user): array
    {
        $currentToken = $user->currentAccessToken();
        $deviceName = $currentToken->name;

        $user->tokens()->delete();

        $newToken = $user->createToken($deviceName, ['*'], now()->addMinutes((int) config('sanctum.expiration')));

        return [
            'token' => $newToken->plainTextToken,
            'access_token' => $newToken->accessToken->token,
        ];
    }
}
