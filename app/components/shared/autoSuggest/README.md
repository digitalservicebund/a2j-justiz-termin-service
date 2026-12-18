# AutoSuggestInput

Copied from a2j-rechtsantragstelle
(https://github.com/digitalservicebund/a2j-rechtsantragstelle, MIT License,
`app/components/formElements/inputs/autoSuggest`) and adapted:

- Plain props (`name`, `defaultValue`, `error`) instead of their form library.
- KERN classes and `AutoSuggest.css` instead of Tailwind.
- The German screen-reader texts are written here; theirs come from their CMS.
- Without their extras: free text, disabled state, fuzzy search, airport codes.
- The clear button is `type="button"`, so it cannot reset the other fields of the form.
- An option also matches by the start of its value, so a court is found by its code.
- Colours from KERN tokens instead of fixed values, so the field and its list follow the dark
  colour scheme.
