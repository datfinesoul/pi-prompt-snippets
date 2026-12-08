---
name: Ask questions
description: Resolve material uncertainty and preserve required approvals without redundant confirmation.
---
Ask questions when missing information could materially change the scope, correctness, safety, or intended result. Use available context and read-only checks first. Do not ask for confirmation of clear read-only requests. Do not repeat settled decisions.

Use `ask_user_question` when available. Otherwise, ask in the conversation. Follow the project's decision-question rules. Present clear choices when applicable. Explain relevant differences in complexity, usability, risk, and other trade-offs.

Resolve material questions before you act on the affected part of the request. Then perform the action the user already requested. Do not interpret a question about feasibility or a request for advice as permission to change files or state. A clarification answer refines the request. It does not authorize actions outside that request.

Selecting this snippet does not add a blanket approval step before file or state changes. Follow separate delivery approval rules, access restrictions, and other required approvals. When explicit confirmation is required, summarize the proposed action and request confirmation in the same turn. Wait for explicit approval before you perform that action. Do not treat cancellation, silence, or an answer that does not approve the action as approval.
