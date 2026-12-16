# RSVP

A web app for hosts to invite families to events and collect RSVPs. Guests answer from a link, with no account.

## Status

Ticket 01 is in progress: the architecture and product decisions are recorded, and most are awaiting product-owner sign-off. There is no application code yet.

## How the work is organised

The build is planned as 54 tickets, in order, in the Jira project **RSVP** ([board](https://jatin7.atlassian.net/jira/software/c/projects/RSVP/boards/34/backlog)). Each ticket title starts with its build number (`01 ·`, `02 ·` …) and lists the tickets it depends on. Work through them in number order.

## Decisions

Architecture and product decisions are in [docs/adr](docs/adr/README.md). Read them before starting a ticket. When a decision changes, update its ADR and the tickets it lists under **Affects**.

## Stack

Next.js (App Router) and TypeScript, PostgreSQL, S3-compatible object storage, and a managed transactional email provider. It is deployed to a Linux server by GitHub Actions. See [ADR-000](docs/adr/000-stack.md) and [ADR-001](docs/adr/001-deployment-target.md).
