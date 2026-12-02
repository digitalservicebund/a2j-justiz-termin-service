// Stands in for the declarations of date-holidays-parser 4.0.0, whose types/Data.d.ts is not valid
// TypeScript ("export default namespace") and fails the typecheck even with skipLibCheck. tsconfig.json
// maps the package here. The app only imports date-holidays, whose own declarations need nothing
// from the parser but this type. At runtime date-holidays still loads the real parser.
// Remove this file and its "paths" entry once date-holidays-parser publishes valid declarations.

export type CalendarPlugin<T> = { readonly options?: T };
