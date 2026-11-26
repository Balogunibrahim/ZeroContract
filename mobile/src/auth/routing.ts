/**
 * Where a guarded route sends the user instead (root layout redirectTo).
 * A reset session only applies once there is a session: while a reset link
 * is still being exchanged the user is signed out, and must land on log in,
 * not on the reset screen (whose own guard would bounce back: a loop).
 */
export function homeFor({ signedIn, recovering }: { signedIn: boolean; recovering: boolean }): "/" | "/sign-in" | "/reset-password" {
  if (!signedIn) return "/sign-in";
  return recovering ? "/reset-password" : "/";
}
