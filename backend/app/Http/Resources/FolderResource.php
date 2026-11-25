<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class FolderResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            /** @example 01JDPFJFTV4V4ZGDCZAX6HTX0H */
            'id' => $this->id,
            /** @example 01JD43MQ47PFTDEXT1T72DAHT9 */
            'project_id' => $this->project_id,
            /** @example 01JDM9WS276Z0129EKAFTQANA3 */
            'parent_id' => $this->parent_id,
            /** @example Orders */
            'name' => $this->name,
            /** @example 2 */
            'order' => $this->order,
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $this->updated_at,
        ];
    }
}
