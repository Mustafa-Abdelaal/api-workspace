<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ScenarioRunResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'scenario_suite_id' => $this->scenario_suite_id,
            'created_by' => $this->created_by,
            'passed' => $this->passed,
            'started_at' => $this->started_at,
            'finished_at' => $this->finished_at,
            'steps' => $this->steps,
            'thread_variables' => $this->thread_variables,
            'created_at' => $this->created_at,
        ];
    }
}
