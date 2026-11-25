<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ConcurrencyFixtureResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            /** @example 01JDW96N07CHAF0VP3G909E9T1 */
            'id' => $this->id,
            /** @example 3 */
            'slots_remaining' => $this->slots_remaining,
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $this->updated_at,
        ];
    }
}
