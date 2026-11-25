<?php

namespace App\Http\Resources;

use App\Models\VariableOverride;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class VariableOverrideResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var VariableOverride $override */
        $override = $this->resource;

        return [
            /** @example 01JDWSGVR9TQJQPQTZMKE7C14F */
            'id' => $this->id,
            /** @example 01JDMN6K23PKTBCBMN4NTS6B6X */
            'project_id' => $this->project_id,
            // Null = applies in every environment of the project.
            /** @example 01JD6FP969YDJ5098HC5WFJ16B */
            'environment_id' => $override->getAttribute('environment_id'),
            /** @example baseUrl */
            'key' => $this->key,
            /** @example https://staging.example.com */
            'value' => $this->value,
            // Null = not set: the client guesses from the name (VAR-SECRET-FLAG).
            /** @example false */
            'is_secret' => $override->getAttribute('is_secret'),
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $this->updated_at,
        ];
    }
}
