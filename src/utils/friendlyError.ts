/**
 * Converts raw Supabase / network error messages into user-friendly text.
 */
export function friendlyError(error: any): string {
  const msg = typeof error === "string" ? error : error?.message || error?.error_description || String(error);

  // Auth errors
  if (msg.includes("Invalid login credentials"))
    return "Incorrect email or password. Please try again.";
  if (msg.includes("Email not confirmed"))
    return "Your email is not verified. Please check your inbox.";
  if (msg.includes("already been registered") || msg.includes("already registered") || msg.includes("User already registered"))
    return "This email is already registered. Please use a different email.";
  if (msg.includes("duplicate key") && msg.includes("email"))
    return "This email is already registered. Please use a different email.";
  if (msg.includes("Password should be at least"))
    return "Password must be at least 8 characters.";
  if (msg.includes("rate limit") || msg.includes("Too many requests"))
    return "Too many attempts. Please wait a moment and try again.";

  // Network / connectivity
  if (msg.includes("Failed to fetch") || msg.includes("NetworkError") || msg.includes("ERR_NETWORK"))
    return "Connection failed. Please check your internet and try again.";
  if (msg.includes("CORS") || msg.includes("cors"))
    return "Connection failed. Please check your internet and try again.";

  // RLS / permission errors
  if (msg.includes("row-level security"))
    return "You don't have permission to perform this action.";
  if (msg.includes("JWT expired") || msg.includes("token is expired"))
    return "Your session has expired. Please log in again.";

  // 409 / conflict
  if (msg.includes("409") || msg.includes("conflict"))
    return "A conflict occurred. The record may have been modified by someone else.";

  // 404
  if (msg.includes("404") || msg.includes("not found"))
    return "The requested resource was not found.";

  // Generic HTTP codes
  if (/^[245]\d{2}$/.test(msg.trim()))
    return "An unexpected error occurred. Please try again.";

  // If the message is already human-readable (contains spaces and is short), return as-is
  if (msg.length < 200 && msg.includes(" ") && !msg.includes("{"))
    return msg;

  return "Something went wrong. Please try again.";
}
