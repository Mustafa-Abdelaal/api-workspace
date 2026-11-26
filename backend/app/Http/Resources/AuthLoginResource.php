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
            /** @example 01JDR34KGQW58SYZ61M5ADM3G9 */
            'id' => $login->id,
            /** @example 01JDGZT3C3PK29RN6XWK8V8QR7 */
            'auth_area_id' => $login->auth_area_id,
            /** @example Seller */
            'name' => $login->name,
            /** @example 2 */
            'position' => $login->position,
            /** @example bearer */
            'auth_type' => $login->auth_type->value,
            /** @example {"token":"{{token}}"} */
            'auth_config' => $login->auth_config,
            /** @example 01JDY7276N8H25CNE7AZJVGKPN */
            'login_endpoint_id' => $login->login_endpoint_id,
            // The method and path of the login endpoint sync deleted (ADR 037 §5); null once someone
            // picks another, or when it was never deleted.
            /** @example POST /auth/login */
            'login_endpoint_detached_from' => $login->login_endpoint_detached_from,
            /** @example token */
            'token_path' => $login->token_path,
            /** @example {{email}} */
            'username' => $login->username,
            /** @example {{password}} */
            'password' => $login->password,
            /** @example email */
            'username_field' => $login->username_field,
            /** @example password */
            'password_field' => $login->password_field,
            // Fixed body fields the login request sends besides the username and password; values may hold variables.
            /** @example [{"key":"device_name","value":"postboy"}] */
            'extra_fields' => $login->extra_fields ?? [],
            /** @example token */
            'token_variable_key' => $login->token_variable_key,
            // How many Workflow steps are set to Run as this login; deleting it sends them back to the
            // runner's active login (ADR 039 §7). The services load it with `withCount`/`loadCount`.
            /** @example 3 */
            'steps_using_count' => (int) $login->steps_using_count,
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $login->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $login->updated_at,
        ];
    }
}
