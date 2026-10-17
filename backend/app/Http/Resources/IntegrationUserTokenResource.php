<?php

namespace App\Http\Resources;

use App\Models\IntegrationUserToken;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** A personal sync code (ADR 037 §2). `token` is present only on the reply that issued it. */
class IntegrationUserTokenResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var IntegrationUserToken $userToken */
        $userToken = $this->resource;

        return [
            'id' => $userToken->id,
            'project_integration_id' => $userToken->project_integration_id,
            'user' => [
                'id' => $userToken->user->id,
                'name' => $userToken->user->name,
                'email' => $userToken->user->email,
            ],
            'token_last_four' => $userToken->token_last_four,
            'token' => $this->when($userToken->plainToken !== null, fn () => $userToken->plainToken),
            'last_used_at' => $userToken->last_used_at,
            'created_at' => $userToken->created_at,
            'updated_at' => $userToken->updated_at,
        ];
    }
}
