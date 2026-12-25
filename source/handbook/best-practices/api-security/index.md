---
title: API Security and Secure Coding
layout: sheet
area: Security
technologies: [Security, APIs, OWASP]
updated: 2026-12-25
description: Eight secure-coding practices for web APIs, covering object-level authorization, input validation, injection, mass assignment, secrets, password and token handling, rate limiting and safe error handling.
---

Secure coding means writing software so that a caller who sends unexpected, malicious or simply wrong input can't read or change what they shouldn't. Most API breaches don't need clever exploits. They come from a missing ownership check, a query built from a string or a field the client was never meant to set. This guide covers the habits that close those gaps in everyday code, in the order a request meets them.

Our example is an online learning platform. Students enrol in courses, instructors publish lessons and grade assignments, and administrators manage payouts. Each request carries an OAuth access token.

## Quick Reference

| Rule | In short | Why |
| --- | --- | --- |
| 1. Authorize every object, not just the endpoint | Check that this caller may act on this record. | A valid token isn't permission for every ID. |
| 2. Validate input against an allowlist | Types, lengths, formats and ranges at the boundary. | Unexpected input is where most attacks start. |
| 3. Keep data out of the code path | Parameterized queries and safe APIs. | Concatenated strings turn data into commands. |
| 4. Bind only the fields a caller may set | Explicit request DTOs. | Mass assignment lets clients set `role` or `price`. |
| 5. Keep secrets out of code and logs | Secrets manager, short-lived credentials. | Leaked keys are used within minutes. |
| 6. Handle passwords and tokens correctly | Slow hashes; validate every token claim. | Weak hashing and lax validation hand out accounts. |
| 7. Limit what each caller can consume | Rate limits, page caps, size and time limits. | Unbounded requests become denial of service and scraping. |
| 8. Fail closed and say little | Deny on error; generic messages; details in logs. | Errors leak internals and open fail-open paths. |

## 1. Authorize Every Object, Not Just the Endpoint

Authentication tells you who is calling. It doesn't tell you whether they may see submission `s-9142`. Broken object level authorization is first on the [OWASP API Security Top 10](https://owasp.org/API-Security/editions/2023/en/0x11-t10/) because it's so easy to forget.

✅ **Good:** load the record, then check the relationship before returning it.

```python
def get_submission(caller, submission_id):
    submission = repo.find_submission(submission_id)
    allowed = submission and (
        submission.student_id == caller.user_id
        or submission.course_id in caller.instructor_course_ids
    )
    if not allowed:
        raise NotFound()
    return submission
```

❌ **Bad:** `GET /submissions/{id}` that only checks the token is valid. A student changes the ID in the URL and reads a classmate's essay.

Returning `404` instead of `403` stops callers from discovering which IDs exist. Put the check in one shared function or policy layer, and write a test where student A requests student B's submission.

## 2. Validate Input Against an Allowlist

Decide what valid input looks like and reject everything else, as early as possible. Describing what's allowed is far more reliable than trying to list everything that's dangerous.

✅ **Good:** a schema for the enrolment request: `course_id` matches `^crs-[0-9]{6}$`, `coupon` is at most 20 characters, `seats` is an integer from 1 to 50. Reject unknown fields and oversized bodies before your handler runs.

❌ **Bad:** stripping `<script>` from strings and passing the rest through. Attackers have endless encodings; your blocklist has a few.

Validation is about shape. It doesn't make text safe for every destination, which is why the next rule still applies. See the [OWASP Input Validation Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html).

## 3. Keep Data Out of the Code Path

Injection happens when input is pasted into something that gets interpreted: SQL, a shell command, HTML, an LDAP filter or a template. Use APIs that keep data and code separate.

✅ **Good**

```python
cursor.execute(
    "SELECT id, title FROM lesson WHERE course_id = %s AND title ILIKE %s",
    (course_id, f"%{search}%"),
)
```

❌ **Bad**

```python
cursor.execute(f"SELECT id, title FROM lesson WHERE title ILIKE '%{search}%'")
```

A search for `' OR '1'='1` returns every lesson, including unpublished ones. The same idea applies elsewhere: pass arguments as a list to `subprocess.run()` instead of building a shell string, and let your template engine encode HTML output for its context.

## 4. Bind Only the Fields a Caller May Set

Frameworks can copy a JSON body straight onto a database entity. That's convenient until a student sends a field you didn't expect.

✅ **Good:** a request type that lists exactly what a student may change:

