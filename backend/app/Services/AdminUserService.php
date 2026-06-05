<?php

namespace App\Services;

use App\DataTransferObjects\CreateAdminUserDTO;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AdminUserService extends BaseService
{
    public function __construct(private readonly User $user) {}

    public function getModel(): Model
    {
        return $this->user;
    }

    public function list(): Collection
    {
        return $this->getQuery()->orderBy('created_at')->get();
    }

    public function create(CreateAdminUserDTO $dto): User
    {
        $this->validateBeforeCreate($dto);

        /** @var User $user */
        $user = $this->getQuery()->create($dto->toArray());

        return $user;
    }

    protected function validateBeforeCreate(CreateAdminUserDTO $dto): void
    {
        Validator::validate(['email' => $dto->email], [
            'email' => ['required', 'string', 'email', Rule::unique('users', 'email')],
        ]);
    }

    public function delete(User $target, User $actingUser): void
    {
        if ($target->id === $actingUser->id) {
            throw ValidationException::withMessages([
                'user' => ['You cannot delete your own account.'],
            ]);
        }

        $target->delete();
    }
}
