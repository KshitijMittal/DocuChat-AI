# Security Policy

## Supported versions

Security fixes are provided for the latest release on `main`. The current supported version is `1.0.x`.

## Reporting a vulnerability

Please do not open a public issue for suspected vulnerabilities.

Report privately through GitHub's private vulnerability reporting:

https://github.com/KshitijMittal/DocuChat-AI/security/advisories/new

Include:

- A description of the issue and its impact
- Steps to reproduce or a proof of concept
- Affected version, commit, or URL
- Any suggested remediation

This is a personal project maintained on a best-effort basis. I will acknowledge reports and coordinate a fix and disclosure timeline as soon as possible.

## Scope

In scope:

- Authentication or authorization bypass, including cross-user access to documents, conversations, or stored files
- Row-Level Security or Supabase Storage policy weaknesses
- Prompt injection that exposes another user's data or server-side secrets
- Exposure of API keys, service-role keys, or user data
- Unsafe file handling or remote code execution

Out of scope:

- Issues in third-party services (Gemini, Supabase, Render) reported without a DocuChat-AI-specific exploit
- Missing security headers with no demonstrated impact
- Rate-limiting or denial-of-service reports without a reproducible bypass
- Automated scanner output without a working proof of concept

## Safe harbor

Good-faith security research is welcome. Avoid accessing or modifying other users' data, disrupting the live demo, or degrading service availability. Use a throwaway account and clean up test data.
