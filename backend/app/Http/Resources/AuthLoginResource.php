<?php

namespace App\Http\Resources;

use App\Models\AuthLogin;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** A login of an auth area (ADR 039 §1): its auth, and its login automation (ADR 016's fields). */
class AuthLoginResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var AuthLogin $login */
        $login = $this->resource;

        return [
            'id' => $login->id,
            'auth_area_id' => $login->auth_area_id,
            'name' => $login->name,
            'position' => $login->position,
            'auth_type' => $login->auth_type->value,
            'auth_config' => $login->auth_config,
            'login_endpoint_id' => $login->login_endpoint_id,
            // The method and path of the login endpoint sync deleted (ADR 037 §5); null once someone
            // picks another, or when it was never deleted.
            'login_endpoint_detached_from' => $login->login_endpoint_detached_from,
            'token_path' => $login->token_path,
            'username' => $login->username,
            'password' => $login->password,
            'username_field' => $login->username_field,
            'password_field' => $login->password_field,
            'token_variable_key' => $login->token_variable_key,
            // How many Workflow steps are set to Run as this login; deleting it sends them back to the
            // runner's active login (ADR 039 §7). The services load it with `withCount`/`loadCount`.
            'steps_using_count' => (int) $login->steps_using_count,
            'created_at' => $login->created_at,
            'updated_at' => $login->updated_at,
        ];
    }
}
