---
title: Domain-Driven Design
layout: sheet
area: Architecture
technologies: [DDD, System Design, Java]
updated: 2026-12-25
diagram: ddd
diagramAlt: The Catalog and Lending contexts both talk about books, but Catalog models a title with an ISBN, while Lending models a physical copy that is on loan and due back.
diagramSection: How It Works
description: Learn what DDD is, its strategic and tactical building blocks, and how to model a library's lending rules in Java.
---

If you've worked on a large business application, you've probably seen a rule like "a member can't borrow more than three books" implemented in a controller, then again in a batch job, and a third time in a SQL query. Sooner or later, one of the copies gets out of date.

Domain-Driven Design (DDD) is one way to keep rules like this in a single place and to make the code read like the business it supports. Let's take a look at what DDD is, the main building blocks it gives us and how we'd apply them to a small library lending system.

## Key Points

- DDD keeps complex business software understandable by modeling it in the ubiquitous language of the business.
- Strategic design splits the system into bounded contexts, each with its own model, and maps how they interact.
- Tactical design gives each context entities, value objects, aggregates, domain events and repositories, so every rule has one owner.
- Keep aggregates small, around one invariant, and refer to other aggregates by ID.
- Use DDD for genuinely complex domains or several teams; it's overkill for simple CRUD, and a bounded context doesn't have to be a microservice.

## What Is Domain-Driven Design?

**Domain-Driven Design** is an approach to software design that puts the business domain at the center of the code. Instead of starting with database tables or a framework, we start by understanding how the business works, together with the people who know it best, the *domain experts*. Then we model that understanding directly in code, using the same terms they use.

The approach was introduced by Eric Evans in his 2003 book *Domain-Driven Design: Tackling Complexity in the Heart of Software*. It targets one specific problem: software whose difficulty comes from complicated business rules rather than from technology.

DDD works on two levels:

- **Strategic design** helps you divide a large system into parts with clear boundaries and decide how those parts talk to each other.
- **Tactical design** gives you patterns for modeling the business rules inside one of those parts.

## Why Do We Need It?

Without a deliberate model, business rules tend to leak into whatever code happens to need them. Here's what that usually looks like:

```java
// Anemic model: data with getters and setters, rules somewhere else
class Member {
    private List<Loan> loans = new ArrayList<>();
    public List<Loan> getLoans() { return loans; }
}

class LoanController {
    void borrow(Member member, Book book) {
        if (member.getLoans().size() >= 3) {        // counts returned loans as well
            throw new IllegalStateException("Too many loans");
        }
        member.getLoans().add(new Loan(book, LocalDate.now().plusDays(21)));
    }
}

class SelfServiceKiosk {
    void borrow(Member member, Book book) {
        member.getLoans().add(new Loan(book, LocalDate.now().plusDays(14)));  // no checks at all
    }
}
```

Notice the problems. The limit check lives in the controller, so the kiosk skips it. The two entry points don't even agree on the loan period. And because `getLoans()` returns the list itself, any code can add a loan.

There's a second, quieter problem: language. Ask a librarian what a "book" is and you might hear about a title with an ISBN. Ask the person at the desk and they mean the physical copy in your hand. If the code uses one `Book` class for both, it grows fields and conditions for every meaning until nobody can change it safely.

DDD addresses both problems. Strategic design separates the meanings. Tactical design gives each rule one owner.

## How It Works

Look at the two boxes above. Both contexts talk about books, but each has its own model. That's the core idea of strategic design.

### Strategic Design

**Ubiquitous Language.** The team agrees on precise terms with the domain experts and uses them everywhere: in conversations, class names, method names and tests. If librarians say a member *borrows* a *copy* and *returns* it, the code says `borrow()` and `giveBack()`, not `createLoanRecord()`.

**Bounded Context.** A ubiquitous language is only consistent within a boundary. A bounded context is that boundary: a part of the system where each term has exactly one meaning. In our library, `Book` in the Catalog context is a title with authors and an ISBN. In the Lending context we care about a `Copy` that's on the shelf or on loan.

**Context Map.** Contexts still need to work together. A context map shows how they relate and what flows between them.

{% image /assets/images/handbook/ddd-library-context-map.svg, width=640px, alt="Catalog sends copy IDs and titles to Lending. Lending publishes BookBorrowed events to Notifications." %}

Here, Catalog provides copy IDs and titles to Lending, and Lending publishes a `BookBorrowed` event that the Notifications context uses to schedule a due-date reminder. Notifications never reaches into the Lending database.

**Subdomains.** Not every part deserves the same effort. The labels under each context show the usual classification. The **core** subdomain is what makes the business valuable; here, the lending rules. **Supporting** subdomains are needed but less distinctive, like the catalog. **Generic** subdomains, like sending email, are often best bought or reused. Put your best modeling effort into the core.

