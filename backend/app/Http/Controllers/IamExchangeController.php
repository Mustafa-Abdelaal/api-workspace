<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\IamExchangeDTO;
use App\Http\Requests\Auth\IamExchangeRequest;
use App\Http\Resources\UserResource;
use App\Services\IamSignInService;
use Illuminate\Http\JsonResponse;

class IamExchangeController extends BaseController
{
    public function __construct(private readonly IamSignInService $iamSignInService) {}

    /**
     * Sign in with iSupply.
     *
     * Exchanges an iSupply IAM authorization code (PKCE) for a Postboy sign-in, returning the same
     * body as a password login. The first sign-in creates the account. A refused exchange answers
     * 422; while Login with iSupply is switched off the answer is 404. Limited to 60 requests a
     * minute per client address (429). No token is needed.
     */
    public function __invoke(IamExchangeRequest $request): JsonResponse
    {
        $result = $this->iamSignInService->exchange(IamExchangeDTO::fromArray($request->validated()));

        return response()->json([
            'user' => new UserResource($result['user']),
            'token' => $result['token'],
            'access_token' => $result['access_token'],
        ]);
    }
}
