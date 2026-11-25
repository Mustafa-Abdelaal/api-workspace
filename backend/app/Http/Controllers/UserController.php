<?php

namespace App\Http\Controllers;

use App\Http\Resources\UserResource;
use App\Services\UserService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class UserController extends BaseController
{
    public function __construct(private readonly UserService $userService) {}

    /**
     * Search accounts.
     *
     * Finds accounts by name or email so you can add them to a project. Returns a short list of
     * matches.
     */
    public function search(Request $request): AnonymousResourceCollection
    {
        $request->validate([
            'q' => ['required', 'string', 'min:2', 'max:100'],
        ]);

        $q = $request->string('q')->trim()->value();

        return UserResource::collection(
            $this->userService->search($q)
        );
    }
}
