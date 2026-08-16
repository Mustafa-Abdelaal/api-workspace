<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class EndpointExampleResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'endpoint_id' => $this->endpoint_id,
            'name' => $this->name,
            'request_method' => $this->request_method,
            'request_url' => $this->request_url,
            'request_headers' => $this->request_headers,
            'request_query_params' => $this->request_query_params,
            'request_body' => $this->request_body,
            'response_status_code' => $this->response_status_code,
            'response_body' => $this->response_body,
            'contract_snapshot' => $this->contract_snapshot,
            'order' => $this->order,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
