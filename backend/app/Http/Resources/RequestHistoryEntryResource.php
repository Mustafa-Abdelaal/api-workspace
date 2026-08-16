<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class RequestHistoryEntryResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'endpoint_id' => $this->endpoint_id,
            'method' => $this->method,
            'url' => $this->url,
            'request_headers' => $this->request_headers,
            'request_body' => $this->request_body,
            'response_status_code' => $this->response_status_code,
            'response_headers' => $this->response_headers,
            'response_body' => $this->response_body,
            'duration_ms' => $this->duration_ms,
            'created_at' => $this->created_at,
        ];
    }
}
