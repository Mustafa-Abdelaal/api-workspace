<?php

namespace App\Http\Resources;

use App\Models\ScenarioRun;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ScenarioRunResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var ScenarioRun $run */
        $run = $this->resource;

        return [
            /** @example 01JDMDG5R1ESPQTN4XMKJ7W7C1 */
            'id' => $this->id,
            /** @example 01JDTS01GH6HYXGQYK4529T1AX */
            'scenario_suite_id' => $this->scenario_suite_id,
            /** @example 01JDP945EFABYZEXCNYQ65JF6K */
            'created_by' => $this->created_by,
            // Who ran it and where (ADR 037 §6.2): the runner's name, and the environment the client
            // ran it in (null for a run recorded before F21 or with no environment selected).
            /** @example Maya Cohen */
            'created_by_name' => $run->creator?->name,
            /** @example Staging */
            'environment_name' => $run->environment_name,
            /** @example true */
            'passed' => $this->passed,
            /** @example 2026-11-24T09:30:00.000000Z */
            'started_at' => $this->started_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'finished_at' => $this->finished_at,
            /** @example [] */
            'steps' => $this->steps,
            /** @example [] */
            'thread_variables' => $this->thread_variables,
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
        ];
    }
}
