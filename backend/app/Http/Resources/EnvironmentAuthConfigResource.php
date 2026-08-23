<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class EnvironmentAuthConfigResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'environment_id' => $this->environment_id,
            'login_endpoint_id' => $this->login_endpoint_id,
            'token_path' => $this->token_path,
            'username' => $this->username,
            'password' => $this->password,
            'username_field' => $this->username_field,
            'password_field' => $this->password_field,
            'token_variable_key' => $this->token_variable_key,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
