/**
 * Sanctum device name sent with every login request.
 * Sanctum revokes the existing token for this name before issuing a new one,
 * keeping personal_access_tokens bounded to one row per user-device pair.
 * Import this constant wherever the device name is needed — never repeat the string.
 */
export const SANCTUM_DEVICE_NAME = 'Web Browser'
