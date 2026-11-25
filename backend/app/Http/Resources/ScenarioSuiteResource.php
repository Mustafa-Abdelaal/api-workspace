<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ScenarioSuiteResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            /** @example 01JDJ1JQTZ4SJQ6X4X6DMB0DC3 */
            'id' => $this->id,
            /** @example 01JDJ5C54FCNEQEB810NWXP9ED */
            'project_id' => $this->project_id,
            /** @example 01JD2V614KYKCBRZEN8SE9R3JQ */
            'created_by' => $this->created_by,
            /** @example Checkout smoke test */
            'name' => $this->name,
            /** @example Places an order and checks it shows up in the list. */
            'description' => $this->description,
            /** @example 3 */
            'thread_count' => $this->thread_count,
            /** @example 142 */
            'delay_ms' => $this->delay_ms,
            /** @example [] */
            'steps' => ScenarioStepResource::collection($this->whenLoaded('steps')),
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $this->updated_at,
        ];
    }
}
