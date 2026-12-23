---
title: DDD
expansion: Domain-Driven Design
layout: sheet
area: Architecture
technologies: [DDD, System Design]
updated: 2025-08-24
description: Learn how DDD models business rules in the language of the people who apply them.
---

**Domain-Driven Design (DDD)** is an approach to software design that shapes code around the business domain, using the terms and rules of the people who work in it.

Eric Evans introduced the name in his 2003 book *Domain-Driven Design*. The central practice is a **ubiquitous language**: developers and domain experts agree on what each term means and use those exact words in conversations, code and tests. When a class is called `Loan`, a librarian should recognize what it does.

The same word rarely means one thing across a whole organization. DDD handles this with **bounded contexts**: areas in which a term has one consistent meaning. Each context gets its own model, and the contexts exchange data through explicit translations or events rather than a shared, overloaded object. A bounded context can be a module inside one application; it doesn't have to be a separate service.

Inside a context, DDD offers building blocks such as entities, value objects, aggregates and domain events. They're useful, but the language and the boundaries matter more than the patterns.

## Example

Ask a public library what a "loan" is and you may get two answers:

| Context | "Loan" means | What we record |
| --- | --- | --- |
| Circulation | A member borrows a copy from our shelves. | `CopyCheckedOut`, with a due date from the membership type |
| Interlibrary | We borrow a copy from a partner library. | `PartnerLoanReceived`, with a due date set by the partner |

A single shared `Loan` class would mix both due-date rules. With two contexts, the rule becomes testable: when a member renews a book that came from a partner library, the new due date can't pass the partner's due date.

## Related

- [Domain-Driven Design concept guide](/handbook/concepts/domain-driven-design/)
- [CQRS](/handbook/glossary/cqrs/)
- [Martin Fowler: Bounded Context](https://martinfowler.com/bliki/BoundedContext.html)
- [Azure: Domain analysis for microservices](https://learn.microsoft.com/en-us/azure/architecture/microservices/model/domain-analysis)
