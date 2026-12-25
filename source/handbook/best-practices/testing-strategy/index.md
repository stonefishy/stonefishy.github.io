---
title: Testing Strategy
layout: sheet
area: Engineering
technologies: [Testing, JUnit, Testcontainers]
updated: 2026-12-25
description: Eight practices for a test suite you can trust, covering behaviour-focused tests, the test pyramid, real dependencies, contract tests, determinism, edge cases, isolation and meaningful coverage.
---

A testing strategy decides which kinds of tests you write, how many of each and what each one is allowed to depend on. The goal isn't the highest number of tests. It's a suite that fails when behaviour breaks, passes when it doesn't, and runs fast enough that people actually run it. This guide covers what to test, at which level, with which dependencies, and how to tell whether the suite is any good.

Our example is a parcel tracking service. Couriers scan parcels at each depot, the service stores tracking events in PostgreSQL, calculates the estimated delivery date and publishes status changes that a notifications service consumes.

## Quick Reference

| Rule | In short | Why |
| --- | --- | --- |
| 1. Test behaviour, not implementation | Assert on outputs and effects through public APIs. | Refactoring shouldn't break correct tests. |
| 2. Shape the suite like a pyramid | Many fast unit tests, fewer integration tests, few end-to-end tests. | Balances confidence, speed and maintenance. |
| 3. Use real dependencies where it matters | Testcontainers for databases and brokers. | Mocks can't catch SQL, mapping or migration bugs. |
| 4. Check service contracts in CI | Consumer-driven contract tests. | Catches breaking API changes before deployment. |
| 5. Make tests deterministic | Inject clocks and randomness; no fixed sleeps. | Flaky tests teach people to ignore failures. |
| 6. Test boundaries and failure paths | Edges, invalid input, timeouts; generate inputs. | Bugs cluster at boundaries. |
| 7. Keep tests fast and independent | Each test creates and owns its data. | Shared state causes order-dependent failures. |
| 8. Use coverage as a signal | Look for untested risk; mutation testing for quality. | High coverage can still assert nothing. |

## 1. Test Behaviour, Not Implementation

A good test describes what the code promises: given these inputs, this result or side effect. It shouldn't care which private methods were called on the way.

✅ **Good:** "A parcel scanned at the destination depot before 10:00 is estimated for same-day delivery." The test calls `estimateDelivery()` and checks the date.

❌ **Bad:** verifying that `DepotLookup.findById()` was called exactly twice. Cache the lookup and the test fails, though nothing a customer sees has changed.

Mocks are fine at real boundaries, such as an external carrier API. Mocking every class between the test and the result couples the test to today's design.

## 2. Shape the Suite Like a Pyramid

Different tests buy different things. Unit tests are fast and precise; end-to-end tests prove the parts work together but are slow and fragile. Martin Fowler's [Practical Test Pyramid](https://martinfowler.com/articles/practical-test-pyramid.html) describes the balance.

| Level | Covers | Example for the tracking service | Share |
| --- | --- | --- | --- |
| Unit | Business rules in memory | Delivery estimate, status transitions | Most |
| Integration | One service with real infrastructure | Repository queries, message publishing | Some |
| Contract | Agreements between services | Event schema the notifier relies on | Per integration |
| End-to-end | A user journey across services | Scan → status page shows "Out for delivery" | Very few |

✅ **Good:** hundreds of unit tests in seconds, dozens of integration tests in a few minutes, and a handful of end-to-end checks on the journeys that matter most.

❌ **Bad:** an "ice-cream cone": almost everything tested through the browser, a 90-minute suite and a red build nobody trusts.

## 3. Use Real Dependencies Where It Matters

A mocked repository always returns what you told it to. It can't tell you that the SQL has a typo, the column is `timestamp` instead of `timestamptz`, or the migration hasn't run.

