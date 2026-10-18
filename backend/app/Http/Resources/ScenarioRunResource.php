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
            'id' => $this->id,
            'scenario_suite_id' => $this->scenario_suite_id,
            'created_by' => $this->created_by,
            // Who ran it and where (ADR 037 §6.2): the runner's name, and the environment the client
            // ran it in (null for a run recorded before F21 or with no environment selected).
            'created_by_name' => $run->creator?->name,
            'environment_name' => $run->environment_name,
            'passed' => $this->passed,
            'started_at' => $this->started_at,
            'finished_at' => $this->finished_at,
            'steps' => $this->steps,
            'thread_variables' => $this->thread_variables,
            'created_at' => $this->created_at,
        ];
    }
}