### Tactical Design

Inside a bounded context, DDD offers a set of building blocks:

| Building block | What it is | In our Lending context |
| --- | --- | --- |
| Entity | An object with an identity that persists while its attributes change | `Loan`, identified by the copy it covers |
| Value Object | An immutable object defined only by its values | `LoanPeriod` with a start and due date |
| Aggregate | A cluster of objects changed together as one unit, with a single entry point called the aggregate root | `Borrower` and its loans |
| Domain Event | A record of something meaningful that happened | `BookBorrowed` |
| Repository | Loads and saves whole aggregates, hiding persistence details | `BorrowerRepository` |
| Domain Service | Domain logic that doesn't naturally belong to one entity | Not needed in this example |
| Application Service | Coordinates a use case: load, call the domain, save, publish | `LendingService` |

The aggregate deserves a closer look. Its job is to protect *invariants*, rules that must always hold. "No more than three active loans" involves all of a member's loans, so they belong in the same aggregate, and only the root may change them.

## Example

Let's apply these building blocks to the lending rules. Our librarians gave us three:

1. A member may have at most three active loans.
2. A member with an overdue loan can't borrow anything until it's returned.
3. A loan lasts three weeks.

{% image /assets/images/handbook/ddd-borrower-aggregate.svg, width=640px, alt="The lending service calls only the Borrower root. The root owns Loan entities with LoanPeriod value objects. The repository saves the aggregate and a BookBorrowed event goes to Notifications." %}

The diagram shows the shape we're aiming for. Everything outside the dashed line talks to `Borrower` only. Save the following as `LibraryLending.java` and run it with JDK 21: `java LibraryLending.java`.

```java
import java.time.LocalDate;
import java.util.*;
import java.util.function.Consumer;

public class LibraryLending {

    record MemberId(String value) {}
    record CopyId(String value) {}

    // Value object: compared by value, validated on creation, never changed
    record LoanPeriod(LocalDate start, LocalDate due) {
        LoanPeriod {
            if (!due.isAfter(start)) {
                throw new IllegalArgumentException("Due date must be after the start date");
            }
        }
        static LoanPeriod threeWeeksFrom(LocalDate start) {
            return new LoanPeriod(start, start.plusWeeks(3));
        }
        boolean isOverdueOn(LocalDate today) {
            return today.isAfter(due);
        }
    }

    // Domain event: something that happened in the Lending context
    record BookBorrowed(MemberId memberId, CopyId copyId, LocalDate due) {}

    // Entity inside the aggregate: identified by the copy it refers to
    static final class Loan {
        private final CopyId copyId;
        private final LoanPeriod period;
        private boolean returned;

        Loan(CopyId copyId, LoanPeriod period) {
            this.copyId = copyId;
            this.period = period;
        }
    }

    // Aggregate root: the only way to change a borrower's loans
    static final class Borrower {
        private static final int LOAN_LIMIT = 3;
        private final MemberId id;
        private final List<Loan> loans = new ArrayList<>();

        Borrower(MemberId id) {
            this.id = id;
        }

        BookBorrowed borrow(CopyId copyId, LocalDate today) {
            List<Loan> active = loans.stream().filter(loan -> !loan.returned).toList();
            if (active.stream().anyMatch(loan -> loan.period.isOverdueOn(today))) {
                throw new IllegalStateException("Return overdue books first");
            }
            if (active.size() >= LOAN_LIMIT) {
                throw new IllegalStateException("Loan limit of " + LOAN_LIMIT + " reached");
            }
            LoanPeriod period = LoanPeriod.threeWeeksFrom(today);
            loans.add(new Loan(copyId, period));
            return new BookBorrowed(id, copyId, period.due());
        }

        void giveBack(CopyId copyId) {
            loans.stream()
                .filter(loan -> !loan.returned && loan.copyId.equals(copyId))
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("No active loan for " + copyId.value()))
                .returned = true;
        }
    }

    interface BorrowerRepository {
        Borrower get(MemberId id);
        void save(Borrower borrower);
    }

    static final class InMemoryBorrowers implements BorrowerRepository {
        private final Map<MemberId, Borrower> store = new HashMap<>();
        public Borrower get(MemberId id) { return store.get(id); }
        public void save(Borrower borrower) { store.put(borrower.id, borrower); }
    }

    // Application service: loads the aggregate, calls it, saves it and publishes the event
    record LendingService(BorrowerRepository borrowers, Consumer<Object> publisher) {
        void borrow(String memberId, String copyId, LocalDate today) {
            Borrower borrower = borrowers.get(new MemberId(memberId));
            BookBorrowed event = borrower.borrow(new CopyId(copyId), today);
            borrowers.save(borrower);
            publisher.accept(event);
        }

        void giveBack(String memberId, String copyId) {
            Borrower borrower = borrowers.get(new MemberId(memberId));
            borrower.giveBack(new CopyId(copyId));
            borrowers.save(borrower);
        }
    }

    public static void main(String[] args) {
        var borrowers = new InMemoryBorrowers();
        borrowers.save(new Borrower(new MemberId("M-17")));
        var lending = new LendingService(borrowers, event -> System.out.println("Published: " + event));
        LocalDate today = LocalDate.of(2026, 3, 2);

        for (String copy : List.of("C-101", "C-102", "C-103", "C-104")) {
            try {
                lending.borrow("M-17", copy, today);
            } catch (IllegalStateException e) {
                System.out.println("Rejected " + copy + ": " + e.getMessage());
            }
        }

        lending.giveBack("M-17", "C-101");
        try {
            lending.borrow("M-17", "C-104", today.plusWeeks(4));
        } catch (IllegalStateException e) {
            System.out.println("Rejected C-104 on " + today.plusWeeks(4) + ": " + e.getMessage());
        }
    }
}
```

