<?php

namespace App\Services;

use App\DataTransferObjects\ChangePasswordDTO;
use App\DataTransferObjects\LoginDTO;
use App\DataTransferObjects\RegisterDTO;
use App\DataTransferObjects\UpdateProfileDTO;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class AuthService extends BaseService
{
    public function __construct(
        private readonly User $user,
        private readonly TeamService $teamService,
    ) {}

    public function getModel(): Model
    {
        return $this->user;
    }

    public function register(RegisterDTO $dto): array
    {
        /** @var User $user */
        $user = $this->getQuery()->create($dto->toArray());

        $defaultTeam = $this->teamService->getDefault();

        if ($defaultTeam) {
            $this->teamService->addMember($defaultTeam, $user);
        }

        return [
            'user' => $user,
            'token' => $user->createToken('api', ['*'], now()->addMinutes((int) config('sanctum.expiration')))->plainTextToken,
        ];
    }

    public function login(LoginDTO $dto): array
    {
        /** @var User|null $user */
        $user = $this->getQuery()->where('email', $dto->email)->first();

        if (! $user || ! Hash::check($dto->password, $user->password)) {
            throw ValidationException::withMessages([
                'email' => ['The provided credentials are incorrect.'],
            ]);
        }

        $user->tokens()->where('name', $dto->deviceName)->delete();

        return [
            'user' => $user,
            'token' => $user->createToken($dto->deviceName, ['*'], now()->addMinutes((int) config('sanctum.expiration')))->plainTextToken,
        ];
    }

    public function updateProfile(User $user, UpdateProfileDTO $dto): User
    {
        $user->update($dto->toArray());

        return $user->fresh();
    }

    public function changePassword(User $user, ChangePasswordDTO $dto): void
    {
        if (! Hash::check($dto->currentPassword, $user->password)) {
            throw ValidationException::withMessages([
                'current_password' => ['The provided password does not match your current password.'],
            ]);
        }

        $user->update(['password' => $dto->password]);
    }

    public function regenerateToken(User $user): string
    {
        $currentToken = $user->currentAccessToken();
        $deviceName = $currentToken->name;

        $user->tokens()->delete();

        return $user->createToken($deviceName, ['*'], now()->addMinutes((int) config('sanctum.expiration')))->plainTextToken;
    }
}
