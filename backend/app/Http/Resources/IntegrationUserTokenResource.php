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
            /** @example 01JDWH2BTD21MVJB0D4VT5Y5W7 */
            'id' => $userToken->id,
            /** @example 01JDCD09MDTQ0F4HYX0ZCQ0XPS */
            'project_integration_id' => $userToken->project_integration_id,
            /** @example {"id":"01JDC7JNMDJK49CHWBRVTZG32V"} */
            'user' => [
                'id' => $userToken->user->id,
                'name' => $userToken->user->name,
                'email' => $userToken->user->email,
            ],
            /** @example 4b6c */
            'token_last_four' => $userToken->token_last_four,
            /** @example pbm_3fK9xQ2LmZ7vR1tY8wN4bH6c */
            'token' => $this->when($userToken->plainToken !== null, fn () => $userToken->plainToken),
            /** @example 2026-11-24T09:30:00.000000Z */
            'last_used_at' => $userToken->last_used_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $userToken->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $userToken->updated_at,
        ];
    }
}
