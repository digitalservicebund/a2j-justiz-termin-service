import { z } from "zod";

// Zod compiles object parsers with `new Function`, and tries once whether it may when the first
// z.object() is defined. The CSP forbids it (ADR 17), and the browser reports even that try as a
// violation, on every page. Without the compiler Zod parses the same way, a little slower.
// app/root.tsx imports this module first, so it runs before any module defines a schema.
z.config({ jitless: true });
