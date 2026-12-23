---
title: Spring Boot Exception Handling
layout: sheet
area: Programming
technologies: [Java, Spring Boot, Spring MVC]
language: Java
flow: ['GET /orders/7', 'OrderMissing', '404 · ORDER_NOT_FOUND']
updated: 2026-10-12
description: Convert a missing order into a structured HTTP 404 response with Spring MVC controller advice.
---

This Spring Boot snippet turns a missing order into a `404` response with a machine-readable `ORDER_NOT_FOUND` code in a `ProblemDetail` body. The frontend can branch on the code, for example sending the user back to their order history, while you change the human-readable message freely.

## Controller and Exception Handler

In a Spring Boot 3 MVC project with Java 17+ and `spring-boot-starter-web`, create `OrderController.java` in the same package as your application class and add the following below the `package` declaration. To keep the example short, order `42` is the only one that exists.

```java
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.*;

class OrderMissing extends RuntimeException {}

@RestController
class OrderController {
    @GetMapping("/orders/{id}")
    public String get(@PathVariable("id") long id) {
        if (id != 42) {
            throw new OrderMissing();
        }
        return "Ready";
    }
}

@RestControllerAdvice
class OrderErrors {
    @ExceptionHandler(OrderMissing.class)
    public ProblemDetail missing(OrderMissing error) {
        var body = ProblemDetail.forStatusAndDetail(
            HttpStatus.NOT_FOUND, "The requested order was not found.");
        body.setTitle("Order not found");
        body.setProperty("code", "ORDER_NOT_FOUND");
        return body;
    }
}
```

## Run It

Start the application on port `8080` and run these commands. The example assumes the endpoint doesn't require sign-in.

```bash
curl -i http://localhost:8080/orders/42
curl -i -H 'Accept: application/problem+json' http://localhost:8080/orders/7
```

The first request returns `200` with `Ready` in the body. The second returns `404`, and the JSON body contains these fields:

```json
{
  "title": "Order not found",
  "status": 404,
  "detail": "The requested order was not found.",
  "code": "ORDER_NOT_FOUND"
}
```

## How It Works

When you request order `7`, the controller throws `OrderMissing`. Spring MVC finds the matching `@ExceptionHandler` in our `@RestControllerAdvice` and calls `missing()`. The handler returns a `ProblemDetail`, and Spring uses its status for the HTTP response.

- **The `code` field.** With Spring Boot's default Jackson configuration, `setProperty()` adds `code` at the top level of the JSON object, so the frontend can check it without parsing `detail`.
- **Fields we didn't set.** You may also see `"type": "about:blank"` and `"instance": "/orders/7"`. `about:blank` is the default type, and Spring fills in `instance` with the request path. Leave them unless you publish a page documenting each error type.
- **Invalid IDs.** Replace `7` with `abc` and you'll get `400` by default. Spring MVC can't convert `abc` to a `long`, so the controller never runs.
- **Real lookups.** When you replace the hardcoded `42` with a database query, throw `OrderMissing` only when the lookup succeeds and finds nothing. A connection failure shouldn't tell the user their order is gone. Keep internal exception messages out of the response.

[Spring Framework: Error responses](https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-ann-rest-exceptions.html)
