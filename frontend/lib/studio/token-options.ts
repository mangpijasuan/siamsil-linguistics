/** What an ID token must satisfy: signature algorithms, issuer, audience, and the claims that must be present at all. */
export function idTokenRequirements(issuer: string, clientId: string) {
  return {
    issuer,
    audience: clientId,
    algorithms: ["RS256", "ES256"],
    clockTolerance: 30,
    // A token that never expires is refused, not accepted for lack of a claim to check.
    requiredClaims: ["exp", "sub", "iss", "aud"],
  };
}
