# Product

<!-- impeccable:product-schema 1 -->

Derived from the project specification the owner wrote (VEX IQ Studio master development specification v3.0) and their later instructions. Nothing here is invented; open questions are marked.

## Platform

web

(Also packaged as a desktop app with Tauri. The desktop app uses the same web interface; it is not a native-controls app.)

## Users

Students and coaches on VEX IQ (2nd gen) robotics teams who write Python for their robots, usually on school or personal laptops, often on small screens. Most already know VS Code or VEXcode IQ.

## Product Purpose

A lightweight place to write, organise and keep VEX IQ (2nd gen) Python projects, with a visual blocks editor and competition information to follow in later releases. Success is a student opening the app, finding their project immediately, and writing correct VEX Python with help from the editor.

## Positioning

A robotics-first workspace rather than a general IDE: projects, templates and editor help are all specific to VEX IQ (2nd gen), the editor is the one students already know from VS Code, and the app stays small and fast.

## Operating Context

- Programs are copied into VEXcode IQ to download to a Brain. This app does not compile or talk to hardware.
- Device names such as `brain` and `drivetrain` come from the VEXcode IQ device configuration.
- Used in classrooms and at competitions, so offline use and reliable saving matter.

## Capabilities and Constraints

- Tier 1 only for now: project management, Python editor, themes, settings. Blocks editor, code translation and native VEXcode export come later in Tier 1.
- Competition Center, Mission Builder, Robot Designer, AI, Git and simulation are later tiers and must not appear in the interface until built.
- VEX API information must come from the official reference at api.vex.com/iq2. No invented commands.
- Performance and installed size are primary requirements.

## Brand Commitments

- Name: VEX IQ Studio. Tagline: "Build. Program. Compete. Improve."
- Dark-first, charcoal and navy surfaces, blue primary accent (from the specification).
- Apple-style interface craft, per the owner's instruction to use the apple-design skill.
- The Python editor is Monaco, the editor inside VS Code (owner's choice).
- Not affiliated with VEX Robotics or Innovation First; this must be stated in the app.

## Evidence on Hand

No screenshots, testimonials, team names or competition data. None may be fabricated.

## Product Principles

1. Never lose a student's work.
2. Only claim what works; unfinished features stay hidden.
3. Feel familiar to someone who knows VS Code and macOS or Windows apps.
4. Stay small and fast; measure rather than assume.

## Accessibility & Inclusion

Keyboard operable throughout, WCAG AA contrast in every built-in theme, a high-contrast theme, respect for reduced-motion and text-size preferences.
