# Leasing vs. Recertification Architecture & Compilation Summary

## 1. Should Leasing and Recertification Be Separate?
For **DAVI AI Portfolio Manager** (operating across Section 8, LIHTC, CHFA, and HUD Handbook 4350.3 workflows), keeping **Leasing / Move-In Intake** and **Recertification / Retention** in distinct operational views—while sharing a unified resident/unit compliance record—is usually the cleanest approach:

- **Different Cadence & Ownership:** Leasing and move-ins are event-driven (prospect account creation, application, document collection, and initial move-in certification), whereas annual recertifications follow a strict calendar countdown (such as a 120-day notice on February 1 for a June anniversary, followed by 90-, 60-, and 30-day notices, print/mail verification, and portal start tracking).
- **Separate Bottlenecks:** Leasing teams focus on occupancy, unit turns, and move-in readiness, while compliance and retention workflows focus on HUD 4350.3 notice timelines, income/asset/expense verification, interim/annual/move-out certifications, and internal compliance review/rejections.
- **Shared Handoff:** Both flows should hand off into the same post-signature packet assembly and compliance queue so staff don't re-enter data when a move-in or recertification moves to compliance review.

## 2. Per-Module AI Agent Supervisor, RAG Files & Testing Standard
Each add-on module in DAVI AI Portfolio Manager should standardize on three foundational layers:

- **AI Agent Supervisor & Position Assignment:** Every module includes an AI Agent Supervisor that defines the workflow stages, assigns specialized AI agents to each workflow position (e.g., intake/document parsing, HUD 4350.3 income/asset/medical computation, notice print/mail/portal tracking, separation-of-duties invoice verification/approval, or TRACS 4350 batch validation), and enforces human-in-the-loop checkpoints and role permissions.
- **Dedicated RAG Files per Module:** Each module maintains its own scoped Retrieval-Augmented Generation (RAG) files (such as HUD Handbook 4350.3 rulebooks, CHFA/LIHTC checklists, notice templates, GAAP accounting rules, and TRACS 4350 schemas) so agent decisions stay grounded in exact regulatory and operational sources.
- **Testing Coverage per Module:** Each module should include repeatable test scenarios covering happy-path workflows, edge cases (such as 6-month checking averages, 3% medical thresholds, 120/90/60/30-day notice dates, separation-of-duties handoffs, rejection queues, and TRACS batch validations), and role access checks.

## 3. How the Current Modules Were Compiled & Screen Recreation Plan
- **Self-Contained Single-File React Components:** Each module (`ComplianceEngineApp.jsx`, `TenantCommsPortalApp.jsx`, `AccountingDashboardApp.jsx`, and `HudTracs4350App.jsx`) has been structured as a standalone React component for React + Firebase workflows with interactive state, filtering, and live calculations.
- **Domain Workflow Modeling:** Client-side state models realistic HUD 4350.3 and portfolio rules—ordered packet steps, rejection reason codes and resolution checklists, 120/90/60/30-day print/mail/portal milestones (with physical three-ring binder references kept in the office), separation-of-duties accounting roles, and standalone TRACS 4350 submission batches.
- **Recreating Screens to Drop In:** As we finish wrapping up this design note, we will recreate each module's screens with built-in AI Agent Supervisor position assignments, RAG file panels, and interactive test runners so you can drop them straight into your codebase.