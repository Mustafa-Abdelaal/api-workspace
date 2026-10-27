<?php

namespace App\Http\Resources;

use App\Models\AuthLogin;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** The old per-environment Login Token Automation shape, served from the project's *Default* login
 *  (ADR 039 §10) until a later cleanup removes these endpoints. `id` is the login's. */
class EnvironmentAuthConfigResource extends JsonResource
{
    public function __construct(AuthLogin $login, string $environmentId)
    {
        // The old shape names the environment it was asked about; the login itself belongs to none,
        // so a copy carries it for this response only.
        parent::__construct((clone $login)->setAttribute('environment_id', $environmentId));
    }

    public function toArray(Request $request): array
    {
        /** @var AuthLogin $config */
        $config = $this->resource;

        return [
            'id' => $this->id,
            'environment_id' => $this->environment_id,
            'login_endpoint_id' => $this->login_endpoint_id,
            // The method and path of the login endpoint sync deleted (ADR 037 §5); null once someone
            // picks another, or when it was never deleted.
            'login_endpoint_detached_from' => $config->login_endpoint_detached_from,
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
