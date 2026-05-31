<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;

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
}