```python
class UpdateProfileRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    display_name: constr(max_length=60)
    timezone: str
```

❌ **Bad:** `user.update(**request.json())`. A request with `"role": "instructor"` or `"payout_account": "..."` silently succeeds.

OWASP calls this broken object property level authorization. It applies to responses too: return a response type that omits fields such as `password_hash` and `payout_account`, rather than serializing the whole entity.

## 5. Keep Secrets Out of Code and Logs

Credentials committed to a repository are found by automated scanners within minutes of a push to a public repo, and they stay in Git history after you delete them.

✅ **Good:** the payment provider key lives in a secrets manager, is read at startup, and is rotated on a schedule. Where possible, use workload identity (an IAM role or managed identity) instead of a long-lived key. Secret scanning runs on every push.

❌ **Bad**

```python
STRIPE_KEY = "sk_live_..."
log.info("payout request %s", request.headers)
```

The first line ships the key to everyone with repository access. The second writes the caller's `Authorization` header into your logs. If a secret leaks, rotate it first and clean up history second.

## 6. Handle Passwords and Tokens Correctly

Use proven libraries for authentication and configure them strictly. Most failures are in the settings, not the cryptography.

✅ **Good:** store passwords with Argon2id, scrypt or bcrypt through a maintained library, as the [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) recommends. When validating a JWT access token, pin the algorithm and check the signature, issuer, audience and expiry:

```python
claims = jwt.decode(
    token, key=jwks_key, algorithms=["RS256"],
    audience="https://api.learn.example", issuer="https://auth.learn.example/",
)
```

❌ **Bad:** SHA-256 password hashes, accepting whatever `alg` the token header names, or accepting an ID token as an API access token.

Keep access tokens short-lived and prefer `HttpOnly`, `Secure` cookies or a backend-for-frontend over `localStorage` in browsers. See [JWT Explained](/handbook/concepts/jwt/) and [OAuth 2.0 vs OpenID Connect](/handbook/concepts/oauth2-vs-oidc/).

## 7. Limit What Each Caller Can Consume

Every endpoint that does work on request can be called a million times. Without limits, a scraper downloads your whole catalogue and a buggy client takes the API down.

✅ **Good:** rate limits per token and per IP, with stricter limits on login, password reset and coupon redemption; a maximum page size; request body size limits; timeouts on every downstream call. Return `429 Too Many Requests` with `Retry-After`.

❌ **Bad:** `GET /lessons?limit=1000000`, or a coupon endpoint that lets a script try every six-character code.

Think about business abuse as well as load: buying all the seats in a free course or repeatedly triggering expensive video transcodes.

## 8. Fail Closed and Say Little

When something unexpected happens, the safe default is to deny. Error messages should help the legitimate user without giving an attacker a map.

✅ **Good:** if the policy service is unreachable, the authorization check returns "deny". The client gets a generic problem response with a correlation ID; the stack trace goes to your logs.

```json
{"type": "https://learn.example/problems/internal", "title": "Something went wrong", "status": 500, "instance": "req-7f3a"}
```

❌ **Bad:** `catch (Exception e) { return true; }` around an authorization check, or a login form that says "no account with that email" for one input and "wrong password" for another.

Different messages for unknown users and wrong passwords let anyone check who has an account. Mishandling exceptional conditions is new to the [OWASP Top 10:2025](https://owasp.org/Top10/2025/) for exactly these reasons.

Try it on your own API: log in as a student and replay an instructor's request with your token. Every attempt should return `404` or `403`, and your security logs should show it. The [Security cheat sheet](/handbook/cheat-sheets/security/) summarizes the attacks behind these rules, and the [REST API Design Guidelines](/handbook/best-practices/rest-api-design-guidelines/) cover the rest of the contract.

[OWASP API Security Top 10](https://owasp.org/API-Security/editions/2023/en/0x11-t10/) · [OWASP Top 10:2025](https://owasp.org/Top10/2025/) · [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/) · [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/)

## Checklist

- Check object-level authorization on every request and test cross-user access.
- Validate request bodies against a strict schema and reject unknown fields.
- Use parameterized queries and argument lists, never string-built commands.
- Bind requests and responses to explicit types with only the allowed fields.
- Store secrets in a secrets manager, scan for leaks and rotate on exposure.
- Hash passwords with Argon2id, scrypt or bcrypt, and validate every token claim.
- Apply rate limits, page caps, size limits and timeouts to every endpoint.
- Deny by default on errors and return generic messages with a correlation ID.