Here's the output:

```text
Published: BookBorrowed[memberId=MemberId[value=M-17], copyId=CopyId[value=C-101], due=2026-03-23]
Published: BookBorrowed[memberId=MemberId[value=M-17], copyId=CopyId[value=C-102], due=2026-03-23]
Published: BookBorrowed[memberId=MemberId[value=M-17], copyId=CopyId[value=C-103], due=2026-03-23]
Rejected C-104: Loan limit of 3 reached
Rejected C-104 on 2026-03-30: Return overdue books first
```

Let's walk through what's going on.

- **All three rules live in `Borrower.borrow()`.** A kiosk, a web page or a batch import all go through the same method, so none of them can skip a check. There's no public setter or list to modify.
- **`LoanPeriod` validates itself.** You can't create a period whose due date comes before its start. Once created, it never changes, so it's safe to share.
- **The loan limit counts only active loans.** After `C-101` is returned, the member has two active loans. On March 30 those two are a week overdue, so rule 2 rejects the request even though rule 1 would allow it.
- **The event tells other contexts what happened.** `LendingService` publishes `BookBorrowed` after saving. In a real system you'd write the event to an outbox table in the same transaction as the aggregate, so a crash can't save the loan and lose the reminder.
- **The application service holds no rules.** It loads, calls, saves and publishes. If you find an `if` about loan limits in there, it belongs in the aggregate.

Try adding a renewal rule: a loan can be renewed once, for another three weeks, unless it's overdue. You'll find there's exactly one obvious place to put it.

## When to Use It

DDD pays off when the domain is genuinely complex: insurance claims, logistics, banking, healthcare scheduling, or a library with holds, renewals, fines and inter-branch transfers. It also helps when several teams work on one system and need clear boundaries between their parts.

It's usually overkill for simple CRUD applications. If an admin screen just stores and displays records with a few validations, a straightforward layered design is easier to build and maintain.

A few pitfalls to watch out for:

- **Patterns without the language.** Creating `Entity` and `Repository` classes without talking to domain experts gives you the ceremony of DDD without the benefit.
- **Aggregates that are too large.** If `Library` contains every member, copy and loan, every borrow request locks the whole library. Keep aggregates around one invariant and refer to other aggregates by ID, as `Loan` does with `CopyId`.
- **One model for everything.** A shared `Book` class used across contexts brings back the confusion that bounded contexts are meant to remove.
- **Treating bounded contexts as microservices.** A bounded context is a model boundary. You can implement several of them as modules inside one application and split them later if you need to.

## Summary

Start small: pick the core subdomain, agree on its terms with the people who know it and move its rules into an aggregate like `Borrower`. If you'd like to separate how that context handles changes from how it serves reads, [CQRS](/handbook/concepts/cqrs/) is a natural next step.

**Related:** [Event Sourcing](/handbook/concepts/event-sourcing/) · [DDD glossary entry](/handbook/glossary/ddd/) · [Monolith vs Microservices](/handbook/comparisons/monolith-vs-microservices/) · [Microservice Patterns](/handbook/cheat-sheets/microservice-patterns/) · [Microservices Design Principles](/handbook/best-practices/microservices-design-principles/) · [Event-Driven Design](/handbook/best-practices/event-driven-design/)

[Eric Evans: Domain-Driven Design Reference](https://www.domainlanguage.com/ddd/reference/) · [Martin Fowler: Bounded Context](https://martinfowler.com/bliki/BoundedContext.html) · [Microsoft: Domain analysis for microservices](https://learn.microsoft.com/en-us/azure/architecture/microservices/model/domain-analysis)