✅ **Good:** run integration tests against the same database engine and version as production, started by [Testcontainers](https://testcontainers.com/):

```java
@Testcontainers
class TrackingEventRepositoryTest {

    @Container
    static PostgreSQLContainer<?> db = new PostgreSQLContainer<>("postgres:17");

    @Test
    void returnsEventsInScanOrder() {
        var repo = new TrackingEventRepository(dataSourceFor(db));
        repo.save(scan("PCL-1", "2026-03-01T09:00:00Z", "Depot A"));
        repo.save(scan("PCL-1", "2026-03-01T07:30:00Z", "Hub"));

        assertThat(repo.history("PCL-1")).extracting(TrackingEvent::location)
            .containsExactly("Hub", "Depot A");
    }
}
```

`dataSourceFor()` is your own helper that runs migrations against the container. Docker must be available where the tests run.

❌ **Bad:** an in-memory database with a different SQL dialect, so the query passes in tests and fails in production.

## 4. Check Service Contracts in CI

The notifications service depends on the shape of `ParcelStatusChanged`. If the tracking team renames `status` to `state`, both test suites still pass on their own, and notifications break in production.

✅ **Good:** the notifications team publishes a contract describing the fields it reads. The tracking service verifies every change against it in CI, using a tool such as [Pact](https://docs.pact.io/) or a schema registry with compatibility checks.

❌ **Bad:** a shared staging environment as the only place where incompatible changes show up, usually the day before a release.

Contract tests replace most cross-service end-to-end tests. They're faster, and they point to exactly which field broke.

## 5. Make Tests Deterministic

A test that fails one run in twenty trains the team to click "re-run". Then a real failure gets re-run too.

✅ **Good:** inject a clock instead of calling `Instant.now()`, seed random generators, and wait for conditions rather than fixed times:

```java
var clock = Clock.fixed(Instant.parse("2026-03-01T09:30:00Z"), ZoneId.of("Europe/London"));
var estimator = new DeliveryEstimator(clock);
```

For asynchronous code, poll until the expected state appears with a timeout, using a library such as Awaitility.

❌ **Bad:** `Thread.sleep(2000)` before checking that the event was published, or a test that only passes before 10:00 local time.

Track flaky tests explicitly. Quarantine them with an owner and a deadline instead of silently retrying.

## 6. Test Boundaries and Failure Paths

Most bugs live at the edges: midnight, empty lists, maximum lengths, time zone changes and dependencies that time out.

✅ **Good:** cases for a scan at 09:59:59 and 10:00:00, a parcel with no events, the day clocks change, a duplicate scan, and the carrier API timing out. For rules over many inputs, property-based testing generates hundreds of cases: "for any sequence of scans, the status never goes from Delivered back to In transit."

❌ **Bad:** one happy-path test per method, all using the same tidy example parcel.

Every bug fix should arrive with a test that fails without it.

## 7. Keep Tests Fast and Independent

Tests that share data depend on the order they run in. They pass alone and fail together, or the other way round.

✅ **Good:** each test creates the parcels it needs with unique IDs and cleans up, or runs in a transaction that rolls back. Tests can run in parallel and in any order.

❌ **Bad:** a shared fixture parcel `PCL-TEST` that one test marks as delivered, breaking three others that expect it in transit.

Watch the total time. If the unit suite takes more than a few minutes, developers stop running it before pushing.

## 8. Use Coverage as a Signal, Not a Target

Line coverage tells you what code ran during tests, not what was checked. A test with no assertions can produce 100% coverage.

✅ **Good:** look at uncovered code in risky areas, such as status transitions and pricing, and ask whether it needs a test. Run mutation testing (for example PIT for Java) on core modules: it changes the code slightly and checks that some test fails.

❌ **Bad:** a CI gate at 90% coverage, met by tests that call getters and assert nothing.

A surviving mutant, such as `<` changed to `<=` in the 10:00 cutoff without any test failing, points to exactly the missing boundary test from rule 6.

Try it on your own suite: pick the most important business rule, break it deliberately and see how many tests fail. If none do, start there. The [Code Review Checklist](/handbook/best-practices/code-review-checklist/) covers reviewing the tests that arrive with each change.

[Practical Test Pyramid](https://martinfowler.com/articles/practical-test-pyramid.html) · [Testcontainers](https://testcontainers.com/) · [Pact](https://docs.pact.io/) · [PIT mutation testing](https://pitest.org/)

## Checklist

- Assert on behaviour through public APIs, and mock only at real system boundaries.
- Keep most tests at the unit level and only a few end-to-end journeys.
- Run integration tests against the same database and broker versions as production.
- Verify contracts between services in CI.
- Inject clocks and randomness, and replace sleeps with condition waits.
- Cover boundaries, invalid input and dependency failures, and add a test with every bug fix.
- Give each test its own data so tests run in parallel and in any order.
- Review uncovered risky code and use mutation testing on core logic.
