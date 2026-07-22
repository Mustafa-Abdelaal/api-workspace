<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Str;

class UserService extends BaseService
{
    public function __construct(private readonly User $user) {}

    public function getModel(): Model
    {
        return $this->user;
    }

    public function search(string $query): Collection
    {
        return $this->getQuery()
            ->where('name', 'LIKE', "%{$query}%")
            ->orWhere('email', 'LIKE', "%{$query}%")
            ->limit(20)
            ->get();
    }

    public function createPending(string $name, string $email): User
    {
        $password = Str::password(16);

        /** @var User $user */
        $user = $this->getQuery()->create([
            'name' => $name,
            'email' => $email,
            'password' => $password,
            'must_change_password' => true,
            'temp_password_encrypted' => Crypt::encryptString($password),
        ]);

        return $user;
    }
}
